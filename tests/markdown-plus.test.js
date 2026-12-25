import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { buildSite } from "../src/build.js";
import { siteConfig } from "../src/config.js";
import { buildLinkPreviews, extractBookmarkUrlsFromHtml } from "../src/content/link-previews.js";
import { attachBacklinks } from "../src/content/loader.js";
import { hydrateBookmarkCards, MarkdownRenderer } from "../src/content/markdown.js";
import { renderPostPage } from "../src/templates/pages.js";

const execFileAsync = promisify(execFile);

function createStubImagePipeline() {
	return {
		resolveLocalPath: () => null,
		processLocalImage: async () => null,
	};
}

test("transforms GitHub-style callouts and preserves regular blockquotes", async () => {
	const renderer = new MarkdownRenderer(createStubImagePipeline());
	await renderer.init();

	const md = `
> [!NOTE]
> Useful context with **bold** and \`code\`.

> [!TIP] Pro Tip
> First paragraph.
>
> Second paragraph.

> [!IMPORTANT]
> Key requirement to remember.

> [!WARNING] Single line warning with *emphasis*.

> [!caution]
> Destructive action ahead.

> A regular blockquote stays a blockquote.
`;

	const { html } = await renderer.render(md);

	for (const type of ["note", "tip", "important", "warning", "caution"]) {
		assert.ok(
			html.includes(`<aside class="callout callout--${type}" role="note">`),
			`expected callout--${type} aside in rendered HTML`
		);
	}

	assert.ok(html.includes('<span class="callout__label">Note</span>'));
	assert.ok(html.includes("<strong>bold</strong>"));
	assert.ok(html.includes("<code>code</code>"));
	assert.ok(html.includes('<span class="callout__label">Pro Tip</span>'));
	assert.ok(html.includes("<p>First paragraph.</p>"));
	assert.ok(html.includes("<p>Second paragraph.</p>"));
	assert.ok(html.includes('<span class="callout__label">Warning</span>'));
	assert.ok(html.includes("Single line warning with <em>emphasis</em>."));
	assert.ok(html.includes('<span class="callout__label">Caution</span>'));
	assert.ok(html.includes("<blockquote>\n<p>A regular blockquote stays a blockquote.</p>\n</blockquote>"));
	assert.ok(!html.includes("[!NOTE]"));
	assert.ok(!html.includes("[!caution]"));
});

test("renders and hydrates standalone :::card bookmark link cards without lightbox interference", async () => {
	const renderer = new MarkdownRenderer(createStubImagePipeline());
	await renderer.init();

	const md = `
:::card https://github.com/stonega/crane

:::card https://example.com/article
:::

:::card /posts/my-2024-review/

:::card javascript:alert(1)
`;

	const initial = await renderer.render(md);

	// Unsafe URL should not become a bookmark card.
	assert.ok(!initial.html.includes('href="javascript:alert(1)"'));

	// Bookmark URLs are discoverable by link-previews collector.
	const discovered = extractBookmarkUrlsFromHtml(initial.html);
	assert.deepEqual(discovered, [
		"https://github.com/stonega/crane",
		"https://example.com/article",
		"/posts/my-2024-review/",
	]);

	// Images inside bookmark cards must not be lightboxed or wrapped in article-figure.
	assert.ok(!initial.html.includes("data-lightbox="));
	assert.ok(!initial.html.includes("article-figure"));

	// Hydrate with build-time link preview metadata.
	const previewMap = new Map([
		[
			"https://github.com/stonega/crane",
			{
				type: "external",
				domain: "GitHub",
				title: "stonega/crane",
				description: "Bespoke Node.js ESM static site generator.",
				favicon: "https://github.com/favicon.ico",
				image: "https://opengraph.githubassets.com/crane.png",
			},
		],
		[
			"/posts/my-2024-review/",
			{
				type: "internal",
				domain: "stonegate.me",
				title: "My 2024 Review",
				description: "Reflections on 2024.",
			},
		],
	]);

	const hydrated = hydrateBookmarkCards(initial.html, previewMap);
	assert.ok(hydrated.includes('class="bookmark-card bookmark-card--with-media"'));
	assert.ok(hydrated.includes('href="https://github.com/stonega/crane" target="_blank" rel="noopener noreferrer"'));
	assert.ok(hydrated.includes('<span class="bookmark-card__title">stonega/crane</span>'));
	assert.ok(hydrated.includes('<span class="bookmark-card__desc">Bespoke Node.js ESM static site generator.</span>'));
	assert.ok(hydrated.includes('<span class="bookmark-card__domain">GitHub</span>'));
	assert.ok(hydrated.includes('class="bookmark-card__favicon" src="https://github.com/favicon.ico"'));
	assert.ok(hydrated.includes('class="bookmark-card__image" src="https://opengraph.githubassets.com/crane.png"'));

	// Internal bookmark card should not open in a new tab and should display internal metadata.
	assert.ok(hydrated.includes('href="/posts/my-2024-review/" data-bookmark-url="/posts/my-2024-review/"'));
	assert.ok(hydrated.includes('<span class="bookmark-card__title">My 2024 Review</span>'));

	// Missing metadata falls back cleanly to domain/path.
	assert.ok(hydrated.includes('<span class="bookmark-card__title">example.com/article</span>'));

	// Also verify buildLinkPreviews hydrates bookmark cards inside content objects.
	const mockContent = {
		home: { html: initial.html },
		posts: [
			{
				url: "/posts/my-2024-review/",
				title: "My 2024 Review",
				description: "Reflections on 2024.",
				dateIso: "2025-01-01",
				readingTime: { shortLabel: "2 min" },
				tags: ["review"],
				cover: "",
				html: '<p>Hello</p>',
			},
		],
		primaryPosts: [],
		tips: [],
		harness: { prompts: [], skills: [] },
	};
	await buildLinkPreviews(mockContent, { skipNetwork: true });
	assert.ok(mockContent.home.html.includes('<span class="bookmark-card__title">My 2024 Review</span>'));
});

test("computes same-language and paired-translation backlinks accurately", () => {
	const targetZh = {
		title: "2024 年度回顾",
		url: "/posts/my-2024-review/",
		lang: "zh-CN",
		translationKey: "my_2024_review",
		date: new Date("2025-01-01T00:00:00Z"),
		dateIso: "2025-01-01",
		html: '<p>Self link <a href="/posts/my-2024-review/#code">here</a> and own translation <a href="/posts/my-2024-review/en/">EN</a>.</p>',
	};
	const targetEn = {
		title: "My 2024 Review",
		url: "/posts/my-2024-review/en/",
		lang: "en",
		translationKey: "my_2024_review",
		date: new Date("2025-01-01T00:00:00Z"),
		dateIso: "2025-01-01",
		html: "<p>Original review.</p>",
	};
	targetZh.translations = [targetZh, targetEn];
	targetEn.translations = [targetZh, targetEn];

	const sourceZh = {
		title: "我的 Kitty 工作流",
		url: "/posts/kitty-workflow/",
		lang: "zh-CN",
		translationKey: "kitty_workflow",
		date: new Date("2026-11-12T00:00:00Z"),
		dateIso: "2026-11-12",
		html: '<p>See <a href="/posts/my-2024-review">review</a> and <a href="https://stonegate.me/posts/my-2024-review/#life">again</a>.</p>',
	};
	const sourceEn = {
		title: "My Kitty Workflow",
		url: "/posts/kitty-workflow/en/",
		lang: "en",
		translationKey: "kitty_workflow",
		date: new Date("2026-11-12T00:00:00Z"),
		dateIso: "2026-11-12",
		html: "<p>Even without repeating the link explicitly, paired translation matches.</p>",
	};
	sourceZh.translations = [sourceZh, sourceEn];
	sourceEn.translations = [sourceZh, sourceEn];

	const posts = [targetZh, targetEn, sourceZh, sourceEn];
	attachBacklinks(posts);

	// Deduplicated, no self-links, matched by language.
	assert.deepEqual(
		targetZh.backlinks.map((p) => p.url),
		["/posts/kitty-workflow/"]
	);
	assert.deepEqual(
		targetEn.backlinks.map((p) => p.url),
		["/posts/kitty-workflow/en/"]
	);
	assert.deepEqual(sourceZh.backlinks, []);
	assert.deepEqual(sourceEn.backlinks, []);

	// Verify rendered post page includes localized backlinks heading.
	const renderedZh = renderPostPage({
		post: {
			...targetZh,
			tags: ["review"],
			primaryTag: "review",
			description: "desc",
			toc: [],
			readingTime: { label: "2 分钟", shortLabel: "2 分钟", wordCount: 500 },
			relatedPosts: [],
			prevPost: null,
			nextPost: null,
		},
		linkPreviews: {},
		devMode: false,
	});
	assert.ok(renderedZh.includes('class="backlinks"'));
	assert.ok(renderedZh.includes("提及此文"));
	assert.ok(renderedZh.includes('href="/posts/kitty-workflow/"'));

	const renderedEn = renderPostPage({
		post: {
			...targetEn,
			tags: ["review"],
			primaryTag: "review",
			description: "desc",
			toc: [],
			readingTime: { label: "2 min read", shortLabel: "2 min", wordCount: 300 },
			relatedPosts: [],
			prevPost: null,
			nextPost: null,
		},
		linkPreviews: {},
		devMode: false,
	});
	assert.ok(renderedEn.includes("Referenced by"));
	assert.ok(renderedEn.includes('href="/posts/kitty-workflow/en/"'));
});

test("full site build attaches backlinks for kitty-codex-workflow -> my-2024-review", async () => {
	await buildSite({ skipNetworkPreviews: true });

	const reviewZhHtml = await readFile(path.join(siteConfig.paths.outDir, "posts/my-2024-review/index.html"), "utf8");
	assert.ok(reviewZhHtml.includes('class="backlinks"'));
	assert.ok(reviewZhHtml.includes("提及此文"));
	assert.ok(reviewZhHtml.includes('href="/posts/kitty-codex-workflow/"'));

	const reviewEnHtml = await readFile(path.join(siteConfig.paths.outDir, "posts/my-2024-review/en/index.html"), "utf8");
	assert.ok(reviewEnHtml.includes('class="backlinks"'));
	assert.ok(reviewEnHtml.includes("Referenced by"));
	assert.ok(reviewEnHtml.includes('href="/posts/kitty-codex-workflow/en/"'));
});

test("new-post CLI scaffolds bilingual post pair and images directory in a temp dir", async () => {
	const tmpDir = await mkdtemp(path.join(os.tmpdir(), "crane-new-post-"));
	const scriptPath = path.join(siteConfig.paths.rootDir, "scripts", "new-post.mjs");

	try {
		const { stdout } = await execFileAsync(process.execPath, [
			scriptPath,
			"hello-crane-world",
			"--title",
			"你好：Crane",
			"--en-title",
			"Hello: Crane",
			"--tags",
			"notes, tooling",
			"--date",
			"2026-12-25",
			"--draft",
			"--dir",
			tmpDir,
		]);

		assert.ok(stdout.includes("hello-crane-world"));

		const postDir = path.join(tmpDir, "hello-crane-world");
		const imagesStats = await stat(path.join(postDir, "images"));
		assert.equal(imagesStats.isDirectory(), true);

		const zhRaw = await readFile(path.join(postDir, "hello-crane-world.md"), "utf8");
		const enRaw = await readFile(path.join(postDir, "hello-crane-world.en.md"), "utf8");

		assert.match(zhRaw, /^---\n/);
		assert.ok(zhRaw.includes('title: 你好：Crane'));
		assert.ok(zhRaw.includes('date: "2026-12-25"'));
		assert.ok(zhRaw.includes("tags: [notes, tooling]"));
		assert.ok(zhRaw.includes("permalink: posts/hello-crane-world/index.html"));
		assert.ok(zhRaw.includes("draft: true"));
		assert.ok(!zhRaw.includes("isTranslation:"));

		assert.match(enRaw, /^---\n/);
		assert.ok(enRaw.includes('title: "Hello: Crane"'));
		assert.ok(enRaw.includes('date: "2026-12-25"'));
		assert.ok(enRaw.includes("tags: [notes, tooling]"));
		assert.ok(enRaw.includes("permalink: posts/hello-crane-world/en/index.html"));
		assert.ok(enRaw.includes("lang: en"));
		assert.ok(enRaw.includes("isTranslation: true"));
		assert.ok(enRaw.includes("draft: true"));

		// Duplicate slug without --force must fail cleanly.
		await assert.rejects(
			execFileAsync(process.execPath, [scriptPath, "hello-crane-world", "--dir", tmpDir]),
			/already exists/i
		);

		// Slug without --title derives clean title-cased title.
		await execFileAsync(process.execPath, [scriptPath, "quick-note", "--dir", tmpDir]);
		const quickZhRaw = await readFile(path.join(tmpDir, "quick-note", "quick-note.md"), "utf8");
		assert.ok(quickZhRaw.includes("title: Quick Note"));
		assert.ok(quickZhRaw.includes("tags: []"));
		assert.ok(!quickZhRaw.includes("draft:"));
	} finally {
		await rm(tmpDir, { recursive: true, force: true });
	}
});
