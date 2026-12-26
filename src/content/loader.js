import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseFrontmatter } from "../utils/frontmatter.js";
import { z } from "zod";
import { siteConfig } from "../config.js";
import { estimateReadingTime, formatIsoDate, parseDate, parseOptionalDate } from "../utils/date.js";
import { escapeAttr, escapeHtml, normalizePathname, safeJsonForScript, stripHtml } from "../utils/html.js";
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

async function resolveAppAssetSrc(srcPath, imagePipeline) {
	if (!srcPath) return "";
	const localPath = imagePipeline.resolveLocalPath(srcPath, null);
	const processed = localPath ? await imagePipeline.processLocalImage(localPath) : null;
	return processed?.webpSrc || processed?.src || srcPath;
}

function inferAppLinkKind(url) {
	try {
		const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
		if (host === "github.com" || host.endsWith(".github.com")) return "github";
		if (host === "apps.apple.com" || host === "testflight.apple.com") return "ios";
		if (host === "play.google.com") return "android";
		if (host === "extensions.gnome.org") return "gnome";
		if (host === "flathub.org") return "download";
	} catch {
		// Fall through to web.
	}
	return "web";
}

function normalizeAppLinks(app) {
	if (Array.isArray(app.links)) {
		return app.links
			.filter((entry) => entry && typeof entry === "object")
			.map((entry) => {
				const url = typeof entry.url === "string" ? entry.url.trim() : "";
				const label = typeof entry.label === "string" ? entry.label.trim() : "";
				if (!url || !label || !/^(https?:\/\/|\/)/i.test(url)) return null;
				const rawKind = typeof entry.kind === "string" ? entry.kind.trim().toLowerCase() : "";
				const kind = rawKind || inferAppLinkKind(url);
				return { label, kind, url };
			})
			.filter(Boolean);
	}

	const fallbackUrl = typeof app.url === "string" ? app.url.trim() : "";
	if (!fallbackUrl || !/^(https?:\/\/|\/)/i.test(fallbackUrl)) return [];
	const kind = inferAppLinkKind(fallbackUrl);
	const label = kind === "github" ? "GitHub" : "Website";
	return [{ label, kind, url: fallbackUrl }];
}

async function renderAppsShowcase(appsData, imagePipeline) {
	const groups = appsData?.groups || [];
	if (!groups.length) return "";

	const branches = [];

	for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
		const group = groups[groupIndex];
		const isLastGroup = groupIndex === groups.length - 1;
		const items = group.items || [];

		const dirGuide = isLastGroup ? "└── " : "├── ";
		const trunkGuide = isLastGroup ? "    " : "│   ";
		const trunkAttr = isLastGroup ? "" : " data-guide-trunk";

		const leafRows = [];
		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			const app = items[itemIndex];
			const isLastItem = itemIndex === items.length - 1;
			const leafId = `${group.id}-${itemIndex}`;
			const branchGuide = isLastItem ? "└── " : "├── ";

			const iconHtml = app.icon
				? `<span class="app-leaf__icon">${await renderAppMedia(app.icon, `${app.name} icon`, imagePipeline, { lightbox: false })}</span>`
				: "";

			const [resolvedIcon, resolvedImage] = await Promise.all([
				app.icon ? resolveAppAssetSrc(app.icon, imagePipeline) : Promise.resolve(""),
				app.image ? resolveAppAssetSrc(app.image, imagePipeline) : Promise.resolve(""),
			]);
			const links = normalizeAppLinks(app);

			const previewData = {
				type: "app",
				title: app.name,
				category: group.label,
				meta: app.meta || "",
				description: app.description || "",
				icon: resolvedIcon,
				image: resolvedImage,
				transparent: Boolean(app.transparent),
				links,
			};
			const previewAttr = ` data-app-preview="${escapeAttr(JSON.stringify(previewData))}"`;
			const leafContent = `${iconHtml}<span class="app-leaf__name">${escapeHtml(app.name)}</span>`;
			const primaryUrl = (typeof app.url === "string" ? app.url.trim() : "") || links[0]?.url || "";

			const leafEl = primaryUrl
				? `<a href="${escapeAttr(primaryUrl)}" target="_blank" rel="noopener noreferrer" class="app-leaf" data-leaf-id="${escapeAttr(leafId)}" data-branch="${escapeAttr(group.id)}"${previewAttr}>${leafContent}</a>`
				: `<span class="app-leaf app-leaf--static" tabindex="0" data-leaf-id="${escapeAttr(leafId)}" data-branch="${escapeAttr(group.id)}"${previewAttr}>${leafContent}</span>`;

			leafRows.push(
				`<li class="app-tree__row app-tree__row--leaf" data-leaf-row="${escapeAttr(leafId)}" data-branch="${escapeAttr(group.id)}"><span class="app-tree__guide app-tree__guide--trunk"${trunkAttr} aria-hidden="true">${trunkGuide}</span><span class="app-tree__guide app-tree__guide--branch" data-guide-branch aria-hidden="true">${branchGuide}</span>${leafEl}</li>`
			);
		}

		branches.push(`<section class="app-branch app-branch--${escapeAttr(group.id)}" data-branch="${escapeAttr(group.id)}" aria-labelledby="apps-${escapeAttr(group.id)}">
	<div class="app-tree__row app-tree__row--dir" data-branch-header="${escapeAttr(group.id)}"><span class="app-tree__guide app-tree__guide--dir" data-guide-dir aria-hidden="true">${dirGuide}</span><h3 class="app-branch__title" id="apps-${escapeAttr(group.id)}"><button type="button" class="app-branch__toggle" data-branch-toggle aria-expanded="true" aria-controls="apps-list-${escapeAttr(group.id)}"><span class="app-tree__dir-name">${escapeHtml(group.label)}</span><span class="app-tree__slash" aria-hidden="true">/</span><span class="app-branch__meta" aria-hidden="true">${items.length}</span></button></h3></div>
	<div class="app-branch__panel" id="apps-list-${escapeAttr(group.id)}" data-branch-panel>
		<ul class="app-branch__leaves">
			${leafRows.join("\n\t\t\t")}
		</ul>
	</div>
</section>`);
	}

	return `<div class="app-tree" data-app-tree>
	<div class="app-tree__root"><button type="button" class="app-tree__root-toggle" data-tree-toggle-all aria-expanded="true" aria-label="Collapse all app directories"><span class="app-tree__dir-name">apps</span><span class="app-tree__slash" aria-hidden="true">/</span></button></div>
	<div class="app-tree__branches">
		${branches.join("\n\t\t")}
	</div>
</div>`;
}

function formatPodcastDuration(seconds) {
	const total = Math.max(0, Math.floor(Number(seconds) || 0));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n) => String(n).padStart(2, "0");
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function renderLushuPlayer(lushuData) {
	const episodes = Array.isArray(lushuData?.episodes) ? lushuData.episodes : [];
	if (!episodes.length) return "";

	const initial = episodes[0];
	const cover = lushuData.cover || "/img/lushu-cover.webp";
	const durationSec = Math.max(1, Number(initial.s) || 0);
	const durationText = formatPodcastDuration(initial.s);
	const epLabel = `EP.${initial.n}`;
	const dateText = initial.d || "";

	return `<div class="lushu-player" data-lushu-player data-state="idle">
	<div class="lushu-player__main">
		<button type="button" class="lushu-player__cover-btn" data-lushu-toggle aria-label="播放《路书》节目">
			<img class="lushu-player__cover" src="${escapeAttr(cover)}" alt="路书播客封面" width="56" height="56" loading="lazy" decoding="async">
			<span class="lushu-player__eq" aria-hidden="true"><i></i><i></i><i></i></span>
		</button>
		<div class="lushu-player__meta">
			<div class="lushu-player__eyebrow">
				<span class="lushu-player__ep" data-lushu-ep>${escapeHtml(epLabel)}</span>
				<span class="lushu-player__dot" aria-hidden="true">·</span>
				<time class="lushu-player__date" data-lushu-date datetime="${escapeAttr(dateText)}">${escapeHtml(dateText)}</time>
				<span class="lushu-player__count" aria-hidden="true">${episodes.length} 期</span>
			</div>
			<p class="lushu-player__title" data-lushu-title>${escapeHtml(initial.t)}</p>
		</div>
		<button type="button" class="lushu-player__play" data-lushu-toggle aria-label="播放" aria-pressed="false">
			<svg class="lushu-player__icon lushu-player__icon--play" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M4.25 2.75a.75.75 0 0 1 1.13-.65l8.5 5.25a.75.75 0 0 1 0 1.3l-8.5 5.25a.75.75 0 0 1-1.13-.65v-10.5Z"/></svg>
			<svg class="lushu-player__icon lushu-player__icon--pause" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="0.9"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="0.9"/></svg>
			<svg class="lushu-player__icon lushu-player__icon--loading" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="8" cy="8" r="5.5" stroke-opacity="0.28"/><path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5" stroke-linecap="round"/></svg>
		</button>
	</div>
	<div class="lushu-player__transport">
		<input type="range" class="lushu-player__seek" data-lushu-seek min="0" max="${durationSec}" value="0" step="1" aria-label="播放进度">
		<div class="lushu-player__footer">
			<span class="lushu-player__time">
				<span data-lushu-current>00:00</span>
				<span class="lushu-player__time-sep">/</span>
				<span data-lushu-duration>${escapeHtml(durationText)}</span>
			</span>
			<span class="lushu-player__status" data-lushu-status aria-live="polite"></span>
			<div class="lushu-player__tools">
				<button type="button" class="lushu-player__tool" data-lushu-rate aria-label="切换播放倍速" title="倍速">1×</button>
				<button type="button" class="lushu-player__tool lushu-player__shuffle" data-lushu-shuffle aria-label="随机换一期节目" title="随机换一期">
					<svg class="lushu-player__shuffle-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.5h2.4c1.3 0 2.2.8 3 2l1.2 1.8c.8 1.2 1.7 2 3 2H14"/><path d="M12.2 8.5 14 10.3l-1.8 1.8"/><path d="M2 11.5h2.4c1.3 0 2.2-.8 3-2l1.2-1.8c.8-1.2 1.7-2 3-2H14"/><path d="M12.2 3.9 14 5.7l-1.8 1.8"/></svg>
					<span>换一期</span>
				</button>
			</div>
		</div>
	</div>
	<audio preload="none" data-lushu-audio></audio>
	<script type="application/json" data-lushu-data>${safeJsonForScript(lushuData)}</script>
</div>`;
}

export async function loadAllContent(markdownRenderer, { includeDrafts = false } = {}) {
	const blogDir = path.join(siteConfig.paths.contentDir, "blog");
	const homeFile = path.join(siteConfig.paths.contentDir, "index.md");
	const harnessFile = path.join(siteConfig.paths.dataDir, "harness.json");
	const appsFile = path.join(siteConfig.paths.dataDir, "apps.json");
	const lushuFile = path.join(siteConfig.paths.dataDir, "lushu.json");

	// 1. Load Home content, Apps Showcase & Lushu Player
	let appsData = { groups: [] };
	try {
		appsData = JSON.parse(await readFile(appsFile, "utf8"));
	} catch {
		// Apps data optional.
	}

	let lushuData = null;
	try {
		lushuData = JSON.parse(await readFile(lushuFile, "utf8"));
	} catch {
		// Lushu data optional.
	}

	const homeRaw = await readFile(homeFile, "utf8");
	const homeParsed = parseFrontmatter(homeRaw);
	const homeRendered = await markdownRenderer.render(homeParsed.content, {
		sourceFilePath: homeFile,
		enableHeadingAnchors: false,
		enableLightbox: true,
	});
	const appsHtml = await renderAppsShowcase(appsData, markdownRenderer.imagePipeline);
	const lushuHtml = renderLushuPlayer(lushuData);
	const homeHtml = homeRendered.html
		.replace("<!--APPS-->", appsHtml)
		.replace("<!--LUSHU_PLAYER-->", lushuHtml);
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
			primaryTag: data.tags[0] || "WRITING",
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
