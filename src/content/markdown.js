import MarkdownIt from "markdown-it";
import { createHighlighter } from "shiki";
import { escapeAttr, escapeHtml, normalizePathname } from "../utils/html.js";
import { createUniqueSlugger } from "../utils/slug.js";

const CALLOUT_META = {
	note: {
		label: "Note",
		icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v3.5"/><circle cx="8" cy="4.9" r="0.55" fill="currentColor" stroke="none"/></svg>',
	},
	tip: {
		label: "Tip",
		icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5.75 11.25h4.5M6.5 13.5h3M8 2.25a4 4 0 0 0-2.45 7.16c.5.4.8.95.9 1.59h3.1c.1-.64.4-1.19.9-1.59A4 4 0 0 0 8 2.25Z"/></svg>',
	},
	important: {
		label: "Important",
		icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.25 2.5h9.5A1.25 1.25 0 0 1 14 3.75v6A1.25 1.25 0 0 1 12.75 11H6.5L3.5 13.5V11h-.25A1.25 1.25 0 0 1 2 9.75v-6A1.25 1.25 0 0 1 3.25 2.5Z"/><path d="M8 5v2.75"/><circle cx="8" cy="9.5" r="0.5" fill="currentColor" stroke="none"/></svg>',
	},
	warning: {
		label: "Warning",
		icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7.14 2.9 1.72 12.2a1 1 0 0 0 .86 1.5h10.84a1 1 0 0 0 .86-1.5L8.86 2.9a1 1 0 0 0-1.72 0Z"/><path d="M8 6.25v3"/><circle cx="8" cy="11.25" r="0.5" fill="currentColor" stroke="none"/></svg>',
	},
	caution: {
		label: "Caution",
		icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 2.25h5.2l3.15 3.15v5.2l-3.15 3.15H5.4L2.25 10.6V5.4L5.4 2.25Z"/><path d="M8 5.25v3.25"/><circle cx="8" cy="10.85" r="0.5" fill="currentColor" stroke="none"/></svg>',
	},
};

const CALLOUT_MARKER_RE = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?=[ \t]|$)/i;

function isBookmarkCardUrl(url = "") {
	if (!url || /[\s"'<>]/.test(url)) return false;
	if (url.startsWith("/") && !url.startsWith("//")) {
		return true;
	}
	try {
		const parsed = new URL(url);
		return parsed.protocol === "http:" || parsed.protocol === "https:";
	} catch {
		return false;
	}
}

function lookupPreview(previewMap, url) {
	if (!previewMap) return null;
	const isExternal = /^https?:\/\//i.test(url);
	if (previewMap instanceof Map) {
		return previewMap.get(url) || (!isExternal ? previewMap.get(normalizePathname(url)) : null) || null;
	}
	return previewMap[url] || (!isExternal ? previewMap[normalizePathname(url)] : null) || null;
}

export function renderBookmarkCard(url, preview = null) {
	const isExternal = /^https?:\/\//i.test(url);
	let fallbackDomain = "stonegate.me";
	let fallbackTitle = url;
	let fallbackFavicon = "/favicon.ico";

	if (isExternal) {
		try {
			const parsed = new URL(url);
			fallbackDomain = parsed.hostname.replace(/^www\./, "");
			const pathHint = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/\/+$/, "") : "";
			fallbackTitle = pathHint ? `${fallbackDomain}${pathHint}` : fallbackDomain;
			fallbackFavicon = `${parsed.origin}/favicon.ico`;
		} catch {
			// Keep defaults.
		}
	} else {
		fallbackTitle = normalizePathname(url);
	}

	const title = preview?.title || fallbackTitle;
	const description = preview?.description || "";
	const domain = preview?.domain || preview?.host || fallbackDomain;
	const favicon = preview?.favicon || fallbackFavicon;
	const image = preview?.image || "";

	const classes = image ? "bookmark-card bookmark-card--with-media" : "bookmark-card";
	const externalAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
	const descHtml = description ? `<span class="bookmark-card__desc">${escapeHtml(description)}</span>` : "";
	const faviconHtml = favicon
		? `<img class="bookmark-card__favicon" src="${escapeAttr(favicon)}" alt="" width="16" height="16" loading="lazy" decoding="async" onerror="this.remove()">`
		: "";
	const mediaHtml = image
		? `<span class="bookmark-card__media"><img class="bookmark-card__image" src="${escapeAttr(image)}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.remove()"></span>`
		: "";

	return `<a class="${classes}" href="${escapeAttr(url)}"${externalAttrs} data-bookmark-url="${escapeAttr(url)}"><span class="bookmark-card__body"><span class="bookmark-card__title">${escapeHtml(title)}</span>${descHtml}<span class="bookmark-card__meta">${faviconHtml}<span class="bookmark-card__domain">${escapeHtml(domain)}</span></span></span>${mediaHtml}</a>`;
}

export function hydrateBookmarkCards(html = "", previewMap) {
	if (!html || !html.includes("data-bookmark-url=")) {
		return html;
	}
	return html.replace(
		/<a\b[^>]*class="[^"]*\bbookmark-card\b[^"]*"[^>]*data-bookmark-url="([^"]+)"[^>]*>[\s\S]*?<\/a>/gi,
		(whole, encodedUrl) => {
			const url = encodedUrl
				.replace(/&amp;/g, "&")
				.replace(/&quot;/g, '"')
				.replace(/&#39;/g, "'")
				.replace(/&lt;/g, "<")
				.replace(/&gt;/g, ">");
			const preview = lookupPreview(previewMap, url);
			return preview ? renderBookmarkCard(url, preview) : whole;
		}
	);
}

const SHIKI_THEMES = {
	light: "vitesse-light",
	dark: "vitesse-dark",
};

const LANG_ALIASES = {
	js: "javascript",
	ts: "typescript",
	sh: "bash",
	shell: "bash",
	zsh: "bash",
	py: "python",
	yml: "yaml",
	md: "markdown",
	txt: "text",
	plaintext: "text",
};

const LANG_LABELS = {
	javascript: "JavaScript",
	typescript: "TypeScript",
	jsx: "JSX",
	tsx: "TSX",
	bash: "Shell",
	json: "JSON",
	python: "Python",
	dart: "Dart",
	prisma: "Prisma",
	css: "CSS",
	html: "HTML",
	yaml: "YAML",
	markdown: "Markdown",
	diff: "Diff",
	text: "Text",
};

const PRELOAD_LANGS = [
	"javascript",
	"typescript",
	"jsx",
	"tsx",
	"bash",
	"json",
	"python",
	"dart",
	"prisma",
	"css",
	"html",
	"yaml",
	"markdown",
	"diff",
];

let highlighterPromise = null;

async function getHighlighter() {
	if (!highlighterPromise) {
		highlighterPromise = createHighlighter({
			themes: [SHIKI_THEMES.light, SHIKI_THEMES.dark],
			langs: PRELOAD_LANGS,
		});
	}
	return highlighterPromise;
}

function normalizeLanguage(raw = "") {
	const cleaned = raw.trim().toLowerCase().split(/\s+/)[0] || "text";
	if (cleaned.startsWith("diff-")) {
		const inner = cleaned.slice(5);
		return {
			lang: LANG_ALIASES[inner] || inner || "diff",
			isDiff: true,
			raw: cleaned,
		};
	}
	return {
		lang: LANG_ALIASES[cleaned] || cleaned,
		isDiff: cleaned === "diff",
		raw: cleaned,
	};
}

function renderDiffLines(code) {
	return code
		.replace(/\n$/, "")
		.split("\n")
		.map((line) => {
			if (line.startsWith("+")) {
				return `<span class="line diff add">${escapeHtml(line)}</span>`;
			}
			if (line.startsWith("-")) {
				return `<span class="line diff remove">${escapeHtml(line)}</span>`;
			}
			return `<span class="line">${escapeHtml(line)}</span>`;
		})
		.join("\n");
}

function isPreviewableHref(href = "") {
	if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) {
		return false;
	}
	if (href.startsWith("/downloads/") || /\.(py|json|xml|zip|pdf|png|jpe?g|webp|gif|svg)$/i.test(href)) {
		return false;
	}
	return true;
}

export class MarkdownRenderer {
	constructor(imagePipeline) {
		this.imagePipeline = imagePipeline;
		this.highlighter = null;
	}

	async init() {
		this.highlighter = await getHighlighter();
	}

	async highlightCode(code, rawInfo = "") {
		const { lang, isDiff } = normalizeLanguage(rawInfo);
		const label = LANG_LABELS[lang] || (lang === "text" ? "Text" : lang.toUpperCase());

		let highlightedHtml = "";
		if (isDiff && lang !== "diff") {
			highlightedHtml = `<pre class="shiki crane-code is-diff" tabindex="0"><code>${renderDiffLines(code)}</code></pre>`;
		} else {
			let resolvedLang = lang;
			const loadedLangs = this.highlighter.getLoadedLanguages();
			if (resolvedLang !== "text" && !loadedLangs.includes(resolvedLang)) {
				try {
					await this.highlighter.loadLanguage(resolvedLang);
				} catch {
					resolvedLang = "text";
				}
			}

			if (resolvedLang === "text") {
				highlightedHtml = `<pre class="shiki crane-code" tabindex="0"><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`;
			} else {
				highlightedHtml = this.highlighter.codeToHtml(code.replace(/\n$/, ""), {
					lang: resolvedLang,
					themes: SHIKI_THEMES,
					defaultColor: false,
				});
			}
		}

		return `<figure class="code-block" data-lang="${escapeAttr(lang)}">
	<div class="code-block__header">
		<span class="code-block__lang">${escapeHtml(label)}</span>
		<button type="button" class="code-block__copy" data-copy-code aria-label="Copy code">
			<span class="code-block__copy-label">Copy</span>
		</button>
	</div>
	<div class="code-block__body">${highlightedHtml}</div>
</figure>`;
	}

	async render(markdown, { sourceFilePath = null, enableHeadingAnchors = true, enableLightbox = true, linkPreviews = null } = {}) {
		if (!this.highlighter) {
			await this.init();
		}

		const toc = [];
		const slugger = createUniqueSlugger();
		const codeBlocks = [];
		const bookmarkCards = [];

		const md = new MarkdownIt({
			html: true,
			linkify: true,
			typographer: false,
		});

		// Standalone bookmark link cards: `:::card https://...` (with optional closing `:::`).
		md.block.ruler.before("fence", "crane_bookmark_card", (state, startLine, endLine, silent) => {
			const startPos = state.bMarks[startLine] + state.tShift[startLine];
			const maxPos = state.eMarks[startLine];
			const lineText = state.src.slice(startPos, maxPos).trim();
			const match = lineText.match(/^:::card[ \t]+(\S+)[ \t]*$/i);
			if (!match) return false;

			const url = match[1].trim();
			if (!isBookmarkCardUrl(url)) return false;

			if (silent) return true;

			let nextLine = startLine + 1;
			if (nextLine < endLine) {
				const nextStart = state.bMarks[nextLine] + state.tShift[nextLine];
				const nextEnd = state.eMarks[nextLine];
				if (/^:::[ \t]*$/.test(state.src.slice(nextStart, nextEnd).trim())) {
					nextLine++;
				}
			}

			const token = state.push("bookmark_card", "", 0);
			token.block = true;
			token.map = [startLine, nextLine];
			token.meta = { url };
			state.line = nextLine;
			return true;
		});

		md.renderer.rules.bookmark_card = (tokens, idx) => {
			const url = tokens[idx].meta?.url || "";
			const placeholderId = bookmarkCards.length;
			bookmarkCards.push(url);
			return `\n<!--CRANE_BOOKMARK_CARD_${placeholderId}-->\n`;
		};

		// GitHub-style Callouts: blockquotes starting with [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION].
		md.core.ruler.after("inline", "crane_callouts", (state) => {
			const tokens = state.tokens;
			for (let i = 0; i < tokens.length; i++) {
				if (tokens[i].type !== "blockquote_open") continue;

				let depth = 1;
				let closeIdx = -1;
				for (let j = i + 1; j < tokens.length; j++) {
					if (tokens[j].type === "blockquote_open") depth++;
					else if (tokens[j].type === "blockquote_close") {
						depth--;
						if (depth === 0) {
							closeIdx = j;
							break;
						}
					}
				}
				if (closeIdx === -1) continue;

				if (
					tokens[i + 1]?.type !== "paragraph_open" ||
					tokens[i + 2]?.type !== "inline" ||
					tokens[i + 3]?.type !== "paragraph_close"
				) {
					continue;
				}

				const inlineToken = tokens[i + 2];
				const children = inlineToken.children || [];
				if (!children.length || children[0].type !== "text") continue;

				const markerMatch = children[0].content.match(CALLOUT_MARKER_RE);
				if (!markerMatch) continue;

				const type = markerMatch[1].toLowerCase();
				const afterMarker = children[0].content.slice(markerMatch[0].length);
				const breakIdx = children.findIndex((child) => child.type === "softbreak" || child.type === "hardbreak");
				const hasOtherTokensBeforeBreak = breakIdx === -1 ? children.length > 1 : breakIdx > 1;
				const hasContentAfterFirstLine = (breakIdx !== -1 && breakIdx < children.length - 1) || closeIdx > i + 4;

				let title = CALLOUT_META[type].label;
				let removeFirstParagraph = false;

				if (!afterMarker.trim() && !hasOtherTokensBeforeBreak) {
					if (breakIdx !== -1) {
						children.splice(0, breakIdx + 1);
					} else {
						removeFirstParagraph = true;
					}
				} else if (afterMarker.trim() && !hasOtherTokensBeforeBreak && hasContentAfterFirstLine) {
					title = afterMarker.trim();
					if (breakIdx !== -1) {
						children.splice(0, breakIdx + 1);
					} else {
						removeFirstParagraph = true;
					}
				} else {
					const rest = afterMarker.replace(/^[ \t]+/, "");
					if (rest) {
						children[0].content = rest;
					} else {
						children.shift();
					}
				}

				tokens[i].type = "callout_open";
				tokens[i].tag = "aside";
				tokens[i].meta = { type, title };
				tokens[closeIdx].type = "callout_close";
				tokens[closeIdx].tag = "aside";
				tokens[closeIdx].meta = { type };

				if (removeFirstParagraph) {
					tokens.splice(i + 1, 3);
				}
			}
		});

		md.renderer.rules.callout_open = (tokens, idx) => {
			const { type, title } = tokens[idx].meta;
			const icon = CALLOUT_META[type]?.icon || "";
			return `<aside class="callout callout--${escapeAttr(type)}" role="note">\n<p class="callout__title"><span class="callout__icon" aria-hidden="true">${icon}</span><span class="callout__label">${escapeHtml(title)}</span></p>\n<div class="callout__body">\n`;
		};

		md.renderer.rules.callout_close = () => `</div>\n</aside>\n`;

		// Replace fenced code blocks with placeholders so we can highlight asynchronously with Shiki.
		md.renderer.rules.fence = (tokens, idx) => {
			const token = tokens[idx];
			const placeholderId = codeBlocks.length;
			codeBlocks.push({ code: token.content, info: token.info });
			return `\n<!--CRANE_CODE_BLOCK_${placeholderId}-->\n`;
		};

		// Wrap tables for horizontal overflow on mobile.
		const defaultTableOpen = md.renderer.rules.table_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
		const defaultTableClose = md.renderer.rules.table_close || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
		md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
			`<div class="table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`;
		md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
			`${defaultTableClose(tokens, idx, options, env, self)}</div>`;

		// Headings with clean Unicode-friendly IDs, TOC capture, and accessible anchor buttons.
		md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
			const token = tokens[idx];
			const level = Number.parseInt(token.tag.slice(1), 10);
			const inlineToken = tokens[idx + 1];
			const text = inlineToken ? inlineToken.children?.map((c) => c.content).join("") || inlineToken.content : "";
			const id = slugger(text, `section-${idx}`);
			token.attrSet("id", id);

			if (enableHeadingAnchors && (level === 2 || level === 3)) {
				toc.push({ level, id, text: text.trim() });
			}

			return self.renderToken(tokens, idx, options);
		};

		md.renderer.rules.heading_close = (tokens, idx, options, env, self) => {
			const openToken = tokens[idx - 2];
			const level = Number.parseInt(tokens[idx].tag.slice(1), 10);
			const id = openToken?.attrGet("id");
			if (enableHeadingAnchors && id && level >= 2 && level <= 4) {
				const anchor = `<a class="heading-anchor" href="#${escapeAttr(id)}" aria-label="Link to section ${escapeAttr(id)}">#</a>`;
				return `${anchor}${self.renderToken(tokens, idx, options)}`;
			}
			return self.renderToken(tokens, idx, options);
		};

		// Links: external attributes + link preview metadata hooks.
		const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
		md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
			const token = tokens[idx];
			const href = token.attrGet("href") || "";
			const isExternal = /^https?:\/\//i.test(href);
			if (isExternal) {
				token.attrSet("target", "_blank");
				token.attrSet("rel", "noopener noreferrer");
				token.attrJoin("class", "external-link");
			}
			if (isPreviewableHref(href)) {
				token.attrSet("data-preview-url", href);
			}
			return defaultLinkOpen(tokens, idx, options, env, self);
		};

		let html = md.render(markdown);

		// Resolve all Shiki code blocks.
		for (let i = 0; i < codeBlocks.length; i++) {
			const renderedCode = await this.highlightCode(codeBlocks[i].code, codeBlocks[i].info);
			html = html.replace(`<!--CRANE_CODE_BLOCK_${i}-->`, renderedCode);
		}

		// Optimize images inside rendered HTML (both Markdown images and raw <img> tags).
		html = await this.#transformImages(html, { sourceFilePath, enableLightbox });

		// Resolve standalone bookmark link cards after image transforms so card favicons/thumbnails are not lightboxed.
		for (let i = 0; i < bookmarkCards.length; i++) {
			const url = bookmarkCards[i];
			const preview = lookupPreview(linkPreviews, url);
			html = html.replace(`<!--CRANE_BOOKMARK_CARD_${i}-->`, renderBookmarkCard(url, preview));
		}

		return { html, toc };
	}

	async #transformImages(html, { sourceFilePath, enableLightbox }) {
		const imgRegex = /<img\b([^>]*?)\/?>/gi;
		const matches = [...html.matchAll(imgRegex)];
		if (!matches.length) {
			return html;
		}

		let output = "";
		let lastIndex = 0;

		for (const match of matches) {
			const [fullMatch, rawAttrs] = match;
			const start = match.index;
			output += html.slice(lastIndex, start);
			lastIndex = start + fullMatch.length;

			const attrs = parseHtmlAttrs(rawAttrs);
			const src = attrs.src || "";
			const alt = attrs.alt || "";
			const className = attrs.class || "";

			// Check if this <img> sits inside an <image-compare> block.
			const before = html.slice(0, start);
			const lastCompareOpen = before.lastIndexOf("<image-compare");
			const lastCompareClose = before.lastIndexOf("</image-compare>");
			const insideImageCompare = lastCompareOpen > lastCompareClose;

			const resolvedLocal = this.imagePipeline.resolveLocalPath(src, sourceFilePath);
			let processed = null;
			if (resolvedLocal) {
				processed = await this.imagePipeline.processLocalImage(resolvedLocal);
			}

			const finalSrc = processed ? processed.src : src;
			const isAvatar = className.includes("home-avatar");
			const finalWidth = isAvatar ? (attrs.width || processed?.width || "") : (processed?.width || attrs.width || "");
			const finalHeight = isAvatar ? (attrs.height || processed?.height || "") : (processed?.height || attrs.height || "");
			const shouldLightbox = enableLightbox && !insideImageCompare && !isAvatar && finalSrc;

			const imgAttrs = [
				`src="${escapeAttr(finalSrc)}"`,
				`alt="${escapeAttr(alt)}"`,
				`loading="${escapeAttr(attrs.loading || "lazy")}"`,
				`decoding="${escapeAttr(attrs.decoding || "async")}"`,
			];
			if (finalWidth) imgAttrs.push(`width="${escapeAttr(finalWidth)}"`);
			if (finalHeight) imgAttrs.push(`height="${escapeAttr(finalHeight)}"`);
			if (className) imgAttrs.push(`class="${escapeAttr(className)}"`);
			if (attrs.style) imgAttrs.push(`style="${escapeAttr(attrs.style)}"`);
			if (shouldLightbox) {
				imgAttrs.push(`data-lightbox="true"`);
			}

			const imgTag = `<img ${imgAttrs.join(" ")}>`;
			if (processed?.webpSrc) {
				output += `<picture><source type="image/webp" srcset="${escapeAttr(processed.webpSrc)}">${imgTag}</picture>`;
			} else {
				output += imgTag;
			}
		}

		output += html.slice(lastIndex);

		// Convert standalone <p><picture|img></p> in articles into semantic <figure> with optional caption.
		if (enableLightbox) {
			output = output.replace(
				/<p>((?:<picture>[\s\S]*?<\/picture>|<img\b[^>]*>))<\/p>/gi,
				(whole, mediaHtml) => {
					if (mediaHtml.includes("home-avatar") || mediaHtml.includes("home-project-shot")) {
						return whole;
					}
					const altMatch = mediaHtml.match(/\balt="([^"]*)"/i);
					const captionText = altMatch?.[1]?.trim() || "";
					const caption = captionText ? `<figcaption>${captionText}</figcaption>` : "";
					return `<figure class="article-figure">${mediaHtml}${caption}</figure>`;
				}
			);
		}

		return output;
	}
}

function parseHtmlAttrs(raw = "") {
	const attrs = {};
	const regex = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
	let match;
	while ((match = regex.exec(raw)) !== null) {
		const [, name, dq, sq, bare] = match;
		attrs[name.toLowerCase()] = dq ?? sq ?? bare ?? "";
	}
	return attrs;
}
