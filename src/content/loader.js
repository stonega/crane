import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "../utils/frontmatter.js";
import { z } from "zod";
import { siteConfig } from "../config.js";
import { estimateReadingTime, formatIsoDate, parseDate, parseOptionalDate } from "../utils/date.js";
import { escapeAttr, escapeHtml, normalizePathname, stripHtml } from "../utils/html.js";
import { slugifyAscii } from "../utils/slug.js";

const postFrontmatterSchema = z.object({
	title: z.string().min(1),
	date: z.union([z.string(), z.date()]),
	updated: z.union([z.string(), z.date()]).optional(),
	tags: z.array(z.union([z.string(), z.number()])).optional().default([]),
	description: z.string().optional().default(""),
	permalink: z.string().optional(),
	cover: z.string().optional(),
	lang: z.string().optional(),
	isTranslation: z.boolean().optional().default(false),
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

function extractInternalPostPaths(html = "", siteUrl = siteConfig.url) {
	const paths = new Set();
	const hrefRegex = /\bhref="([^"]+)"/gi;
	let origin = "";
	try {
		origin = new URL(siteUrl).origin.toLowerCase();
	} catch {
		origin = "";
	}

	let match;
	while ((match = hrefRegex.exec(html)) !== null) {
		const raw = match[1]
			.replace(/&amp;/g, "&")
			.trim();
		if (!raw || raw.startsWith("#") || /^(mailto:|tel:|javascript:)/i.test(raw)) {
			continue;
		}

		let pathname = "";
		if (raw.startsWith("/") && !raw.startsWith("//")) {
			pathname = raw.split(/[?#]/)[0];
		} else if (/^https?:\/\//i.test(raw)) {
			try {
				const parsed = new URL(raw);
				if (origin && parsed.origin.toLowerCase() === origin) {
					pathname = parsed.pathname;
				}
			} catch {
				continue;
			}
		}

		if (pathname) {
			paths.add(normalizePathname(pathname));
		}
	}
	return [...paths];
}

export function attachBacklinks(posts, { siteUrl = siteConfig.url } = {}) {
	const byUrl = new Map();
	const byTranslationKey = new Map();

	for (const post of posts) {
		const normalizedUrl = normalizePathname(post.url);
		byUrl.set(normalizedUrl, post);
		const key = post.translationKey || normalizedUrl;
		const group = byTranslationKey.get(key) || [];
		group.push(post);
		byTranslationKey.set(key, group);
	}

	// Map target post URL -> Map<sourceTranslationKey, { post, exactLang }>
	const backlinksByTarget = new Map();
	for (const post of posts) {
		backlinksByTarget.set(normalizePathname(post.url), new Map());
	}

	const addBacklink = (targetPost, sourcePost) => {
		const targetKey = targetPost.translationKey || normalizePathname(targetPost.url);
		const sourceKey = sourcePost.translationKey || normalizePathname(sourcePost.url);
		if (targetKey === sourceKey) return;

		const bucket = backlinksByTarget.get(normalizePathname(targetPost.url));
		if (!bucket) return;

		const exactLang = sourcePost.lang === targetPost.lang;
		const existing = bucket.get(sourceKey);
		if (!existing || (exactLang && !existing.exactLang)) {
			bucket.set(sourceKey, { post: sourcePost, exactLang });
		}
	};

	for (const source of posts) {
		const sourceKey = source.translationKey || normalizePathname(source.url);
		const sourceSiblings = source.translations?.length ? source.translations : byTranslationKey.get(sourceKey) || [source];
		const linkedPaths = extractInternalPostPaths(source.html, siteUrl);

		for (const linkedPath of linkedPaths) {
			const target = byUrl.get(linkedPath);
			if (!target) continue;

			const targetKey = target.translationKey || normalizePathname(target.url);
			if (targetKey === sourceKey) continue;

			const targetSiblings = target.translations?.length ? target.translations : byTranslationKey.get(targetKey) || [target];

			// 1. Pair each target translation with the matching-language translation of the source.
			for (const targetCandidate of targetSiblings) {
				const matchingSource = sourceSiblings.find((s) => s.lang === targetCandidate.lang);
				if (matchingSource) {
					addBacklink(targetCandidate, matchingSource);
				}
			}

			// 2. If the directly linked target has no source translation in its language,
			//    still record the direct source unless a matching target translation already received it.
			const targetHasSourceLang = targetSiblings.some((t) => t.lang === source.lang);
			const sourceHasTargetLang = sourceSiblings.some((s) => s.lang === target.lang);
			if (!sourceHasTargetLang && !targetHasSourceLang) {
				addBacklink(target, source);
			}
		}
	}

	for (const post of posts) {
		const bucket = backlinksByTarget.get(normalizePathname(post.url));
		post.backlinks = bucket
			? [...bucket.values()]
					.map((entry) => entry.post)
					.sort((a, b) => {
						const aTime = a.date instanceof Date ? a.date.getTime() : 0;
						const bTime = b.date instanceof Date ? b.date.getTime() : 0;
						return bTime - aTime || a.url.localeCompare(b.url);
					})
			: [];
	}

	return posts;
}

const GROUP_ICONS = {
	gnome: `<svg class="app-group__glyph" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.75" y="2.5" width="12.5" height="8.5" rx="1.5"/><path d="M5.5 13.5h5M8 11v2.5" stroke-linecap="round"/></svg>`,
	mobile: `<svg class="app-group__glyph" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="1.75" width="8" height="12.5" rx="1.75"/><path d="M7 11.75h2" stroke-linecap="round"/></svg>`,
};

async function renderAppMedia(srcPath, alt, imagePipeline, { className = "", lightbox = true } = {}) {
	if (!srcPath) return "";
	const localPath = imagePipeline.resolveLocalPath(srcPath, null);
	const processed = localPath ? await imagePipeline.processLocalImage(localPath) : null;
	const src = processed ? processed.src : srcPath;
	const widthAttr = processed?.width ? ` width="${processed.width}"` : "";
	const heightAttr = processed?.height ? ` height="${processed.height}"` : "";
	const clsAttr = className ? ` class="${escapeAttr(className)}"` : "";
	const lbAttr = lightbox ? ' data-lightbox="true"' : "";
	const imgTag = `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}"${widthAttr}${heightAttr}${clsAttr} loading="lazy" decoding="async"${lbAttr}>`;
	if (processed?.webpSrc) {
		return `<picture><source type="image/webp" srcset="${escapeAttr(processed.webpSrc)}">${imgTag}</picture>`;
	}
	return imgTag;
}

async function renderAppsShowcase(appsData, imagePipeline) {
	const groups = appsData?.groups || [];
	if (!groups.length) return "";

	const groupHtmlList = [];
	for (const group of groups) {
		const isGrid = group.layout === "grid";
		const cards = [];

		for (const app of group.items || []) {
			const titleHtml = app.url
				? `<a href="${escapeAttr(app.url)}" target="_blank" rel="noopener noreferrer" class="app-card__title" data-preview-url="${escapeAttr(app.url)}">${escapeHtml(app.name)}<span class="app-card__arrow" aria-hidden="true">↗</span></a>`
				: `<span class="app-card__title">${escapeHtml(app.name)}</span>`;

			const isMuted = (app.meta || "").toLowerCase() === "private";
			const metaHtml = app.meta
				? `<span class="app-card__meta${isMuted ? " is-muted" : ""}">${escapeHtml(app.meta)}</span>`
				: "";

			const iconHtml = app.icon
				? `<div class="app-card__icon">${await renderAppMedia(app.icon, `${app.name} icon`, imagePipeline, { lightbox: false })}</div>`
				: "";

			if (isGrid) {
				const stageHtml = app.image
					? `<div class="app-card__stage">${await renderAppMedia(app.image, app.alt || app.name, imagePipeline, { lightbox: true })}</div>`
					: "";
				cards.push(`<article class="app-card app-card--desktop">
	${stageHtml}
	<div class="app-card__body">
		<div class="app-card__row">
			${iconHtml}
			<div class="app-card__info">
				<div class="app-card__head">
					${titleHtml}
					${metaHtml}
				</div>
				${app.description ? `<p class="app-card__desc">${escapeHtml(app.description)}</p>` : ""}
			</div>
		</div>
	</div>
</article>`);
			} else {
				const thumbHtml = app.image
					? `<div class="app-card__thumb${app.transparent ? " is-transparent" : ""}" title="Preview screenshot">${await renderAppMedia(app.image, app.alt || app.name, imagePipeline, { lightbox: true })}</div>`
					: "";
				cards.push(`<article class="app-card app-card--mobile">
	${iconHtml}
	<div class="app-card__info">
		<div class="app-card__head">
			${titleHtml}
			${metaHtml}
		</div>
		${app.description ? `<p class="app-card__desc">${escapeHtml(app.description)}</p>` : ""}
	</div>
	${thumbHtml}
</article>`);
			}
		}

		const glyph = GROUP_ICONS[group.id] || "";
		groupHtmlList.push(`<section class="app-group app-group--${escapeAttr(group.id)}" aria-labelledby="apps-${escapeAttr(group.id)}">
	<div class="app-group__header">
		<h3 class="app-group__title" id="apps-${escapeAttr(group.id)}">${glyph}<span>${escapeHtml(group.label)}</span></h3>
		<span class="app-group__count">${(group.items || []).length}</span>
	</div>
	<div class="${isGrid ? "app-grid app-grid--desktop" : "app-list app-list--mobile"}">
		${cards.join("\n")}
	</div>
</section>`);
	}

	return `<div class="app-showcase">${groupHtmlList.join("\n")}</div>`;
}

export async function loadAllContent(markdownRenderer, { includeDrafts = false } = {}) {
	const blogDir = path.join(siteConfig.paths.contentDir, "blog");
	const homeFile = path.join(siteConfig.paths.contentDir, "index.md");
	const harnessFile = path.join(siteConfig.paths.dataDir, "harness.json");
	const appsFile = path.join(siteConfig.paths.dataDir, "apps.json");

	// 1. Load Home content & Apps Showcase
	let appsData = { groups: [] };
	try {
		appsData = JSON.parse(await readFile(appsFile, "utf8"));
	} catch {
		// Apps data optional.
	}

	const homeRaw = await readFile(homeFile, "utf8");
	const homeParsed = parseFrontmatter(homeRaw);
	const homeRendered = await markdownRenderer.render(homeParsed.content, {
		sourceFilePath: homeFile,
		enableHeadingAnchors: false,
		enableLightbox: true,
	});
	const appsHtml = await renderAppsShowcase(appsData, markdownRenderer.imagePipeline);
	const homeHtml = homeRendered.html.replace("<!--APPS-->", appsHtml);
	const home = {
		title: homeParsed.data.title || siteConfig.title,
		description: homeParsed.data.description || siteConfig.description,
		html: homeHtml,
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
		const dateIso = formatIsoDate(date);
		const parsedUpdated = data.updated ? parseOptionalDate(data.updated) : null;
		const parsedUpdatedIso = parsedUpdated ? formatIsoDate(parsedUpdated) : null;
		const hasUpdated = Boolean(parsedUpdated && parsedUpdatedIso && parsedUpdatedIso > dateIso);
		const updated = hasUpdated ? parsedUpdated : null;
		const updatedIso = hasUpdated ? parsedUpdatedIso : null;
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
			dateIso,
			updated,
			updatedIso,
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

	// Attach backlinks (same-language or matching translation).
	attachBacklinks(posts);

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

	// 4. Load Harness Data
	let harness = { tools: [] };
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
		harness,
	};
}
