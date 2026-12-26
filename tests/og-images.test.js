import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";
import { buildSite } from "../src/build.js";
import { siteConfig } from "../src/config.js";
import {
	computeOgHash,
	generatePostOgImage,
	generatePostOgImages,
	OG_HEIGHT,
	OG_WIDTH,
	renderPostOgSvg,
	wrapOgTitle,
} from "../src/generators/og-images.js";

test("wraps English, CJK, mixed, and overly long titles cleanly", () => {
	const en = wrapOgTitle("How to Set Up a Prisma Client That Uses MongoDB as a Second Database", {
		maxWidthPx: 980,
		fontSize: 52,
		maxLines: 3,
	});
	assert.equal(en.truncated, false);
	assert.ok(en.lines.length >= 2 && en.lines.length <= 3);
	assert.equal(en.lines.join(" "), "How to Set Up a Prisma Client That Uses MongoDB as a Second Database");

	const cjk = wrapOgTitle("解决 Clerk 与 Next.js 项目中的 CORS 问题以及跨域身份认证实践指南", {
		maxWidthPx: 980,
		fontSize: 52,
		maxLines: 3,
	});
	assert.equal(cjk.truncated, false);
	assert.ok(cjk.lines.length >= 2 && cjk.lines.length <= 3);

	const huge = wrapOgTitle("A".repeat(200), {
		maxWidthPx: 980,
		fontSize: 44,
		maxLines: 3,
	});
	assert.equal(huge.truncated, true);
	assert.equal(huge.lines.length, 3);
	assert.ok(huge.lines[2].endsWith("…"));
});

test("escapes XML special characters safely in SVG and renders valid 1200x630 PNG", async () => {
	const tempRoot = await mkdtemp(path.join(os.tmpdir(), "crane-og-xml-"));
	try {
		const post = {
			title: `React <StrictMode> & "Hooks" 'Guide' — A & B`,
			primaryTag: `R&D <Web>`,
			tags: [`R&D <Web>`],
			date: new Date("2025-05-01T00:00:00.000Z"),
			lang: "en",
			readingTime: { label: "4 min read", shortLabel: "4 min" },
			url: "/posts/xml-escape-test/",
		};

		const svg = renderPostOgSvg(post);
		assert.ok(svg.includes("#E5E3D4"), "expected warm parchment background");
		assert.ok(svg.includes("#257480"), "expected teal accent");
		assert.ok(svg.includes("STONE"), "expected STONE brand mark");
		assert.ok(!/\bcrane\b/i.test(svg), "OG SVG should not include Crane branding");
		assert.ok(svg.includes("stonegate.me"), "expected stonegate.me footer");
		assert.ok(svg.includes("01 May 2025"), "expected formatted date");
		assert.ok(svg.includes("4 min read"), "expected reading time");
		assert.ok(svg.includes("R&amp;D &lt;Web&gt;".toUpperCase().replace(/&AMP;/g, "&amp;").replace(/&LT;/g, "&lt;").replace(/&GT;/g, "&gt;")));
		assert.ok(svg.includes("&lt;StrictMode&gt;"));
		assert.ok(svg.includes("&amp;"));
		assert.ok(svg.includes("&quot;Hooks&quot;"));
		assert.ok(svg.includes("&apos;Guide&apos;"));
		assert.ok(!svg.includes("<StrictMode>"), "raw unescaped XML tag must not appear in SVG");

		const outDir = path.join(tempRoot, "_site");
		const cacheDir = path.join(tempRoot, ".cache");
		const first = await generatePostOgImage(post, { outDir, cacheDir });
		assert.equal(first.cached, false);
		assert.match(first.url, /^\/assets\/og\/[a-f0-9]{12}\.png$/);

		const meta = await sharp(first.outPath).metadata();
		assert.equal(meta.format, "png");
		assert.equal(meta.width, OG_WIDTH);
		assert.equal(meta.height, OG_HEIGHT);

		// Cache hit & deterministic hash/output on second run
		const second = await generatePostOgImage(post, { outDir, cacheDir });
		assert.equal(second.cached, true);
		assert.equal(second.hash, first.hash);
		assert.equal(second.url, first.url);
		assert.equal(computeOgHash(svg), first.hash);

		const cacheStat = await stat(path.join(cacheDir, "og", `${first.hash}.png`));
		assert.ok(cacheStat.size > 1000);
	} finally {
		await rm(tempRoot, { recursive: true, force: true });
	}
});

test("skips posts with explicit frontmatter cover in generatePostOgImages", async () => {
	const tempRoot = await mkdtemp(path.join(os.tmpdir(), "crane-og-batch-"));
	try {
		const posts = [
			{
				title: "Custom Cover Post",
				primaryTag: "kitty",
				tags: ["kitty"],
				date: new Date("2026-11-12T00:00:00.000Z"),
				lang: "en",
				readingTime: { label: "5 min read" },
				cover: "/img/kitty-codex-cover.png",
				url: "/posts/custom-cover/",
			},
			{
				title: "乙巳春节小记",
				primaryTag: "holiday",
				tags: ["holiday"],
				date: new Date("2025-02-06T00:00:00.000Z"),
				lang: "zh-CN",
				readingTime: { label: "约 2 分钟阅读" },
				cover: null,
				url: "/posts/generated-cover/",
			},
		];

		const map = await generatePostOgImages(posts, {
			outDir: path.join(tempRoot, "_site"),
			cacheDir: path.join(tempRoot, ".cache"),
		});

		assert.equal(map.has("/posts/custom-cover/"), false);
		assert.equal(map.has("/posts/generated-cover/"), true);
		assert.match(map.get("/posts/generated-cover/"), /^\/assets\/og\/[a-f0-9]{12}\.png$/);
	} finally {
		await rm(tempRoot, { recursive: true, force: true });
	}
});

test("wires generated OG images into built HTML og:image tags while keeping explicit covers intact", async () => {
	const stats = await buildSite({ skipNetworkPreviews: true });
	assert.ok(stats.ogImagesCount >= 18, `expected >= 18 generated OG images, got ${stats.ogImagesCount}`);

	const outDir = siteConfig.paths.outDir;

	// Explicit custom cover must remain intact
	const kittyHtml = await readFile(path.join(outDir, "posts/kitty-codex-workflow/index.html"), "utf8");
	assert.ok(
		kittyHtml.includes('<meta property="og:image" content="https://stonegate.me/img/kitty-codex-cover.png">'),
		"expected kitty-codex-workflow to keep its custom cover og:image"
	);
	assert.ok(
		kittyHtml.includes('<meta name="twitter:image" content="https://stonegate.me/img/kitty-codex-cover.png">'),
		"expected kitty-codex-workflow to keep its custom cover twitter:image"
	);

	// Posts without custom covers receive generated /assets/og/<hash>.png
	for (const relHtml of [
		"posts/2025-spring-festival-holiday/index.html",
		"posts/2025-spring-festival-holiday/en/index.html",
		"posts/the-morning-arsenal-won-the-league/index.html",
	]) {
		const html = await readFile(path.join(outDir, relHtml), "utf8");
		const ogMatch = html.match(/<meta property="og:image" content="https:\/\/stonegate\.me(\/assets\/og\/[a-f0-9]{12}\.png)">/);
		assert.ok(ogMatch, `expected generated og:image tag in ${relHtml}`);
		const relPng = ogMatch[1];
		assert.ok(
			html.includes(`<meta name="twitter:image" content="https://stonegate.me${relPng}">`),
			`expected matching twitter:image tag in ${relHtml}`
		);
		assert.ok(
			html.includes(`"image":"https://stonegate.me${relPng}"`),
			`expected matching JSON-LD image in ${relHtml}`
		);

		const pngPath = path.join(outDir, relPng.replace(/^\/+/, ""));
		const meta = await sharp(pngPath).metadata();
		assert.equal(meta.format, "png");
		assert.equal(meta.width, OG_WIDTH);
		assert.equal(meta.height, OG_HEIGHT);
	}
});
