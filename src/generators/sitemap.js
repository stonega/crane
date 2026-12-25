import { siteConfig } from "../config.js";
import { formatIsoDate } from "../utils/date.js";
import { absoluteUrl, escapeXml } from "../utils/html.js";

export function generateSitemap(content) {
	const today = formatIsoDate(new Date());
	const urls = [
		{ loc: "/", lastmod: today },
		{ loc: "/write/", lastmod: content.primaryPosts[0]?.dateIso || today },
		{ loc: "/harness/", lastmod: content.harness.syncedAt ? formatIsoDate(content.harness.syncedAt) : today },
		{ loc: "/tips/", lastmod: today },
		{ loc: "/tags/", lastmod: today },
		{ loc: "/feed/", lastmod: today },
	];

	for (const post of content.posts) {
		urls.push({
			loc: post.url,
			lastmod: post.updatedIso || post.dateIso,
			alternates:
				post.translations.length > 1
					? post.translations.map((t) => ({ lang: t.lang, url: t.url }))
					: [],
		});
	}

	for (const tip of content.tips) {
		urls.push({
			loc: tip.url,
			lastmod: tip.date ? formatIsoDate(tip.date) : today,
		});
	}

	for (const tag of content.tags) {
		urls.push({
			loc: `/tags/${tag.slug}/`,
			lastmod: tag.posts[0]?.dateIso || today,
		});
	}

	const entries = urls
		.map((entry) => {
			const abs = absoluteUrl(entry.loc, siteConfig.url);
			const altXml = (entry.alternates || [])
				.map(
					(alt) =>
						`\n\t\t<xhtml:link rel="alternate" hreflang="${escapeXml(alt.lang)}" href="${escapeXml(absoluteUrl(alt.url, siteConfig.url))}"/>`
				)
				.join("");

			return `	<url>
		<loc>${escapeXml(abs)}</loc>
		<lastmod>${escapeXml(entry.lastmod)}</lastmod>${altXml}
	</url>`;
		})
		.join("\n");

	return `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries}
</urlset>
`;
}

export function generateRobotsTxt() {
	return `User-agent: *
Allow: /

Sitemap: ${absoluteUrl("/sitemap.xml", siteConfig.url)}
`;
}
