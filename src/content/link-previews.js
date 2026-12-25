import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { siteConfig } from "../config.js";
import { normalizePathname } from "../utils/html.js";
import { hydrateBookmarkCards } from "./markdown.js";

const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4500;
const MAX_HTML_BYTES = 256 * 1024;
const CONCURRENCY = 6;

const cachePath = path.join(siteConfig.paths.cacheDir, "link-previews.json");

function decodeHtmlEntities(str = "") {
	return str
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
		.replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
		.replace(/\s+/g, " ")
		.trim();
}

function extractMetaContent(html, key, attr = "property") {
	const patterns = [
		new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content=["']([^"']+)["']`, "i"),
		new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${key}["']`, "i"),
	];
	for (const regex of patterns) {
		const match = html.match(regex);
		if (match?.[1]) {
			return decodeHtmlEntities(match[1]);
		}
	}
	return "";
}

function extractLinkHref(html, relPattern) {
	const regex = new RegExp(`<link[^>]+rel=["'][^"']*${relPattern}[^"']*["'][^>]+href=["']([^"']+)["']`, "i");
	const reverseRegex = new RegExp(`<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*${relPattern}[^"']*["']`, "i");
	return html.match(regex)?.[1] || html.match(reverseRegex)?.[1] || "";
}

function resolveSafeUrl(candidate, baseUrl) {
	if (!candidate) return "";
	try {
		const resolved = new URL(candidate, baseUrl);
		if (resolved.protocol === "http:" || resolved.protocol === "https:") {
			return resolved.toString();
		}
	} catch {
		return "";
	}
	return "";
}

function truncateText(text = "", maxLength = 150) {
	const clean = text.trim();
	if (clean.length <= maxLength) return clean;
	return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function fallbackPreview(url) {
	try {
		const parsed = new URL(url);
		const domain = parsed.hostname.replace(/^www\./, "");
		const pathHint = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/\/+$/, "") : "";
		return {
			type: "external",
			url,
			domain,
			title: pathHint ? `${domain}${pathHint}` : domain,
			description: "",
			image: "",
			favicon: `${parsed.origin}/favicon.ico`,
			fetchedAt: Date.now(),
		};
	} catch {
		return null;
	}
}

async function fetchExternalPreview(url) {
	const fallback = fallbackPreview(url);
	if (!fallback) return null;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

	try {
		const response = await fetch(url, {
			signal: controller.signal,
			redirect: "follow",
			headers: {
				"User-Agent": "Mozilla/5.0 (compatible; CranePreviewBot/1.0; +https://stonegate.me)",
				Accept: "text/html,application/xhtml+xml",
			},
		});

		const contentType = response.headers.get("content-type") || "";
		if (!response.ok || !contentType.includes("text/html")) {
			return fallback;
		}

		const reader = response.body?.getReader();
		let html = "";
		if (reader) {
			const decoder = new TextDecoder("utf-8", { fatal: false });
			let received = 0;
			while (received < MAX_HTML_BYTES) {
				const { done, value } = await reader.read();
				if (done) break;
				received += value.byteLength;
				html += decoder.decode(value, { stream: true });
				if (html.includes("</head>")) break;
			}
			try {
				await reader.cancel();
			} catch {
				// Ignore cancellation errors.
			}
		} else {
			html = (await response.text()).slice(0, MAX_HTML_BYTES);
		}

		const finalUrl = response.url || url;
		const parsedFinal = new URL(finalUrl);
		const domain = parsedFinal.hostname.replace(/^www\./, "");

		const rawTitle =
			extractMetaContent(html, "og:title", "property") ||
			extractMetaContent(html, "twitter:title", "name") ||
			decodeHtmlEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");

		const rawDescription =
			extractMetaContent(html, "og:description", "property") ||
			extractMetaContent(html, "twitter:description", "name") ||
			extractMetaContent(html, "description", "name");

		const rawImage =
			extractMetaContent(html, "og:image", "property") ||
			extractMetaContent(html, "twitter:image", "name");

		const rawIcon = extractLinkHref(html, "icon");
		const siteName = extractMetaContent(html, "og:site_name", "property");

		return {
			type: "external",
			url,
			domain: siteName || domain,
			host: domain,
			title: truncateText(rawTitle || fallback.title, 90),
			description: truncateText(rawDescription || "", 150),
			image: resolveSafeUrl(rawImage, finalUrl),
			favicon: resolveSafeUrl(rawIcon, finalUrl) || `${parsedFinal.origin}/favicon.ico`,
			fetchedAt: Date.now(),
		};
	} catch {
		return fallback;
	} finally {
		clearTimeout(timer);
	}
}

export function extractPreviewUrlsFromHtml(html = "") {
	const urls = new Set();
	const regex = /data-preview-url="([^"]+)"/g;
	let match;
	while ((match = regex.exec(html)) !== null) {
		const raw = decodeHtmlEntities(match[1]);
		if (raw) urls.add(raw);
	}
	return [...urls];
}

export function extractBookmarkUrlsFromHtml(html = "") {
	const urls = new Set();
	const regex = /data-bookmark-url="([^"]+)"/g;
	let match;
	while ((match = regex.exec(html)) !== null) {
		const raw = decodeHtmlEntities(match[1]);
		if (raw) urls.add(raw);
	}
	return [...urls];
}

export async function buildLinkPreviews(content, { refresh = false, skipNetwork = false } = {}) {
	const previewMap = new Map();

	// 1. Register rich internal previews for all posts, tips, and main pages.
	const registerInternal = (url, data) => {
		const normalized = normalizePathname(url);
		previewMap.set(normalized, data);
		if (normalized !== "/" && normalized.endsWith("/")) {
			previewMap.set(normalized.slice(0, -1), data);
		}
	};

	registerInternal("/", {
		type: "internal",
		domain: "stonegate.me",
		title: "Stone — Crane",
		description: siteConfig.description,
		meta: "Home",
	});
	registerInternal("/write/", {
		type: "internal",
		domain: "stonegate.me",
		title: "Writing — Crane",
		description: `${content.primaryPosts.length} articles on UI, tooling, and life.`,
		meta: "Writing",
	});
	registerInternal("/harness/", {
		type: "internal",
		domain: "stonegate.me",
		title: "Harness — Crane",
		description: "Prompts and skills synced from stonega/harness.",
		meta: `${content.harness.prompts.length} prompts · ${content.harness.skills.length} skills`,
	});
	registerInternal("/tips/", {
		type: "internal",
		domain: "stonegate.me",
		title: "Tips — Crane",
		description: "Quick engineering notes across CSS, Flutter, Git, Linux, Shell, TypeScript, and Vue.",
		meta: `${content.tips.length} topics`,
	});
	registerInternal("/feed/", {
		type: "internal",
		domain: "stonegate.me",
		title: "Feed — Crane",
		description: "Subscribe via Atom, RSS, or JSON Feed.",
		meta: "Syndication",
	});

	for (const post of content.posts) {
		registerInternal(post.url, {
			type: "internal",
			domain: "stonegate.me",
			title: post.title,
			description: truncateText(post.description, 140),
			meta: `${post.dateIso} · ${post.readingTime.shortLabel}`,
			tags: post.tags.slice(0, 3),
			image: post.cover || "",
		});
	}

	for (const tip of content.tips) {
		registerInternal(tip.url, {
			type: "internal",
			domain: "stonegate.me",
			title: `${tip.title} Tips`,
			description: tip.description,
			meta: "Quick Notes",
		});
	}

	// 2. Collect all external preview URLs from content (inline links + standalone bookmark cards).
	const externalUrls = new Set();
	const collectFromHtml = (html) => {
		if (!html) return;
		for (const url of [...extractPreviewUrlsFromHtml(html), ...extractBookmarkUrlsFromHtml(html)]) {
			if (/^https?:\/\//i.test(url)) {
				externalUrls.add(url);
			}
		}
	};

	collectFromHtml(content.home?.html);
	for (const post of content.posts || []) collectFromHtml(post.html);
	for (const tip of content.tips || []) collectFromHtml(tip.html);
	for (const prompt of content.harness?.prompts || []) externalUrls.add(prompt.url);
	for (const skill of content.harness?.skills || []) externalUrls.add(skill.url);

	// 3. Load cache
	let cache = {};
	try {
		cache = JSON.parse(await readFile(cachePath, "utf8"));
	} catch {
		cache = {};
	}

	const now = Date.now();
	const toFetch = [];
	for (const url of externalUrls) {
		const cached = cache[url];
		const isFresh = cached && now - (cached.fetchedAt || 0) < CACHE_TTL_MS;
		if (!refresh && isFresh) {
			previewMap.set(url, cached);
		} else if (skipNetwork) {
			previewMap.set(url, cached || fallbackPreview(url));
		} else {
			toFetch.push(url);
		}
	}

	// 4. Fetch uncached external URLs concurrently.
	if (toFetch.length > 0) {
		let cursor = 0;
		const workers = Array.from({ length: Math.min(CONCURRENCY, toFetch.length) }, async () => {
			while (cursor < toFetch.length) {
				const url = toFetch[cursor++];
				const result = await fetchExternalPreview(url);
				if (result) {
					cache[url] = result;
					previewMap.set(url, result);
				}
			}
		});
		await Promise.all(workers);

		await mkdir(path.dirname(cachePath), { recursive: true });
		await writeFile(cachePath, `${JSON.stringify(cache, null, 2)}\n`);
	}

	// 5. Hydrate standalone bookmark link cards in rendered content with resolved metadata.
	if (content.home?.html) {
		content.home.html = hydrateBookmarkCards(content.home.html, previewMap);
	}
	for (const post of content.posts || []) {
		if (post.html) {
			post.html = hydrateBookmarkCards(post.html, previewMap);
		}
	}
	for (const tip of content.tips || []) {
		if (tip.html) {
			tip.html = hydrateBookmarkCards(tip.html, previewMap);
		}
	}

	return previewMap;
}

export function pickPreviewsForHtml(html, previewMap, extraUrls = []) {
	const urls = new Set([...extractPreviewUrlsFromHtml(html), ...extraUrls]);
	const result = {};
	for (const url of urls) {
		const entry = previewMap.get(url) || previewMap.get(normalizePathname(url));
		if (entry) {
			result[url] = {
				type: entry.type,
				domain: entry.domain,
				title: entry.title,
				description: entry.description || "",
				meta: entry.meta || "",
				tags: entry.tags || [],
				image: entry.image || "",
				favicon: entry.favicon || "",
			};
		}
	}
	return result;
}
