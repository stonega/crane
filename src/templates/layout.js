import { siteConfig } from "../config.js";
import { absoluteUrl, escapeAttr, escapeHtml, normalizePathname, safeJsonForScript } from "../utils/html.js";
import { renderSiteChrome } from "./chrome.js";

let defaultStyleHref = "/assets/style.css";
let defaultScriptHref = "/assets/app.js";

export function setDefaultStyleHref(href) {
	defaultStyleHref = href || "/assets/style.css";
}

export function setDefaultScriptHref(href) {
	defaultScriptHref = href || "/assets/app.js";
}

export function renderBaseLayout({
	title,
	description,
	url = "/",
	lang = siteConfig.language,
	bodyClass = "",
	cover = null,
	ogType = "website",
	alternates = [],
	jsonLd = null,
	publishedTime = null,
	modifiedTime = null,
	tags = [],
	content = "",
	showDefaultChrome = true,
	linkPreviews = null,
	devMode = false,
	hasGallery = false,
	styleHref = defaultStyleHref,
	scriptHref = defaultScriptHref,
}) {
	const pageTitle = title ? (title === siteConfig.title ? title : `${title} · ${siteConfig.title}`) : siteConfig.title;
	const pageDescription = description || siteConfig.description;
	const canonicalUrl = absoluteUrl(normalizePathname(url), siteConfig.url);
	const ogImageUrl = absoluteUrl(cover || siteConfig.ogImage, siteConfig.url);

	const alternateLinks = alternates
		.map(
			(alt) =>
				`<link rel="alternate" hreflang="${escapeAttr(alt.lang)}" href="${escapeAttr(absoluteUrl(alt.url, siteConfig.url))}">`
		)
		.join("\n\t");

	const articleMeta =
		ogType === "article"
			? [
					publishedTime ? `<meta property="article:published_time" content="${escapeAttr(publishedTime)}">` : "",
					modifiedTime ? `<meta property="article:modified_time" content="${escapeAttr(modifiedTime)}">` : "",
					...tags.map((tag) => `<meta property="article:tag" content="${escapeAttr(tag)}">`),
				]
					.filter(Boolean)
					.join("\n\t")
			: "";

	const jsonLdTag = jsonLd
		? `<script type="application/ld+json">${safeJsonForScript(jsonLd)}</script>`
		: "";

	const previewDataTag =
		linkPreviews && Object.keys(linkPreviews).length > 0
			? `<script type="application/json" id="crane-link-previews">${safeJsonForScript(linkPreviews)}</script>`
			: "";

	const devReloadTag = devMode ? `<script type="module" src="/assets/live-reload.js"></script>` : "";

	return `<!doctype html>
<html lang="${escapeAttr(lang)}">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<title>${escapeHtml(pageTitle)}</title>
	<meta name="description" content="${escapeAttr(pageDescription)}">
	<link rel="canonical" href="${escapeAttr(canonicalUrl)}">
	${alternateLinks}
	<link rel="alternate" href="/feed/feed.xml" type="application/atom+xml" title="${escapeAttr(siteConfig.title)} (Atom)">
	<link rel="alternate" href="/feed/rss.xml" type="application/rss+xml" title="${escapeAttr(siteConfig.title)} (RSS)">
	<link rel="alternate" href="/feed/feed.json" type="application/feed+json" title="${escapeAttr(siteConfig.title)} (JSON)">
	<link rel="icon" type="image/x-icon" href="/favicon.ico">
	<link rel="preload" href="/fonts/Morganite-Bold.ttf" as="font" type="font/ttf" crossorigin>
	<link rel="preload" href="/fonts/azeret-mono-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
	<meta property="og:site_name" content="${escapeAttr(siteConfig.title)}">
	<meta property="og:type" content="${escapeAttr(ogType)}">
	<meta property="og:title" content="${escapeAttr(title || siteConfig.title)}">
	<meta property="og:description" content="${escapeAttr(pageDescription)}">
	<meta property="og:url" content="${escapeAttr(canonicalUrl)}">
	<meta property="og:image" content="${escapeAttr(ogImageUrl)}">
	<meta name="twitter:card" content="summary_large_image">
	<meta name="twitter:title" content="${escapeAttr(title || siteConfig.title)}">
	<meta name="twitter:description" content="${escapeAttr(pageDescription)}">
	<meta name="twitter:image" content="${escapeAttr(ogImageUrl)}">
	${articleMeta}
	${jsonLdTag}
	<link rel="stylesheet" href="${escapeAttr(styleHref)}">
	<script>
		(() => {
			try {
				const saved = localStorage.getItem('mode');
				const mode = saved === 'light' || saved === 'dark' || saved === 'snow' ? saved : 'snow';
				const isDark = mode === 'dark' || mode === 'snow';
				const root = document.documentElement;
				root.classList.toggle('dark', isDark);
				root.classList.toggle('light', !isDark);
				root.classList.toggle('snow', mode === 'snow');
				root.dataset.themeMode = mode;
			} catch {
				const root = document.documentElement;
				root.classList.add('dark', 'snow');
				root.classList.remove('light');
				root.dataset.themeMode = 'snow';
			}
		})();
	</script>
</head>
<body${bodyClass ? ` class="${escapeAttr(bodyClass)}"` : ""}${hasGallery ? ' data-has-gallery="true"' : ""}>
	<a href="#main-content" class="visually-hidden skip-link">Skip to main content</a>
	<main id="main-content">
		${content}
	</main>
	${showDefaultChrome ? `<div class="default-chrome">${renderSiteChrome(url)}</div>` : ""}

	<dialog id="crane-search-dialog" class="search-dialog" aria-label="Search site">
		<div class="search-dialog__panel">
			<div class="search-dialog__header">
				<span class="search-dialog__icon" aria-hidden="true">⌘</span>
				<input
					type="search"
					class="search-dialog__input"
					id="crane-search-input"
					placeholder="Search posts, tags, harness..."
					autocomplete="off"
					spellcheck="false"
				>
				<button type="button" class="search-dialog__close" data-close-search aria-label="Close search">ESC</button>
			</div>
			<div class="search-dialog__results" id="crane-search-results" role="listbox" aria-label="Search results"></div>
			<div class="search-dialog__footer">
				<span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
				<span><kbd>↵</kbd> open</span>
				<span><kbd>esc</kbd> close</span>
			</div>
		</div>
	</dialog>

	<dialog id="crane-lightbox" class="lightbox-dialog" aria-label="Image preview">
		<button type="button" class="lightbox-dialog__close" data-close-lightbox aria-label="Close image preview">×</button>
		<figure class="lightbox-dialog__figure">
			<img class="lightbox-dialog__image" alt="">
			<figcaption class="lightbox-dialog__caption"></figcaption>
		</figure>
	</dialog>

	<dialog id="crane-app-dialog" class="app-dialog" aria-label="App details">
		<div class="app-dialog__panel">
			<button type="button" class="app-dialog__close" data-close-app-dialog aria-label="Close app details">×</button>
			<div class="app-dialog__content" id="crane-app-dialog-content"></div>
		</div>
	</dialog>

	<div id="crane-link-preview" class="link-preview" role="tooltip" hidden></div>

	${previewDataTag}
	<script type="module" src="${escapeAttr(scriptHref)}"></script>
	${devReloadTag}
</body>
</html>`;
}
