export function generateSearchIndex(content) {
	const items = [
		{
			type: "page",
			title: "Home",
			description: "Stone — UI developer profile and projects",
			url: "/",
			keywords: "stone home profile kitty mobile clay read tsacdop arsenal",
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
			description: "Prompts and skills synced from stonega/harness",
			url: "/harness/",
			keywords: "harness prompts skills coding workflow",
		},
		{
			type: "page",
			title: "Tips",
			description: "Engineering quick notes and snippets",
			url: "/tips/",
			keywords: "tips notes snippets",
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

	for (const tip of content.tips) {
		items.push({
			type: "tip",
			title: `${tip.title} Tips`,
			description: tip.description,
			url: tip.url,
			keywords: `${tip.title} ${tip.plainText.slice(0, 200)}`,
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

	for (const prompt of content.harness.prompts) {
		items.push({
			type: "harness",
			title: prompt.name,
			description: prompt.path,
			url: prompt.url,
			external: true,
			keywords: `prompt harness ${prompt.name}`,
		});
	}

	for (const skill of content.harness.skills) {
		items.push({
			type: "harness",
			title: skill.name,
			description: skill.path,
			url: skill.url,
			external: true,
			keywords: `skill harness ${skill.name}`,
		});
	}

	return JSON.stringify(items);
}
