import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "../utils/frontmatter.js";
import { z } from "zod";
import { siteConfig } from "../config.js";
import { estimateReadingTime, formatIsoDate, parseDate } from "../utils/date.js";
import { normalizePathname, stripHtml } from "../utils/html.js";
import { slugifyAscii } from "../utils/slug.js";

const postFrontmatterSchema = z.object({
	title: z.string().min(1),
	date: z.union([z.string(), z.date()]),
	tags: z.array(z.union([z.string(), z.number()])).optional().default([]),
	description: z.string().optional().default(""),
	permalink: z.string().optional(),
	cover: z.string().optional(),
	lang: z.string().optional(),
	isTranslation: z.boolean().optional().default(false),
	draft: z.boolean().optional().default(false),
});

const tipFrontmatterSchema = z.object({
	title: z.string().min(1),
	date: z.union([z.string(), z.date()]).optional(),
	description: z.string().optional().default(""),
	permalink: z.string().optional(),
	icon: z.string().optional().default(""),
	draft: z.boolean().optional().default(false),
});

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
	return results;
}

function resolvePermalink(rawPermalink, title, fallbackPrefix, fallbackStem) {
	if (!rawPermalink) {
		const slug = slugifyAscii(title) || slugifyAscii(fallbackStem) || "entry";
		return normalizePathname(`/${fallbackPrefix}/${slug}/`);
	}

	const replaced = rawPermalink.replace(/\{\{\s*title\s*\|\s*slug(?:ify)?\s*\}\}/gi, () => {
		const slug = slugifyAscii(title) || slugifyAscii(fallbackStem) || "entry";
		return slug;
	});

	return normalizePathname(replaced);
}

function deriveTranslationKey(filePath, baseDir) {
	const rel = path.relative(baseDir, filePath).replace(/\\/g, "/");
	return rel.replace(/(\.(en|zh))?\.md$/i, "");
}

function normalizeTags(rawTags = []) {
	return rawTags
		.flat(Infinity)
		.map((tag) => String(tag).trim())
		.filter((tag) => tag && !["all", "posts", "primaryPosts"].includes(tag));
}

function createExcerpt(html, fallback = "") {
	const text = stripHtml(html);
	if (!text) return fallback;
	if (text.length <= 160) return text;
	return `${text.slice(0, 157).trimEnd()}...`;
}

export async function loadAllContent(markdownRenderer, { includeDrafts = false } = {}) {
	const blogDir = path.join(siteConfig.paths.contentDir, "blog");
	const tipsDir = path.join(siteConfig.paths.contentDir, "tips");
	const homeFile = path.join(siteConfig.paths.contentDir, "index.md");
	const harnessFile = path.join(siteConfig.paths.dataDir, "harness.json");

	// 1. Load Home content
	const homeRaw = await readFile(homeFile, "utf8");
	const homeParsed = parseFrontmatter(homeRaw);
	const homeRendered = await markdownRenderer.render(homeParsed.content, {
		sourceFilePath: homeFile,
		enableHeadingAnchors: false,
		enableLightbox: true,
	});
	const home = {
		title: homeParsed.data.title || siteConfig.title,
		description: homeParsed.data.description || siteConfig.description,
		html: homeRendered.html,
		url: "/",
	};

	// 2. Load Blog Posts
	const blogFiles = await walkMarkdownFiles(blogDir);
	const posts = [];

	for (const filePath of blogFiles) {
		const raw = await readFile(filePath, "utf8");
		const parsed = parseFrontmatter(raw);
		const normalizedRawTags = normalizeTags(Array.isArray(parsed.data.tags) ? parsed.data.tags : []);
		const data = postFrontmatterSchema.parse({
			...parsed.data,
			tags: normalizedRawTags,
		});

		if (data.draft && !includeDrafts) {
			continue;
		}

		const stem = path.basename(filePath, ".md");
		const inferredLang = stem.endsWith(".en") ? "en" : siteConfig.defaultPostLanguage;
		const lang = data.lang || inferredLang;
		const date = parseDate(data.date);
		const url = resolvePermalink(data.permalink, data.title, "posts", stem);
		const translationKey = deriveTranslationKey(filePath, blogDir);

		const rendered = await markdownRenderer.render(parsed.content, {
			sourceFilePath: filePath,
			enableHeadingAnchors: true,
			enableLightbox: true,
		});

		const readingTime = estimateReadingTime(parsed.content, lang);
		const cleanDescription =
			data.description && data.description.trim() !== "." ? data.description.trim() : createExcerpt(rendered.html);

		posts.push({
			type: "post",
			title: data.title,
			date,
			dateIso: formatIsoDate(date),
			year: date.getUTCFullYear(),
			tags: data.tags,
			primaryTag: data.tags[0] || "CRANE",
			description: cleanDescription,
			cover: data.cover || null,
			lang,
			isTranslation: data.isTranslation,
			translationKey,
			url,
			filePath,
			html: rendered.html,
			toc: rendered.toc,
			readingTime,
			plainText: stripHtml(rendered.html),
		});
	}

	// Sort chronologically ascending first (matching Eleventy's prev/next order), then build derived views.
	posts.sort((a, b) => a.date.getTime() - b.date.getTime() || a.url.localeCompare(b.url));

	// Attach sibling translations & prev/next links per language.
	const byTranslationKey = new Map();
	for (const post of posts) {
		const list = byTranslationKey.get(post.translationKey) || [];
		list.push(post);
		byTranslationKey.set(post.translationKey, list);
	}
	for (const list of byTranslationKey.values()) {
		list.sort((a, b) => (a.lang === "zh-CN" ? -1 : b.lang === "zh-CN" ? 1 : a.lang.localeCompare(b.lang)));
	}

	const byLanguage = new Map();
	for (const post of posts) {
		const list = byLanguage.get(post.lang) || [];
		list.push(post);
		byLanguage.set(post.lang, list);
	}

	for (const post of posts) {
		post.translations = byTranslationKey.get(post.translationKey) || [post];
		const langList = byLanguage.get(post.lang) || [];
		const idx = langList.indexOf(post);
		post.prevPost = idx > 0 ? langList[idx - 1] : null;
		post.nextPost = idx >= 0 && idx < langList.length - 1 ? langList[idx + 1] : null;
	}

	// Attach related posts (same language, ranked by shared tags + recency).
	for (const post of posts) {
		const postTagSet = new Set(post.tags.map((t) => t.toLowerCase()));
		post.relatedPosts = (byLanguage.get(post.lang) || [])
			.filter((other) => other.url !== post.url)
			.map((other) => {
				const shared = other.tags.filter((t) => postTagSet.has(t.toLowerCase())).length;
				return { other, shared };
			})
			.filter((item) => item.shared > 0)
			.sort((a, b) => b.shared - a.shared || b.other.date.getTime() - a.other.date.getTime())
			.slice(0, 3)
			.map((item) => item.other);
	}

	const primaryPosts = posts.filter((p) => !p.isTranslation).sort((a, b) => b.date.getTime() - a.date.getTime());

	// 3. Build Tag Index (from primary posts, preserving display casing).
	const tagMap = new Map();
	for (const post of primaryPosts) {
		for (const tag of post.tags) {
			const slug = slugifyAscii(tag) || tag.toLowerCase();
			const existing = tagMap.get(slug) || { name: tag, slug, posts: [] };
			existing.posts.push(post);
			tagMap.set(slug, existing);
		}
	}
	const tags = [...tagMap.values()].sort((a, b) => b.posts.length - a.posts.length || a.name.localeCompare(b.name));

	// 4. Load Tips
	const tipFiles = await walkMarkdownFiles(tipsDir);
	const tips = [];
	for (const filePath of tipFiles) {
		const raw = await readFile(filePath, "utf8");
		const parsed = parseFrontmatter(raw);
		const data = tipFrontmatterSchema.parse(parsed.data);
		if (data.draft && !includeDrafts) continue;

		const stem = path.basename(filePath, ".md");
		const url = resolvePermalink(data.permalink, data.title, "tips", stem);
		const rendered = await markdownRenderer.render(parsed.content, {
			sourceFilePath: filePath,
			enableHeadingAnchors: false,
			enableLightbox: true,
		});

		tips.push({
			type: "tip",
			title: data.title,
			date: data.date ? parseDate(data.date) : null,
			description: data.description || `${data.title} tips.`,
			icon: data.icon,
			url,
			html: rendered.html,
			plainText: stripHtml(rendered.html),
		});
	}
	tips.sort((a, b) => a.title.localeCompare(b.title));

	// 5. Load Harness Data
	let harness = { repo: null, syncedAt: "", prompts: [], skills: [] };
	try {
		harness = JSON.parse(await readFile(harnessFile, "utf8"));
	} catch {
		// Harness data optional.
	}

	return {
		home,
		posts,
		primaryPosts,
		tags,
		tips,
		harness,
	};
}
