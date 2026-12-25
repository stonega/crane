#!/usr/bin/env node
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { siteConfig } from "../src/config.js";
import { slugifyAscii } from "../src/utils/slug.js";

function formatLocalIsoDate(now = new Date()) {
	const year = now.getFullYear();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function slugToTitle(slug = "") {
	return slug
		.split("-")
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

export function formatYamlScalar(value = "") {
	const text = String(value);
	if (!text) return '""';
	if (/[:#"'[\]{}>|*&!%@`]|^\s|\s$|^(true|false|null|yes|no)$/i.test(text)) {
		return JSON.stringify(text);
	}
	return text;
}

export function buildPostFrontmatter({
	title,
	date,
	tags = [],
	description = "",
	permalink,
	lang = null,
	isTranslation = false,
	draft = false,
}) {
	const formattedTags = tags.length ? `[${tags.map((t) => formatYamlScalar(t)).join(", ")}]` : "[]";
	const lines = [
		"---",
		`title: ${formatYamlScalar(title)}`,
		`date: "${date}"`,
		`tags: ${formattedTags}`,
		`description: ${formatYamlScalar(description)}`,
		`permalink: ${permalink}`,
	];

	if (lang) {
		lines.push(`lang: ${lang}`);
	}
	if (isTranslation) {
		lines.push("isTranslation: true");
	}
	if (draft) {
		lines.push("draft: true");
	}
	lines.push("---", "");
	return `${lines.join("\n")}\n`;
}

export function parseNewPostArgs(argv = []) {
	const options = {
		slug: "",
		title: "",
		enTitle: "",
		tags: [],
		date: "",
		draft: false,
		force: false,
		help: false,
		blogDir: process.env.CRANE_BLOG_DIR || path.join(siteConfig.paths.contentDir, "blog"),
	};

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "-h" || arg === "--help") {
			options.help = true;
		} else if (arg === "--draft") {
			options.draft = true;
		} else if (arg === "--force") {
			options.force = true;
		} else if (arg === "--title" || arg === "-t") {
			options.title = argv[++i] ?? "";
		} else if (arg.startsWith("--title=")) {
			options.title = arg.slice("--title=".length);
		} else if (arg === "--en-title") {
			options.enTitle = argv[++i] ?? "";
		} else if (arg.startsWith("--en-title=")) {
			options.enTitle = arg.slice("--en-title=".length);
		} else if (arg === "--tags") {
			const raw = argv[++i] ?? "";
			options.tags = raw
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);
		} else if (arg.startsWith("--tags=")) {
			options.tags = arg
				.slice("--tags=".length)
				.split(",")
				.map((t) => t.trim())
				.filter(Boolean);
		} else if (arg === "--date") {
			options.date = argv[++i] ?? "";
		} else if (arg.startsWith("--date=")) {
			options.date = arg.slice("--date=".length);
		} else if (arg === "--dir" || arg === "--out-dir") {
			options.blogDir = path.resolve(argv[++i] ?? "");
		} else if (arg.startsWith("--dir=")) {
			options.blogDir = path.resolve(arg.slice("--dir=".length));
		} else if (arg.startsWith("--out-dir=")) {
			options.blogDir = path.resolve(arg.slice("--out-dir=".length));
		} else if (arg.startsWith("-")) {
			throw new Error(`Unknown option: ${arg}`);
		} else if (!options.slug) {
			options.slug = arg;
		} else {
			throw new Error(`Unexpected extra argument: ${arg}`);
		}
	}

	return options;
}

async function pathExists(targetPath) {
	try {
		await access(targetPath);
		return true;
	} catch {
		return false;
	}
}

export async function scaffoldPost({
	slug: rawSlug,
	title = "",
	enTitle = "",
	tags = [],
	date = "",
	draft = false,
	force = false,
	blogDir = path.join(siteConfig.paths.contentDir, "blog"),
} = {}) {
	const slug = slugifyAscii(rawSlug || "");
	if (!slug) {
		throw new Error("Please provide a valid ASCII slug (e.g. `node scripts/new-post.mjs my-new-post`).");
	}

	const isoDate = date || formatLocalIsoDate();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
		throw new Error(`Invalid date "${isoDate}". Expected YYYY-MM-DD.`);
	}

	const postDir = path.join(blogDir, slug);
	const imagesDir = path.join(postDir, "images");
	const zhPath = path.join(postDir, `${slug}.md`);
	const enPath = path.join(postDir, `${slug}.en.md`);

	if (!force && ((await pathExists(zhPath)) || (await pathExists(enPath)))) {
		throw new Error(`Post "${slug}" already exists in ${postDir}. Pass --force to overwrite.`);
	}

	const fallbackTitle = slugToTitle(slug);
	const primaryTitle = title.trim() || fallbackTitle;
	const englishTitle = enTitle.trim() || fallbackTitle;

	const zhContent = buildPostFrontmatter({
		title: primaryTitle,
		date: isoDate,
		tags,
		description: "",
		permalink: `posts/${slug}/index.html`,
		draft,
	});

	const enContent = buildPostFrontmatter({
		title: englishTitle,
		date: isoDate,
		tags,
		description: "",
		permalink: `posts/${slug}/en/index.html`,
		lang: "en",
		isTranslation: true,
		draft,
	});

	await mkdir(imagesDir, { recursive: true });
	await Promise.all([writeFile(zhPath, zhContent, "utf8"), writeFile(enPath, enContent, "utf8")]);

	return {
		slug,
		postDir,
		imagesDir,
		zhPath,
		enPath,
	};
}

function printHelp() {
	console.log(`Usage: node scripts/new-post.mjs <slug> [options]

Create a bilingual blog post pair (content/blog/<slug>/<slug>.md, <slug>.en.md, and images/).

Options:
  --title, -t <text>     Title for the primary post (defaults to title-cased slug)
  --en-title <text>      Title for the English translation (defaults to title-cased slug)
  --tags <a,b,c>         Comma-separated tags
  --date <YYYY-MM-DD>    Publish date (defaults to today)
  --draft                Mark both posts with draft: true
  --dir <path>           Override target blog directory (defaults to content/blog)
  --force                Overwrite existing post files if present
  -h, --help             Show this help message`);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
	try {
		const options = parseNewPostArgs(process.argv.slice(2));
		if (options.help) {
			printHelp();
			process.exit(0);
		}
		const result = await scaffoldPost(options);
		const rel = (p) => path.relative(process.cwd(), p) || p;
		console.log(`Created bilingual post "${result.slug}":`);
		console.log(`  - ${rel(result.zhPath)}`);
		console.log(`  - ${rel(result.enPath)}`);
		console.log(`  - ${rel(result.imagesDir)}/`);
	} catch (error) {
		console.error(`[crane new-post] ${error.message}`);
		process.exit(1);
	}
}
