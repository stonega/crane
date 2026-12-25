import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

export const siteConfig = {
	title: "Crane",
	subtitle: "A UI builder.",
	description: "I am a UI builder.",
	url: "https://stonegate.me",
	language: "en",
	defaultPostLanguage: "zh-CN",
	ogImage: "/img/og.png",
	author: {
		name: "Stone",
		email: "xijieyin@gmail.com",
		url: "https://stonegate.me",
		github: "https://github.com/stonega",
		x: "https://x.com/shimenmen",
	},
	nav: [
		{ label: "HOME", href: "/", galleryIndex: 0 },
		{ label: "HARNESS", href: "/harness/", galleryIndex: 1 },
		{ label: "WRITING", href: "/write/", galleryIndex: 2 },
		{ label: "TIPS", href: "/tips/", galleryIndex: 2 },
		{ label: "FEED", href: "/feed/", galleryIndex: 3 },
		{
			label: "BOOKS",
			href: "https://clayread.com/reader/stonegate",
			external: true,
		},
	],
	giscus: {
		repo: "stonega/crane",
		repoId: "R_kgDOGQoy8g",
		category: "General",
		categoryId: "DIC_kwDOGQoy8s4CaqQL",
		mapping: "pathname",
	},
	paths: {
		rootDir,
		contentDir: path.join(rootDir, "content"),
		publicDir: path.join(rootDir, "public"),
		dataDir: path.join(rootDir, "data"),
		cacheDir: path.join(rootDir, ".cache"),
		outDir: path.join(rootDir, "_site"),
		stylesDir: path.join(rootDir, "src", "styles"),
		clientDir: path.join(rootDir, "src", "client"),
	},
};
