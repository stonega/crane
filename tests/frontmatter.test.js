import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { siteConfig } from "../src/config.js";
import { parseFrontmatter } from "../src/utils/frontmatter.js";

async function walkMarkdownFiles(dir) {
	const results = [];
	const entries = await readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		const fullPath = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			results.push(...(await walkMarkdownFiles(fullPath)));
		} else if (entry.isFile() && entry.name.endsWith(".md")) {
			results.push(fullPath);
		}
	}
	return results.sort();
}

test("parses basic frontmatter with quoted dates, unquoted dates, tag arrays, and booleans", () => {
	const input = [
		"---",
		'title: "Hello: World #1"',
		'date: "2026-11-12"',
		"published: 2025-02-06",
		"tags: [2021, review, 'react, hooks', \"quoted: tag\"]",
		"isTranslation: true",
		"draft: false",
		"count: 42",
		"ratio: 3.14",
		"emptyVal:",
		"nullVal: ~",
		"---",
		"",
		"# Body Heading",
		"",
		"---",
		"",
		"After horizontal rule.",
	].join("\n");

	const { data, content } = parseFrontmatter(input);

	assert.equal(data.title, "Hello: World #1");
	assert.equal(data.date, "2026-11-12");
	assert.equal(typeof data.date, "string");
	assert.ok(data.published instanceof Date);
	assert.equal(data.published.toISOString(), "2025-02-06T00:00:00.000Z");
	assert.deepEqual(data.tags, [2021, "review", "react, hooks", "quoted: tag"]);
	assert.equal(data.isTranslation, true);
	assert.equal(data.draft, false);
	assert.equal(data.count, 42);
	assert.equal(data.ratio, 3.14);
	assert.equal(data.emptyVal, null);
	assert.equal(data.nullVal, null);
	assert.equal(content, "\n# Body Heading\n\n---\n\nAfter horizontal rule.");
});

test("parses multiline YAML block scalars, folded scalars, block arrays, and nested objects", () => {
	const input = [
		"---",
		"literal: |",
		"  line one",
		"  line two",
		"literalStrip: |-",
		"  no trailing newline",
		"folded: >",
		"  first line",
		"  second line",
		"",
		"  new paragraph",
		"foldedStrip: >-",
		"  hello",
		"  world",
		"tags:",
		"  - kitty",
		"  - codex",
		"  - 2026",
		"zeroIndentTags:",
		"- alpha",
		"- beta",
		"multilineFlow: [",
		"  one,",
		"  two,",
		"  three",
		"]",
		"meta:",
		"  author: Stone",
		"  pinned: true",
		'  url: https://sw.kovidgoyal.net/kitty/conf/#opt-kitty.allow_remote_control',
		"inlineObj: { a: 1, b: 'it''s ok' }",
		"---",
		"Body text.",
	].join("\n");

	const { data, content } = parseFrontmatter(input);

	assert.equal(data.literal, "line one\nline two\n");
	assert.equal(data.literalStrip, "no trailing newline");
	assert.equal(data.folded, "first line second line\nnew paragraph\n");
	assert.equal(data.foldedStrip, "hello world");
	assert.deepEqual(data.tags, ["kitty", "codex", 2026]);
	assert.deepEqual(data.zeroIndentTags, ["alpha", "beta"]);
	assert.deepEqual(data.multilineFlow, ["one", "two", "three"]);
	assert.deepEqual(data.meta, {
		author: "Stone",
		pinned: true,
		url: "https://sw.kovidgoyal.net/kitty/conf/#opt-kitty.allow_remote_control",
	});
	assert.deepEqual(data.inlineObj, { a: 1, b: "it's ok" });
	assert.equal(content, "Body text.");
});

test("handles comments, CRLF, BOM, empty frontmatter, missing frontmatter, and prototype pollution safely", () => {
	const crlfBom = "\uFEFF---\r\n# leading comment\r\ntitle: Test # inline comment\r\n__proto__: polluted\r\nconstructor: bad\r\n---\r\nBody\r\n";
	const parsed = parseFrontmatter(crlfBom);
	assert.equal(parsed.data.title, "Test");
	assert.equal(Object.prototype.hasOwnProperty.call(parsed.data, "__proto__"), false);
	assert.equal(Object.prototype.hasOwnProperty.call(parsed.data, "constructor"), false);
	assert.equal(({}).polluted, undefined);
	assert.equal(parsed.content, "Body\r\n");

	const emptyFm = parseFrontmatter("---\n---\nOnly body");
	assert.deepEqual(emptyFm, { data: {}, content: "Only body" });

	const noFm = parseFrontmatter("# Just Markdown\nNo frontmatter here.");
	assert.deepEqual(noFm, { data: {}, content: "# Just Markdown\nNo frontmatter here." });

	const invalidDate = parseFrontmatter("---\ndate: 2025-02-30\n---\n");
	assert.equal(invalidDate.data.date, "2025-02-30");
});

test("parses all existing blog posts, tips, and home page identically to expected schema", async () => {
	const homePath = path.join(siteConfig.paths.contentDir, "index.md");
	const homeParsed = parseFrontmatter(await readFile(homePath, "utf8"));
	assert.equal(homeParsed.data.title, "Stone");
	assert.equal(homeParsed.data.description, "Hey, I am Stone.");
	assert.ok(homeParsed.content.includes("STONE"));

	const blogFiles = await walkMarkdownFiles(path.join(siteConfig.paths.contentDir, "blog"));
	assert.ok(blogFiles.length >= 20, `expected >= 20 blog markdown files, got ${blogFiles.length}`);

	const byFile = new Map();
	for (const filePath of blogFiles) {
		const raw = await readFile(filePath, "utf8");
		const parsed = parseFrontmatter(raw);
		const rel = path.relative(siteConfig.paths.contentDir, filePath).replace(/\\/g, "/");
		byFile.set(rel, parsed);

		assert.equal(typeof parsed.data.title, "string", `${rel}: title must be string`);
		assert.ok(parsed.data.title.length > 0, `${rel}: title must be non-empty`);
		assert.ok(
			typeof parsed.data.date === "string" || parsed.data.date instanceof Date,
			`${rel}: date must be string or Date`
		);
		assert.ok(Array.isArray(parsed.data.tags), `${rel}: tags must be array`);
		assert.ok(!parsed.content.trimStart().startsWith("---\ntitle:"), `${rel}: frontmatter leaked into content`);
		assert.ok(parsed.content.trim().length > 0, `${rel}: body content must be non-empty`);
	}

	// Spot-check key historical files covering unquoted dates, quoted dates, numeric tags, covers, and booleans.
	const holiday = byFile.get("blog/2025_spring_festival_holiday/2025_spring_festival_holiday.en.md");
	assert.ok(holiday.data.date instanceof Date);
	assert.equal(holiday.data.date.toISOString(), "2025-02-06T00:00:00.000Z");
	assert.deepEqual(holiday.data.tags, ["holiday", "life"]);
	assert.equal(holiday.data.lang, "en");
	assert.equal(holiday.data.isTranslation, true);

	const kitty = byFile.get("blog/kitty_codex_workflow/kitty_codex_workflow.md");
	assert.equal(kitty.data.title, "我的 Kitty 日常开发工作流");
	assert.equal(kitty.data.date, "2026-11-12");
	assert.equal(kitty.data.cover, "/img/kitty-codex-cover.png");
	assert.deepEqual(kitty.data.tags, ["kitty", "codex", "terminal"]);

	const review2021 = byFile.get("blog/my_2021_review.md");
	assert.deepEqual(review2021.data.tags, [2021, "review"]);
	assert.equal(review2021.data.permalink, "posts/{{ title | slug }}/index.html");

	const reactPost = byFile.get("blog/think_in_react.md");
	assert.equal(reactPost.data.title, "Thinking in React");
	assert.equal(reactPost.data.date, "2021-10-22");
	assert.deepEqual(reactPost.data.tags, ["react", "translate"]);
	assert.ok(!reactPost.content.includes("beta.reactjs.org"));

	const tipFiles = await walkMarkdownFiles(path.join(siteConfig.paths.contentDir, "tips"));
	assert.ok(tipFiles.length >= 8, `expected >= 8 tip markdown files, got ${tipFiles.length}`);

	for (const filePath of tipFiles) {
		const raw = await readFile(filePath, "utf8");
		const parsed = parseFrontmatter(raw);
		const rel = path.relative(siteConfig.paths.contentDir, filePath).replace(/\\/g, "/");
		assert.equal(typeof parsed.data.title, "string", `${rel}: tip title must be string`);
		assert.equal(typeof parsed.data.icon, "string", `${rel}: tip icon must be string`);
		assert.ok(parsed.data.icon.startsWith("https://"), `${rel}: tip icon URL should be preserved`);
		assert.equal(typeof parsed.content, "string", `${rel}: tip content should be string`);
		if (rel === "tips/life.md") {
			assert.equal(parsed.content, "", "tips/life.md closes frontmatter at EOF with empty body");
		} else {
			assert.ok(parsed.content.trim().length > 0, `${rel}: tip body should be non-empty`);
		}
	}
});
