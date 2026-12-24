import { watch } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { buildSite } from "./build.js";
import { siteConfig } from "./config.js";
import { loadEnvLocal } from "./utils/env.js";

loadEnvLocal();

const PORT = Number.parseInt(process.env.PORT || "8080", 10);
const HOST = process.env.HOST || "127.0.0.1";
const outDir = siteConfig.paths.outDir;

const MIME_TYPES = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".xml": "application/xml; charset=utf-8",
	".xsl": "application/xslt+xml; charset=utf-8",
	".txt": "text/plain; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".avif": "image/avif",
	".gif": "image/gif",
	".ico": "image/x-icon",
	".ttf": "font/ttf",
	".woff2": "font/woff2",
	".py": "text/plain; charset=utf-8",
};

const sseClients = new Set();
let isBuilding = false;
let rebuildQueued = false;
let debounceTimer = null;

async function triggerBuild(reason = "initial") {
	if (isBuilding) {
		rebuildQueued = true;
		return;
	}
	isBuilding = true;
	try {
		const stats = await buildSite({
			devMode: true,
			includeDrafts: true,
			skipNetworkPreviews: reason !== "initial",
		});
		console.log(`[crane dev] Rebuilt (${reason}) in ${stats.durationMs}ms`);
		for (const res of sseClients) {
			res.write("data: reload\n\n");
		}
	} catch (error) {
		console.error(`[crane dev] Build error:`, error);
	} finally {
		isBuilding = false;
		if (rebuildQueued) {
			rebuildQueued = false;
			triggerBuild("queued");
		}
	}
}

async function resolveFile(urlPathname) {
	const decoded = decodeURIComponent(urlPathname.split("?")[0]);
	const safePath = path.normalize(decoded).replace(/^(\.\.[/\\])+/, "");
	let fullPath = path.join(outDir, safePath);

	try {
		const info = await stat(fullPath);
		if (info.isDirectory()) {
			fullPath = path.join(fullPath, "index.html");
		}
		return fullPath;
	} catch {
		if (!path.extname(fullPath)) {
			const htmlCandidate = path.join(fullPath, "index.html");
			try {
				await stat(htmlCandidate);
				return htmlCandidate;
			} catch {
				// Fall through to 404.
			}
		}
		return null;
	}
}

const server = http.createServer(async (req, res) => {
	const reqUrl = req.url || "/";

	if (reqUrl === "/__crane_events") {
		res.writeHead(200, {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache",
			Connection: "keep-alive",
		});
		res.write("retry: 1000\n\n");
		sseClients.add(res);
		req.on("close", () => sseClients.delete(res));
		return;
	}

	const filePath = await resolveFile(reqUrl);
	if (!filePath) {
		try {
			const notFoundHtml = await readFile(path.join(outDir, "404.html"));
			res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
			res.end(notFoundHtml);
		} catch {
			res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
			res.end("Not Found");
		}
		return;
	}

	try {
		const ext = path.extname(filePath).toLowerCase();
		const contentType = MIME_TYPES[ext] || "text/plain; charset=utf-8";
		const body = await readFile(filePath);
		res.writeHead(200, {
			"Content-Type": contentType,
			"Cache-Control": "no-cache",
		});
		res.end(body);
	} catch (error) {
		res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
		res.end(`Internal Server Error: ${error.message}`);
	}
});

await triggerBuild("initial");

const watchDirs = [
	siteConfig.paths.contentDir,
	path.join(siteConfig.paths.rootDir, "src"),
	siteConfig.paths.publicDir,
	siteConfig.paths.dataDir,
];

for (const dir of watchDirs) {
	try {
		watch(dir, { recursive: true }, (_eventType, filename) => {
			if (!filename) return;
			clearTimeout(debounceTimer);
			debounceTimer = setTimeout(() => {
				triggerBuild(filename);
			}, 120);
		});
	} catch {
		// Ignore missing optional directories.
	}
}

server.listen(PORT, HOST, () => {
	console.log(`[crane dev] Listening at http://${HOST}:${PORT}`);
});
