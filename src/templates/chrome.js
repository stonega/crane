import { siteConfig } from "../config.js";
import { escapeAttr, escapeHtml, EXTERNAL_LINK_ICON, normalizePathname } from "../utils/html.js";

export function renderSiteChrome(currentUrl = "/") {
	const current = normalizePathname(currentUrl);

	const navItems = siteConfig.nav
		.map((item) => {
			if (item.external) {
				return `<li>
	<a href="${escapeAttr(item.href)}" class="nav-link" target="_blank" rel="noopener noreferrer" data-preview-url="${escapeAttr(item.href)}">
		${escapeHtml(item.label)}${EXTERNAL_LINK_ICON}
	</a>
</li>`;
			}

			const itemPath = normalizePathname(item.href);
			const isActive =
				itemPath === "/"
					? current === "/"
					: current === itemPath || current.startsWith(itemPath);

			return `<li>
	<a href="${escapeAttr(item.href)}" class="nav-link${isActive ? " is-active" : ""}"${
				Number.isInteger(item.galleryIndex) ? ` data-gallery-index="${item.galleryIndex}"` : ""
			}${isActive ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a>
</li>`;
		})
		.join("\n");

	return `<nav class="site-chrome" aria-label="Primary navigation">
	<ul class="site-nav">
		${navItems}
	</ul>
	<footer class="site-footer">
		<div class="site-footer__actions">
			<button type="button" data-theme-toggle class="chrome-btn" aria-label="Toggle color theme" title="Toggle color theme">
				<span data-theme-icon aria-hidden="true">🌙</span>
			</button>
			<button type="button" data-open-search class="chrome-btn chrome-btn--search" aria-label="Search site (Ctrl+K or Cmd+K)" title="Search (⌘K)">
				<span>SEARCH</span>
				<kbd>⌘K</kbd>
			</button>
		</div>
		<p class="site-footer__credit">Handcrafted by <a href="/">${escapeHtml(siteConfig.author.name)}</a> · <a href="/feed/feed.xml">Atom</a></p>
	</footer>
</nav>`;
}
