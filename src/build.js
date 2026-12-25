import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvLocal } from "./utils/env.js";

loadEnvLocal();
import { siteConfig } from "./config.js";
import { loadGallery } from "./content/gallery.js";
import { ImagePipeline } from "./content/images.js";
import { buildLinkPreviews, pickPreviewsForHtml } from "./content/link-previews.js";
import { loadAllContent } from "./content/loader.js";
import { MarkdownRenderer } from "./content/markdown.js";
import { generateAtomFeed, generateJsonFeed, generateRssFeed } from "./generators/feeds.js";
import { generatePostOgImages } from "./generators/og-images.js";
import { generateSearchIndex } from "./generators/search-index.js";
import { generateRobotsTxt, generateSitemap } from "./generators/sitemap.js";
import { setDefaultStyleHref } from "./templates/layout.js";
import { minifyCss } from "./utils/css.js";
import {
	renderFeedPage,
	renderHarnessPage,
	renderHomePage,
	renderNotFoundPage,
	renderPostPage,
	renderTagPage,
	renderTagsPage,
	renderTipPage,
	renderTipsPage,
	renderWritePage,
} from "./templates/pages.js";

const STYLE_ORDER = ["tokens.css", "base.css", "layout.css", "prose.css", "components.css"];

async function writePage(outDir, routeUrl, html) {
	const clean = routeUrl.replace(/^\/+/, "");
	const targetPath = clean.endsWith(".html")
		? path.join(outDir, clean)
		: path.join(outDir, clean, "index.html");
	await mkdir(path.dirname(targetPath), { recursive: true });
	await writeFile(targetPath, html, "utf8");
}

function renderRedirectPage(targetUrl) {
	return `<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<meta http-equiv="refresh" content="0; url=${targetUrl}">
	<link rel="canonical" href="${targetUrl}">
	<title>Redirecting...</title>
</head>
<body>
	<p>Redirecting to <a href="${targetUrl}">${targetUrl}</a>...</p>
</body>
</html>`;
}

async function bundleStyles(stylesDir, outDir, { devMode = false } = {}) {
	const chunks = [];
	for (const fileName of STYLE_ORDER) {
		const css = await readFile(path.join(stylesDir, fileName), "utf8");
		chunks.push(`/* ${fileName} */\n${css}`);
	}
	const rawCss = `${chunks.join("\n\n")}\n`;
	const outputCss = devMode ? rawCss : `${minifyCss(rawCss)}\n`;
	const fileName = devMode
		? "style.css"
		: `style.${createHash("sha256").update(outputCss).digest("hex").slice(0, 10)}.css`;
	const targetPath = path.join(outDir, "assets", fileName);
	await mkdir(path.dirname(targetPath), { recursive: true });
	await writeFile(targetPath, outputCss, "utf8");
	return {
		fileName,
		href: `/assets/${fileName}`,
		rawBytes: Buffer.byteLength(rawCss, "utf8"),
		bytes: Buffer.byteLength(outputCss, "utf8"),
	};
}

async function copyClientScripts(clientDir, outDir, { devMode = false } = {}) {
	const targetDir = path.join(outDir, "assets");
	await mkdir(targetDir, { recursive: true });
	const files = await readdir(clientDir);
	for (const file of files) {
		if (!file.endsWith(".js")) continue;
		if (!devMode && file === "live-reload.js") continue;
		await cp(path.join(clientDir, file), path.join(targetDir, file));
	}
}

export async function buildSite({
	outDir = siteConfig.paths.outDir,
	devMode = false,
	includeDrafts = devMode,
	refreshPreviews = false,
	skipNetworkPreviews = false,
} = {}) {
	const startTime = performance.now();

	await rm(outDir, { recursive: true, force: true });
	await mkdir(outDir, { recursive: true });

	// 1. Copy static public assets (favicon, fonts, downloads, sh curl card, og images, pretty-atom-feed.xsl)
	await cp(siteConfig.paths.publicDir, outDir, { recursive: true });

	// 2. Initialize image & markdown pipelines
	const imagePipeline = new ImagePipeline({ outDir });
	await imagePipeline.init();

	const markdownRenderer = new MarkdownRenderer(imagePipeline);
	await markdownRenderer.init();

	// 3. Load all content & gallery in parallel
	const [content, gallery] = await Promise.all([
		loadAllContent(markdownRenderer, { includeDrafts }),
		loadGallery(imagePipeline),
	]);

	// 4. Build link preview metadata & dynamic OG cover images for posts without custom covers
	const [previewMap, ogImageMap] = await Promise.all([
		buildLinkPreviews(content, {
			refresh: refreshPreviews,
			skipNetwork: skipNetworkPreviews,
		}),
		generatePostOgImages(content.posts, { outDir }),
	]);

	// 5. Bundle CSS & copy ES module client scripts
	const [styleBundle] = await Promise.all([
		bundleStyles(siteConfig.paths.stylesDir, outDir, { devMode }),
		copyClientScripts(siteConfig.paths.clientDir, outDir, { devMode }),
	]);
	setDefaultStyleHref(styleBundle.href);

	// 6. Render and write all HTML pages
	const navExternalUrls = siteConfig.nav.filter((n) => n.external).map((n) => n.href);
	const pageWrites = [];

	// Home
	pageWrites.push(
		writePage(
			outDir,
			"/",
			renderHomePage({
				home: content.home,
				gallery,
				linkPreviews: pickPreviewsForHtml(content.home.html, previewMap, navExternalUrls),
				devMode,
			})
		)
	);

	// Write & /blog/ alias
	const writePreviewUrls = [...content.primaryPosts.map((p) => p.url), ...navExternalUrls];
	pageWrites.push(
		writePage(
			outDir,
			"/write/",
			renderWritePage({
				primaryPosts: content.primaryPosts,
				tags: content.tags,
				gallery,
				linkPreviews: pickPreviewsForHtml("", previewMap, writePreviewUrls),
				devMode,
				url: "/write/",
			})
		)
	);
	pageWrites.push(writePage(outDir, "/blog/", renderRedirectPage("/write/")));

	// Legacy Arsenal slug redirect
	pageWrites.push(
		writePage(
			outDir,
			"/posts/the-morning-that-arsenal-win-the-premier-league/",
			renderRedirectPage("/posts/the-morning-arsenal-won-the-league/")
		)
	);

	// Blog Posts (both primary and translations)
	for (const post of content.posts) {
		const extraUrls = [
			...navExternalUrls,
			...(post.backlinks || []).map((p) => p.url),
			...post.relatedPosts.map((p) => p.url),
			...(post.prevPost ? [post.prevPost.url] : []),
			...(post.nextPost ? [post.nextPost.url] : []),
		];
		pageWrites.push(
			writePage(
				outDir,
				post.url,
				renderPostPage({
					post,
					ogImage: ogImageMap.get(post.url) || null,
					linkPreviews: pickPreviewsForHtml(post.html, previewMap, extraUrls),
					devMode,
				})
			)
		);
	}

	// Harness
	const harnessUrls = [
		...navExternalUrls,
		...(content.harness.repo?.url ? [content.harness.repo.url] : []),
		...content.harness.prompts.map((p) => p.url),
		...content.harness.skills.map((s) => s.url),
	];
	pageWrites.push(
		writePage(
			outDir,
			"/harness/",
			renderHarnessPage({
				harness: content.harness,
				gallery,
				linkPreviews: pickPreviewsForHtml("", previewMap, harnessUrls),
				devMode,
			})
		)
	);

	// Feed page
	pageWrites.push(
		writePage(
			outDir,
			"/feed/",
			renderFeedPage({
				gallery,
				linkPreviews: pickPreviewsForHtml("", previewMap, navExternalUrls),
				devMode,
			})
		)
	);

	// Tags directory & tag pages
	pageWrites.push(
		writePage(
			outDir,
			"/tags/",
			renderTagsPage({
				tags: content.tags,
				gallery,
				linkPreviews: pickPreviewsForHtml("", previewMap, navExternalUrls),
				devMode,
			})
		)
	);

	for (const tag of content.tags) {
		const tagPreviewUrls = [...tag.posts.map((p) => p.url), ...navExternalUrls];
		pageWrites.push(
			writePage(
				outDir,
				`/tags/${tag.slug}/`,
				renderTagPage({
					tag,
					gallery,
					linkPreviews: pickPreviewsForHtml("", previewMap, tagPreviewUrls),
					devMode,
				})
			)
		);
	}

	// Tips directory & tip pages
	const tipsPreviewUrls = [...content.tips.map((t) => t.url), ...navExternalUrls];
	pageWrites.push(
		writePage(
			outDir,
			"/tips/",
			renderTipsPage({
				tips: content.tips,
				gallery,
				linkPreviews: pickPreviewsForHtml("", previewMap, tipsPreviewUrls),
				devMode,
			})
		)
	);

	for (const tip of content.tips) {
		pageWrites.push(
			writePage(
				outDir,
				tip.url,
				renderTipPage({
					tip,
					linkPreviews: pickPreviewsForHtml(tip.html, previewMap, navExternalUrls),
					devMode,
				})
			)
		);
	}

	// 404 page
	pageWrites.push(writePage(outDir, "/404.html", renderNotFoundPage({ gallery, devMode })));

	// 7. Feeds, Sitemap, Robots, Search Index
	await mkdir(path.join(outDir, "feed"), { recursive: true });
	pageWrites.push(writeFile(path.join(outDir, "feed", "feed.xml"), generateAtomFeed(content.primaryPosts), "utf8"));
	pageWrites.push(writeFile(path.join(outDir, "feed", "rss.xml"), generateRssFeed(content.primaryPosts), "utf8"));
	pageWrites.push(writeFile(path.join(outDir, "feed", "feed.json"), generateJsonFeed(content.primaryPosts), "utf8"));
	pageWrites.push(writeFile(path.join(outDir, "sitemap.xml"), generateSitemap(content), "utf8"));
	pageWrites.push(writeFile(path.join(outDir, "robots.txt"), generateRobotsTxt(), "utf8"));
	pageWrites.push(writeFile(path.join(outDir, "assets", "search-index.json"), generateSearchIndex(content), "utf8"));

	await Promise.all(pageWrites);

	const durationMs = Math.round(performance.now() - startTime);
	return {
		postsCount: content.posts.length,
		primaryPostsCount: content.primaryPosts.length,
		tipsCount: content.tips.length,
		tagsCount: content.tags.length,
		previewsCount: previewMap.size,
		ogImagesCount: ogImageMap.size,
		styleFileName: styleBundle.fileName,
		styleHref: styleBundle.href,
		styleBytes: styleBundle.bytes,
		styleRawBytes: styleBundle.rawBytes,
		durationMs,
	};
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
	const args = new Set(process.argv.slice(2));
	const stats = await buildSite({
		refreshPreviews: args.has("--refresh-previews"),
		skipNetworkPreviews: args.has("--offline"),
		includeDrafts: args.has("--drafts"),
	});
	console.log(
		`[crane] Built ${stats.postsCount} posts (${stats.primaryPostsCount} primary), ${stats.tipsCount} tips, ${stats.tagsCount} tags, ${stats.previewsCount} link previews in ${stats.durationMs}ms`
	);
}
