import MarkdownIt from "markdown-it";
import { createHighlighter } from "shiki";
import { escapeAttr, escapeHtml } from "../utils/html.js";
import { createUniqueSlugger } from "../utils/slug.js";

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

	async render(markdown, { sourceFilePath = null, enableHeadingAnchors = true, enableLightbox = true } = {}) {
		if (!this.highlighter) {
			await this.init();
		}

		const toc = [];
		const slugger = createUniqueSlugger();
		const codeBlocks = [];

		const md = new MarkdownIt({
			html: true,
			linkify: true,
			typographer: false,
		});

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
