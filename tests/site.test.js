import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildSite } from "../src/build.js";
import { siteConfig } from "../src/config.js";
import { minifyCss } from "../src/utils/css.js";

const outDir = siteConfig.paths.outDir;

async function fileExists(relPath) {
	try {
		await access(path.join(outDir, relPath));
		return true;
	} catch {
		return false;
	}
}

test("builds complete static site without Eleventy", async () => {
	const stats = await buildSite({ skipNetworkPreviews: true });
	assert.ok(stats.postsCount >= 20, `expected >= 20 bilingual posts, got ${stats.postsCount}`);
	assert.ok(stats.primaryPostsCount >= 10, `expected >= 10 primary posts, got ${stats.primaryPostsCount}`);
	assert.ok(stats.tipsCount >= 8, `expected >= 8 tips, got ${stats.tipsCount}`);
	assert.ok(stats.tagsCount >= 10, `expected >= 10 tags, got ${stats.tagsCount}`);

	assert.match(stats.styleFileName, /^style\.[0-9a-f]{10}\.css$/);
	assert.ok(stats.styleBytes < stats.styleRawBytes, "expected minified CSS to be smaller than raw CSS");

	const requiredFiles = [
		"index.html",
		"write/index.html",
		"blog/index.html",
		"harness/index.html",
		"feed/index.html",
		"feed/feed.xml",
		"feed/rss.xml",
		"feed/feed.json",
		"tips/index.html",
		"tips/git/index.html",
		"tags/index.html",
		"tags/arsenal/index.html",
		"posts/the-morning-arsenal-won-the-league/index.html",
		"posts/the-morning-arsenal-won-the-league/en/index.html",
		"posts/kitty-codex-workflow/index.html",
		"posts/kitty-codex-workflow/en/index.html",
		"posts/2025-spring-festival-holiday/index.html",
		"sitemap.xml",
		"robots.txt",
		"404.html",
		"sh",
		"_headers",
		`assets/${stats.styleFileName}`,
		"assets/app.js",
		"assets/search-index.json",
	];

	for (const rel of requiredFiles) {
		assert.equal(await fileExists(rel), true, `missing expected output file: ${rel}`);
	}

	const homeHtml = await readFile(path.join(outDir, "index.html"), "utf8");
	assert.ok(
		homeHtml.includes(`<link rel="stylesheet" href="${stats.styleHref}">`),
		`expected index.html to reference ${stats.styleHref}`
	);

	const bundledCss = await readFile(path.join(outDir, "assets", stats.styleFileName), "utf8");
	assert.ok(bundledCss.includes("calc(100vh - 5rem)"), "calc() spaces must be preserved");
	assert.ok(bundledCss.includes("calc(100vw - 1.5rem)"), "calc() spaces must be preserved");
	assert.ok(bundledCss.includes("data:image/svg+xml,"), "data-URI SVG must be preserved");
	assert.ok(bundledCss.includes(".prose :not(pre) > code{"), "descendant combinator before :not() must be preserved");

	const headers = await readFile(path.join(outDir, "_headers"), "utf8");
	assert.ok(headers.includes("/assets/*"));
	assert.ok(headers.includes("Cache-Control: public, max-age=31536000, immutable"));
	assert.ok(headers.includes("X-Content-Type-Options: nosniff"));
	assert.ok(headers.includes("Referrer-Policy: strict-origin-when-cross-origin"));
	assert.ok(headers.includes("Permissions-Policy:"));
	assert.ok(headers.includes("/sh"));
	assert.ok(headers.includes("Content-Type: text/plain; charset=utf-8"));
});

test("fixes HTML metadata, bilingual alternates, link previews, and image-compare bugs", async () => {
	const homeHtml = await readFile(path.join(outDir, "index.html"), "utf8");
	assert.ok(homeHtml.includes('<link rel="icon" type="image/x-icon" href="/favicon.ico">'));
	assert.ok(!homeHtml.includes("Eleventy"));
	assert.ok(homeHtml.includes('property="og:image" content="https://stonegate.me/img/og.png"'));
	assert.ok(homeHtml.includes('id="crane-link-previews"'));
	assert.ok(homeHtml.includes('id="crane-duotone-light"'));
	assert.ok(homeHtml.includes('class="home-page__gallery"'));
	assert.ok(!homeHtml.includes('href=""'));

	const kittyHtml = await readFile(path.join(outDir, "posts/kitty-codex-workflow/index.html"), "utf8");
	assert.ok(kittyHtml.includes('hreflang="en"'));
	assert.ok(kittyHtml.includes('hreflang="zh-CN"'));
	assert.ok(kittyHtml.includes('class="post-toc"'));
	assert.ok(kittyHtml.includes('class="code-block__copy"'));
	assert.ok(kittyHtml.includes('data-preview-url="/posts/my-2024-review/"'));
	assert.ok(kittyHtml.includes('id="crane-link-previews"'));
	assert.ok(kittyHtml.includes('data-giscus'));

	const holidayHtml = await readFile(path.join(outDir, "posts/2025-spring-festival-holiday/index.html"), "utf8");
	assert.ok(holidayHtml.includes("<image-compare"));
	assert.ok(!holidayHtml.includes("renderTemplate"));

	const arsenalHtml = await readFile(
		path.join(outDir, "posts/the-morning-arsenal-won-the-league/index.html"),
		"utf8"
	);
	assert.ok(arsenalHtml.includes("/tags/arsenal/"));
	assert.ok(arsenalHtml.includes("/tags/life/"));
	assert.ok(!arsenalHtml.includes("/tags/life-arsenal/"));
});

test("generates valid Atom, RSS, JSON Feed, Sitemap, and Search Index", async () => {
	const atom = await readFile(path.join(outDir, "feed/feed.xml"), "utf8");
	assert.ok(atom.includes("<feed xmlns=\"http://www.w3.org/2005/Atom\""));
	assert.ok(atom.includes("https://stonegate.me/posts/kitty-codex-workflow/"));

	const rss = await readFile(path.join(outDir, "feed/rss.xml"), "utf8");
	assert.ok(rss.includes("<rss version=\"2.0\""));

	const jsonFeed = JSON.parse(await readFile(path.join(outDir, "feed/feed.json"), "utf8"));
	assert.equal(jsonFeed.version, "https://jsonfeed.org/version/1.1");
	assert.ok(jsonFeed.items.length >= 10);

	const searchIndex = JSON.parse(await readFile(path.join(outDir, "assets/search-index.json"), "utf8"));
	assert.ok(searchIndex.some((item) => item.url === "/posts/kitty-codex-workflow/"));
	assert.ok(searchIndex.some((item) => item.type === "tip"));
	assert.ok(searchIndex.some((item) => item.type === "harness"));
});

test("minifyCss safely preserves calc, var, data-URI SVG, media queries, and descendant selectors", () => {
	const sample = `
		/* Header comment */
		@media (min-width: 960px) {
			.prose :not(pre) > code {
				max-height: calc(100vh - 5rem);
				width: min(21rem, calc(100vw - 1.5rem));
				color: var(--accent, #257480);
				background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3C/svg%3E");
				border: 1px/*sep*/solid var(--border);
			}
		}
	`;
	const min = minifyCss(sample);
	assert.ok(!min.includes("Header comment"));
	assert.ok(min.includes("@media (min-width:960px){"));
	assert.ok(min.includes(".prose :not(pre) > code{"));
	assert.ok(min.includes("calc(100vh - 5rem)"));
	assert.ok(min.includes("calc(100vw - 1.5rem)"));
	assert.ok(min.includes("var(--accent,#257480)"));
	assert.ok(
		min.includes(
			`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3C/svg%3E")`
		)
	);
	assert.ok(min.includes("border:1px solid var(--border)"));
	assert.ok(!min.includes(";}"));
});

test("dev mode emits unminified assets/style.css without hash", async () => {
	const tmpDir = await mkdtemp(path.join(os.tmpdir(), "crane-dev-test-"));
	try {
		const stats = await buildSite({ outDir: tmpDir, devMode: true, skipNetworkPreviews: true });
		assert.equal(stats.styleFileName, "style.css");
		assert.equal(stats.styleHref, "/assets/style.css");
		assert.equal(stats.styleBytes, stats.styleRawBytes);
		const html = await readFile(path.join(tmpDir, "index.html"), "utf8");
		assert.ok(html.includes('<link rel="stylesheet" href="/assets/style.css">'));
		const css = await readFile(path.join(tmpDir, "assets", "style.css"), "utf8");
		assert.ok(css.includes("/* tokens.css */"));
	} finally {
		await rm(tmpDir, { recursive: true, force: true });
	}
});
