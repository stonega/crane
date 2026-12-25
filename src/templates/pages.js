import { siteConfig } from "../config.js";
import { formatIsoDate, formatReadableDate, formatShortDate, formatYearMonth } from "../utils/date.js";
import { absoluteUrl, escapeAttr, escapeHtml } from "../utils/html.js";
import { slugifyAscii } from "../utils/slug.js";
import { renderHomeShell } from "./home-shell.js";
import { renderBaseLayout } from "./layout.js";

export function renderHomePage({ home, gallery, linkPreviews, devMode }) {
	const inner = `<div class="home-prose">${home.html}</div>`;
	const content = renderHomeShell({
		content: inner,
		currentUrl: "/",
		gallery,
		galleryIndex: 0,
	});

	return renderBaseLayout({
		title: siteConfig.title,
		description: home.description || siteConfig.description,
		url: "/",
		lang: siteConfig.language,
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
		jsonLd: {
			"@context": "https://schema.org",
			"@type": "Person",
			name: siteConfig.author.name,
			url: siteConfig.url,
			description: siteConfig.description,
			sameAs: [siteConfig.author.github, siteConfig.author.x],
		},
	});
}

function renderPostListGrouped(posts, { showFilters = false, allTags = [] } = {}) {
	const byYear = new Map();
	for (const post of posts) {
		const list = byYear.get(post.year) || [];
		list.push(post);
		byYear.set(post.year, list);
	}
	const years = [...byYear.keys()].sort((a, b) => b - a);

	const filterBar =
		showFilters && allTags.length > 0
			? `<div class="write-filters" data-write-filters>
		<button type="button" class="filter-pill is-active" data-filter-tag="all">All (${posts.length})</button>
		${allTags
			.slice(0, 10)
			.map(
				(t) =>
					`<button type="button" class="filter-pill" data-filter-tag="${escapeAttr(t.slug)}">${escapeHtml(t.name)} <span>${t.posts.length}</span></button>`
			)
			.join("")}
		<a href="/tags/" class="filter-pill filter-pill--more">All tags →</a>
	</div>`
			: "";

	const groupsHtml = years
		.map((year) => {
			const items = byYear
				.get(year)
				.map((post) => {
					const tagSlugs = post.tags.map((t) => slugifyAscii(t) || t.toLowerCase()).join(",");

					return `<li class="postlist-item" data-post-tags="${escapeAttr(tagSlugs)}">
	<time class="postlist-date" datetime="${escapeAttr(post.dateIso)}">${escapeHtml(formatShortDate(post.date))}</time>
	<div class="postlist-main">
		<a href="${escapeAttr(post.url)}" class="postlist-link" data-preview-url="${escapeAttr(post.url)}">${escapeHtml(post.title)}</a>
		<div class="postlist-meta">
			<span>${escapeHtml(post.readingTime.shortLabel)}</span>
			${post.tags
				.slice(0, 3)
				.map((tag) => `<span class="postlist-tag">#${escapeHtml(tag)}</span>`)
				.join("")}
		</div>
	</div>
</li>`;
				})
				.join("\n");

			return `<section class="year-group" data-year-group="${year}">
	<h2 class="year-group__heading">${year}</h2>
	<ol class="postlist">
		${items}
	</ol>
</section>`;
		})
		.join("\n");

	return `${filterBar}
<div class="postlist-groups" data-postlist-groups>
	${groupsHtml}
</div>
<p class="empty-filter-msg" data-empty-filter hidden>No matching posts for this tag.</p>`;
}

export function renderWritePage({ primaryPosts, tags, gallery, linkPreviews, devMode, url = "/write/" }) {
	const inner = `<a href="/" class="text-stone">CRANE</a>
<header class="page-intro">
	<p class="page-intro__lead">${primaryPosts.length} articles on UI, developer tooling, and life. Most posts include both 中文 and English versions.</p>
</header>
${renderPostListGrouped(primaryPosts, { showFilters: true, allTags: tags })}`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: url,
		gallery,
		galleryIndex: 2,
	});

	return renderBaseLayout({
		title: "Writing",
		description: "Articles and notes by Stone.",
		url,
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
	});
}

export function renderPostPage({ post, ogImage = null, linkPreviews, devMode }) {
	const isEn = post.lang === "en";
	const dateText = formatReadableDate(post.date, post.lang);
	const updatedIso = post.updatedIso || (post.updated ? formatIsoDate(post.updated) : null);
	const hasUpdated = Boolean(post.updated && updatedIso && updatedIso > post.dateIso);
	const updatedText = hasUpdated ? formatReadableDate(post.updated, post.lang) : "";
	const updatedMetaHtml = hasUpdated
		? `\n\t\t\t\t\t<li class="meta-sep" aria-hidden="true">·</li>\n\t\t\t\t\t<li class="post-updated">${isEn ? "Updated" : "编辑于"} <time datetime="${escapeAttr(updatedIso)}">${escapeHtml(updatedText)}</time></li>`
		: "";
	const wordLabel = isEn
		? `${post.readingTime.wordCount.toLocaleString("en-US")} words`
		: `${post.readingTime.wordCount.toLocaleString("en-US")} 字`;

	const tagsHtml = post.tags
		.map((tag) => {
			const tagUrl = `/tags/${slugifyAscii(tag) || tag.toLowerCase()}/`;
			return `<li><a href="${escapeAttr(tagUrl)}" class="post-tag">#${escapeHtml(tag)}</a></li>`;
		})
		.join("");

	const languageSwitcher =
		post.translations.length > 1
			? `<nav class="post-languages" aria-label="${isEn ? "Post language" : "文章语言"}">
		${post.translations
			.map((t) => {
				const isCurrent = t.url === post.url;
				const label = t.lang === "en" ? "English" : "中文";
				return `<a class="post-language" href="${escapeAttr(t.url)}" lang="${escapeAttr(t.lang)}" hreflang="${escapeAttr(t.lang)}"${isCurrent ? ' aria-current="page"' : ""}>${label}</a>`;
			})
			.join("")}
	</nav>`
			: "";

	const tocItemsHtml = post.toc
		.map(
			(item) =>
				`<li class="toc-item toc-item--h${item.level}"><a href="#${escapeAttr(item.id)}" data-toc-link="${escapeAttr(item.id)}">${escapeHtml(item.text)}</a></li>`
		)
		.join("\n");

	const hasToc = post.toc.length >= 2;
	const mobileToc = hasToc
		? `<details class="toc-mobile">
		<summary>${isEn ? "On this page" : "目录"} (${post.toc.length})</summary>
		<ol class="toc-list">${tocItemsHtml}</ol>
	</details>`
		: "";

	const desktopToc = hasToc
		? `<aside class="post-toc" aria-label="${isEn ? "Table of contents" : "文章目录"}">
		<div class="post-toc__sticky">
			<p class="post-toc__title">${isEn ? "On this page" : "目录"}</p>
			<ol class="toc-list">${tocItemsHtml}</ol>
		</div>
	</aside>`
		: "";

	const backlinksHtml =
		post.backlinks?.length > 0
			? `<section class="backlinks" aria-label="${isEn ? "Referenced by" : "提及此文"}">
		<h2 class="backlinks__title">${isEn ? "Referenced by" : "提及此文"}</h2>
		<ul class="backlinks__list">
			${post.backlinks
				.map(
					(ref) => `<li>
				<a href="${escapeAttr(ref.url)}" data-preview-url="${escapeAttr(ref.url)}">${escapeHtml(ref.title)}</a>
				<time datetime="${escapeAttr(ref.dateIso)}">${escapeHtml(formatYearMonth(ref.date))}</time>
			</li>`
				)
				.join("")}
		</ul>
	</section>`
			: "";

	const relatedHtml =
		post.relatedPosts.length > 0
			? `<section class="related-posts" aria-label="${isEn ? "Related posts" : "相关阅读"}">
		<h2 class="related-posts__title">${isEn ? "Related Reading" : "相关阅读"}</h2>
		<ul class="related-posts__list">
			${post.relatedPosts
				.map(
					(rel) => `<li>
				<a href="${escapeAttr(rel.url)}" data-preview-url="${escapeAttr(rel.url)}">${escapeHtml(rel.title)}</a>
				<time datetime="${escapeAttr(rel.dateIso)}">${escapeHtml(formatYearMonth(rel.date))}</time>
			</li>`
				)
				.join("")}
		</ul>
	</section>`
			: "";

	const nextPrevHtml =
		post.prevPost || post.nextPost
			? `<nav class="links-nextprev" aria-label="${isEn ? "Post navigation" : "上下篇导航"}">
		<div class="links-nextprev__slot links-nextprev__prev">
			${
				post.prevPost
					? `<a href="${escapeAttr(post.prevPost.url)}" data-preview-url="${escapeAttr(post.prevPost.url)}">
						<span class="links-nextprev__dir">← ${isEn ? "Previous" : "上一篇"}</span>
						<span class="links-nextprev__title">${escapeHtml(post.prevPost.title)}</span>
					</a>`
					: ""
			}
		</div>
		<div class="links-nextprev__slot links-nextprev__next">
			${
				post.nextPost
					? `<a href="${escapeAttr(post.nextPost.url)}" data-preview-url="${escapeAttr(post.nextPost.url)}">
						<span class="links-nextprev__dir">${isEn ? "Next" : "下一篇"} →</span>
						<span class="links-nextprev__title">${escapeHtml(post.nextPost.title)}</span>
					</a>`
					: ""
			}
		</div>
	</nav>`
			: "";

	const giscusSection = `<section class="post-comments" data-giscus
		data-repo="${escapeAttr(siteConfig.giscus.repo)}"
		data-repo-id="${escapeAttr(siteConfig.giscus.repoId)}"
		data-category="${escapeAttr(siteConfig.giscus.category)}"
		data-category-id="${escapeAttr(siteConfig.giscus.categoryId)}"
		data-mapping="${escapeAttr(siteConfig.giscus.mapping)}"
		data-lang="${escapeAttr(isEn ? "en" : "zh-CN")}"
		aria-label="${isEn ? "Comments" : "评论"}">
	</section>`;

	const content = `<div class="reading-progress" aria-hidden="true"><div class="reading-progress__bar" data-reading-progress></div></div>
<div class="post-layout${hasToc ? " has-toc" : ""}">
	<article class="post-article">
		<div class="post-topbar">
			<a href="/write/" class="text-stone">${escapeHtml(post.primaryTag)}</a>
		</div>
		<header class="post-header">
			<h1 class="post-title">${escapeHtml(post.title)}</h1>
			<div class="post-details">
				<ul class="post-metadata">
					<li><time datetime="${escapeAttr(post.dateIso)}">${escapeHtml(dateText)}</time></li>${updatedMetaHtml}
					<li class="meta-sep" aria-hidden="true">·</li>
					<li>${escapeHtml(post.readingTime.label)}</li>
					<li class="meta-sep" aria-hidden="true">·</li>
					<li>${escapeHtml(wordLabel)}</li>
				</ul>
				${languageSwitcher}
			</div>
			${tagsHtml ? `<ul class="post-tag-row">${tagsHtml}</ul>` : ""}
		</header>
		${mobileToc}
		<div class="prose" data-article-body>
			${post.html}
		</div>
		${backlinksHtml}
		${relatedHtml}
		${nextPrevHtml}
		${giscusSection}
	</article>
	${desktopToc}
</div>
<button type="button" class="back-to-top" data-back-to-top aria-label="Back to top" hidden>↑</button>`;

	const alternates = post.translations.map((t) => ({ lang: t.lang, url: t.url }));
	const primaryAlt = post.translations.find((t) => !t.isTranslation) || post.translations[0];
	if (primaryAlt && alternates.length > 1) {
		alternates.push({ lang: "x-default", url: primaryAlt.url });
	}

	const resolvedCover = post.cover || ogImage || null;

	return renderBaseLayout({
		title: post.title,
		description: post.description,
		url: post.url,
		lang: post.lang,
		bodyClass: "post-body",
		cover: resolvedCover,
		ogType: "article",
		publishedTime: post.date.toISOString(),
		modifiedTime: hasUpdated ? post.updated.toISOString() : null,
		tags: post.tags,
		alternates,
		content,
		showDefaultChrome: true,
		linkPreviews,
		devMode,
		jsonLd: {
			"@context": "https://schema.org",
			"@type": "BlogPosting",
			headline: post.title,
			description: post.description,
			datePublished: post.date.toISOString(),
			...(hasUpdated ? { dateModified: post.updated.toISOString() } : {}),
			inLanguage: post.lang,
			url: absoluteUrl(post.url, siteConfig.url),
			image: absoluteUrl(resolvedCover || siteConfig.ogImage, siteConfig.url),
			author: {
				"@type": "Person",
				name: siteConfig.author.name,
				url: siteConfig.author.url,
			},
		},
	});
}

export function renderHarnessPage({ harness, gallery, linkPreviews, devMode }) {
	const syncedLabel = harness.syncedAt ? formatReadableDate(harness.syncedAt, "en") : "Unknown";
	const repoLink = harness.repo?.url
		? `Synced from <a href="${escapeAttr(harness.repo.url)}" target="_blank" rel="noopener noreferrer" data-preview-url="${escapeAttr(harness.repo.url)}">${escapeHtml(harness.repo.name)}</a>.`
		: "";

	const promptsHtml = harness.prompts
		.map(
			(prompt) => `<li class="harness-card">
	<a href="${escapeAttr(prompt.url)}" target="_blank" rel="noopener noreferrer" class="harness-card__title" data-preview-url="${escapeAttr(prompt.url)}">${escapeHtml(prompt.name)} <span aria-hidden="true">↗</span></a>
	<p class="harness-card__path">${escapeHtml(prompt.path)}</p>
</li>`
		)
		.join("\n");

	const skillsHtml = harness.skills
		.map(
			(skill) => `<li class="harness-card">
	<a href="${escapeAttr(skill.url)}" target="_blank" rel="noopener noreferrer" class="harness-card__title" data-preview-url="${escapeAttr(skill.url)}">${escapeHtml(skill.name)} <span aria-hidden="true">↗</span></a>
	<p class="harness-card__path">${escapeHtml(skill.path)}</p>
</li>`
		)
		.join("\n");

	const inner = `<a href="/harness/" class="text-stone">HARNESS</a>
<section class="page-intro">
	<h1 class="section-heading">Harness</h1>
	<p>A collection of prompts and skills I use to support my coding workflow. ${repoLink}</p>
	<p class="muted-meta">Last synced: <time datetime="${escapeAttr(harness.syncedAt || "")}">${escapeHtml(syncedLabel)}</time></p>
</section>

<section class="harness-section">
	<div class="harness-section__header">
		<h2>Prompts</h2>
		<span class="count-badge">${harness.prompts.length}</span>
	</div>
	<ul class="harness-list">${promptsHtml}</ul>
</section>

<section class="harness-section">
	<div class="harness-section__header">
		<h2>Skills</h2>
		<span class="count-badge">${harness.skills.length}</span>
	</div>
	<ul class="harness-list">${skillsHtml}</ul>
</section>`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: "/harness/",
		gallery,
		galleryIndex: 1,
	});

	return renderBaseLayout({
		title: "Harness",
		description: "Prompts and skills synced from stonega/harness.",
		url: "/harness/",
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
	});
}

export function renderFeedPage({ gallery, linkPreviews, devMode }) {
	const atomUrl = `${siteConfig.url}/feed/feed.xml`;
	const rssUrl = `${siteConfig.url}/feed/rss.xml`;
	const jsonUrl = `${siteConfig.url}/feed/feed.json`;

	const inner = `<a href="/feed/" class="text-stone">FEED</a>
<section class="page-intro">
	<h1 class="section-heading">Subscribe</h1>
	<p>Follow new articles from Crane in your favorite feed reader.</p>
</section>

<ul class="feed-list">
	<li class="harness-card feed-card">
		<div>
			<a href="/feed/feed.xml" class="harness-card__title">Atom Feed</a>
			<p class="harness-card__path">${escapeHtml(atomUrl)}</p>
		</div>
		<button type="button" class="copy-pill" data-copy-text="${escapeAttr(atomUrl)}">Copy</button>
	</li>
	<li class="harness-card feed-card">
		<div>
			<a href="/feed/rss.xml" class="harness-card__title">RSS 2.0 Feed</a>
			<p class="harness-card__path">${escapeHtml(rssUrl)}</p>
		</div>
		<button type="button" class="copy-pill" data-copy-text="${escapeAttr(rssUrl)}">Copy</button>
	</li>
	<li class="harness-card feed-card">
		<div>
			<a href="/feed/feed.json" class="harness-card__title">JSON Feed 1.1</a>
			<p class="harness-card__path">${escapeHtml(jsonUrl)}</p>
		</div>
		<button type="button" class="copy-pill" data-copy-text="${escapeAttr(jsonUrl)}">Copy</button>
	</li>
</ul>

<section class="harness-section">
	<h2>Terminal Card</h2>
	<p class="muted-meta">Try running this in your terminal:</p>
	<div class="terminal-snippet">
		<code>curl -sL ${escapeHtml(siteConfig.url)}/sh</code>
		<button type="button" class="copy-pill" data-copy-text="curl -sL ${escapeAttr(siteConfig.url)}/sh">Copy</button>
	</div>
</section>`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: "/feed/",
		gallery,
		galleryIndex: 3,
	});

	return renderBaseLayout({
		title: "Feed",
		description: "Subscribe to Crane via Atom, RSS, or JSON Feed.",
		url: "/feed/",
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
	});
}

export function renderTagsPage({ tags, gallery, linkPreviews, devMode }) {
	const items = tags
		.map(
			(tag) => `<li>
	<a href="/tags/${escapeAttr(tag.slug)}/" class="tag-cloud-item">
		<span class="tag-cloud-item__name">#${escapeHtml(tag.name)}</span>
		<span class="tag-cloud-item__count">${tag.posts.length}</span>
	</a>
</li>`
		)
		.join("\n");

	const inner = `<a href="/write/" class="text-stone">TAGS</a>
<section class="page-intro">
	<h1 class="section-heading">All Tags</h1>
	<p>${tags.length} topics across all articles.</p>
</section>
<ul class="tag-cloud">${items}</ul>`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: "/tags/",
		gallery,
		galleryIndex: 2,
	});

	return renderBaseLayout({
		title: "Tags",
		description: "Browse all blog topics on Crane.",
		url: "/tags/",
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
	});
}

export function renderTagPage({ tag, gallery, linkPreviews, devMode }) {
	const inner = `<a href="/tags/" class="text-stone">${escapeHtml(tag.name)}</a>
<section class="page-intro">
	<h1 class="section-heading">Tagged “${escapeHtml(tag.name)}”</h1>
	<p>${tag.posts.length} ${tag.posts.length === 1 ? "post" : "posts"} · <a href="/tags/">See all tags</a></p>
</section>
${renderPostListGrouped(tag.posts)}`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: `/tags/${tag.slug}/`,
		gallery,
		galleryIndex: 2,
	});

	return renderBaseLayout({
		title: `Tagged '${tag.name}'`,
		description: `Posts tagged ${tag.name} on Crane.`,
		url: `/tags/${tag.slug}/`,
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
	});
}

export function renderTipsPage({ tips, gallery, linkPreviews, devMode }) {
	const items = tips
		.map(
			(tip) => `<li class="tip-card">
	<a href="${escapeAttr(tip.url)}" class="tip-card__link" data-preview-url="${escapeAttr(tip.url)}">
		${tip.icon ? `<img class="tip-card__icon" src="${escapeAttr(tip.icon)}" alt="" width="20" height="20" loading="lazy">` : ""}
		<div>
			<span class="tip-card__title">${escapeHtml(tip.title)}</span>
			<span class="tip-card__desc">${escapeHtml(tip.description)}</span>
		</div>
	</a>
</li>`
		)
		.join("\n");

	const inner = `<a href="/" class="text-stone">TIPS</a>
<section class="page-intro">
	<p class="page-intro__lead">Short engineering notes and handy commands I keep coming back to.</p>
</section>
<ul class="tips-grid">${items}</ul>`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: "/tips/",
		gallery,
		galleryIndex: 2,
	});

	return renderBaseLayout({
		title: "Tips",
		description: "Quick engineering tips across CSS, Flutter, Git, Linux, Shell, TypeScript, and Vue.",
		url: "/tips/",
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		linkPreviews,
		devMode,
	});
}

export function renderTipPage({ tip, linkPreviews, devMode }) {
	const content = `<div class="post-layout">
	<article class="post-article tips">
		<div class="post-topbar">
			<a href="/tips/" class="text-stone">${escapeHtml(tip.title)}</a>
		</div>
		<header class="tip-header">
			${tip.icon ? `<img class="tip-header__icon" src="${escapeAttr(tip.icon)}" alt="" width="28" height="28">` : ""}
			<div>
				<h1 class="post-title">${escapeHtml(tip.title)} Tips</h1>
				<p class="muted-meta">${escapeHtml(tip.description)}</p>
			</div>
		</header>
		<div class="prose tips__content">
			${tip.html || "<p class='muted-meta'>Notes coming soon.</p>"}
		</div>
	</article>
</div>`;

	return renderBaseLayout({
		title: `${tip.title} Tips`,
		description: tip.description,
		url: tip.url,
		bodyClass: "post-body",
		content,
		showDefaultChrome: true,
		linkPreviews,
		devMode,
	});
}

export function renderNotFoundPage({ gallery, devMode }) {
	const inner = `<a href="/" class="text-stone">404</a>
<section class="page-intro">
	<h1 class="section-heading">Page not found</h1>
	<p>The page you are looking for doesn’t exist or may have moved.</p>
	<p class="not-found-actions">
		<a href="/">Go home</a> · <a href="/write/">Browse articles</a> · <button type="button" class="inline-action-btn" data-open-search>Search site</button>
	</p>
</section>`;

	const content = renderHomeShell({
		content: inner,
		currentUrl: "/404.html",
		gallery,
		galleryIndex: 0,
	});

	return renderBaseLayout({
		title: "404 · Not Found",
		description: "Content not found.",
		url: "/404.html",
		bodyClass: "home-body",
		content,
		showDefaultChrome: false,
		hasGallery: Boolean(gallery?.photos?.length),
		devMode,
	});
}
