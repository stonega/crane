import { siteConfig } from "../config.js";
import { formatRfc822 } from "../utils/date.js";
import { absoluteUrl, escapeXml } from "../utils/html.js";

function absolutizeHtmlUrls(html = "", baseUrl = siteConfig.url) {
	return html
		.replace(/\b(src|href)="(\/[^"]*)"/g, (_, attr, relPath) => `${attr}="${absoluteUrl(relPath, baseUrl)}"`)
		.replace(/\bsrcset="(\/[^"]*)"/g, (_, relPath) => `srcset="${absoluteUrl(relPath, baseUrl)}"`);
}

export function generateAtomFeed(primaryPosts, { limit = 20 } = {}) {
	const items = primaryPosts.slice(0, limit);
	const latestTimestamp = items.reduce((max, post) => {
		const ts = (post.updated || post.date)?.getTime?.() || 0;
		return ts > max ? ts : max;
	}, 0);
	const updated = latestTimestamp ? new Date(latestTimestamp).toISOString() : new Date().toISOString();
	const feedUrl = absoluteUrl("/feed/feed.xml", siteConfig.url);
	const homeUrl = absoluteUrl("/", siteConfig.url);

	const entries = items
		.map((post) => {
			const postUrl = absoluteUrl(post.url, siteConfig.url);
			const contentHtml = absolutizeHtmlUrls(post.html, siteConfig.url);
			const categories = post.tags
				.map((tag) => `<category term="${escapeXml(tag)}"/>`)
				.join("");
			const entryUpdated = (post.updated || post.date).toISOString();

			return `	<entry>
		<title>${escapeXml(post.title)}</title>
		<link href="${escapeXml(postUrl)}"/>
		<published>${post.date.toISOString()}</published>
		<updated>${entryUpdated}</updated>
		<id>${escapeXml(postUrl)}</id>
		<summary>${escapeXml(post.description)}</summary>
		${categories}
		<content type="html">${escapeXml(contentHtml)}</content>
	</entry>`;
		})
		.join("\n");

	return `<?xml version="1.0" encoding="utf-8"?>
<?xml-stylesheet href="pretty-atom-feed.xsl" type="text/xsl"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${escapeXml(siteConfig.language)}">
	<title>${escapeXml(siteConfig.title)}</title>
	<subtitle>${escapeXml(siteConfig.subtitle)}</subtitle>
	<link href="${escapeXml(feedUrl)}" rel="self"/>
	<link href="${escapeXml(homeUrl)}"/>
	<updated>${updated}</updated>
	<id>${escapeXml(homeUrl)}</id>
	<author>
		<name>${escapeXml(siteConfig.author.name)}</name>
		<email>${escapeXml(siteConfig.author.email)}</email>
	</author>
${entries}
</feed>
`;
}

export function generateRssFeed(primaryPosts, { limit = 20 } = {}) {
	const items = primaryPosts.slice(0, limit);
	const lastBuildDate = formatRfc822(items[0]?.date || new Date());
	const feedUrl = absoluteUrl("/feed/rss.xml", siteConfig.url);
	const homeUrl = absoluteUrl("/", siteConfig.url);

	const entries = items
		.map((post) => {
			const postUrl = absoluteUrl(post.url, siteConfig.url);
			const contentHtml = absolutizeHtmlUrls(post.html, siteConfig.url);
			const categories = post.tags
				.map((tag) => `<category>${escapeXml(tag)}</category>`)
				.join("");

			return `		<item>
			<title>${escapeXml(post.title)}</title>
			<link>${escapeXml(postUrl)}</link>
			<guid isPermaLink="true">${escapeXml(postUrl)}</guid>
			<pubDate>${escapeXml(formatRfc822(post.date))}</pubDate>
			<description>${escapeXml(post.description)}</description>
			${categories}
			<content:encoded><![CDATA[${contentHtml.replace(/]]>/g, "]]]]><![CDATA[>")}]]></content:encoded>
		</item>`;
		})
		.join("\n");

	return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
	<channel>
		<title>${escapeXml(siteConfig.title)}</title>
		<link>${escapeXml(homeUrl)}</link>
		<description>${escapeXml(siteConfig.description)}</description>
		<language>${escapeXml(siteConfig.language)}</language>
		<lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>
		<atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml"/>
${entries}
	</channel>
</rss>
`;
}

export function generateJsonFeed(primaryPosts, { limit = 20 } = {}) {
	const items = primaryPosts.slice(0, limit).map((post) => {
		const postUrl = absoluteUrl(post.url, siteConfig.url);
		return {
			id: postUrl,
			url: postUrl,
			title: post.title,
			summary: post.description,
			content_html: absolutizeHtmlUrls(post.html, siteConfig.url),
			date_published: post.date.toISOString(),
			...(post.updated ? { date_modified: post.updated.toISOString() } : {}),
			tags: post.tags,
			language: post.lang,
			...(post.cover ? { image: absoluteUrl(post.cover, siteConfig.url) } : {}),
		};
	});

	return `${JSON.stringify(
		{
			version: "https://jsonfeed.org/version/1.1",
			title: siteConfig.title,
			home_page_url: absoluteUrl("/", siteConfig.url),
			feed_url: absoluteUrl("/feed/feed.json", siteConfig.url),
			description: siteConfig.description,
			authors: [{ name: siteConfig.author.name, url: siteConfig.author.url }],
			items,
		},
		null,
		2
	)}\n`;
}
