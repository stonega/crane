export function generateSearchIndex(content) {
	const items = [
		{
			type: "page",
			title: "Home",
			description: "Stone — UI developer profile and projects",
			url: "/",
			keywords: "stone home profile cusco wallshader pirwa mini browser codex usage indicator antigravity usage indicator kitty mobile clay read tsacdop lvzhi mame telo arsenal",
		},
		{
			type: "page",
			title: "Writing",
			description: "All blog articles and notes",
			url: "/write/",
			keywords: "blog write writing articles posts",
		},
		{
			type: "page",
			title: "Harness",
			description: "AI tools and coding agents I use every day",
			url: "/harness/",
			keywords: "harness ai tools codex antigravity gemini cusco kitty mobile telo",
		},
		{
			type: "page",
			title: "Feed",
			description: "Atom, RSS, and JSON syndication feeds",
			url: "/feed/",
			keywords: "rss atom json feed subscribe curl card",
		},
	];

	for (const post of content.posts) {
		items.push({
			type: "post",
			title: post.title,
			description: post.description,
			url: post.url,
			date: post.dateIso,
			lang: post.lang,
			tags: post.tags,
			keywords: `${post.tags.join(" ")} ${post.plainText.slice(0, 320)}`,
		});
	}

	for (const tag of content.tags) {
		items.push({
			type: "tag",
			title: `#${tag.name}`,
			description: `${tag.posts.length} ${tag.posts.length === 1 ? "post" : "posts"}`,
			url: `/tags/${tag.slug}/`,
			keywords: `tag ${tag.name}`,
		});
	}

	for (const tool of content.harness?.tools || []) {
		items.push({
			type: "harness",
			title: tool.name,
			description: [tool.badge, tool.description].filter(Boolean).join(" · "),
			url: tool.url || "/harness/",
			external: Boolean(tool.url),
			keywords: `ai tool harness ${tool.name} ${tool.badge || ""} ${tool.description || ""}`,
		});
	}

	return JSON.stringify(items);
}
