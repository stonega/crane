import { createHash } from "node:crypto";
import { access, copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { siteConfig } from "../config.js";
import { formatReadableDate } from "../utils/date.js";
import { escapeXml } from "../utils/html.js";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
const OG_TEMPLATE_VERSION = "crane-og-v1";

const TITLE_FONT_FAMILY =
	"'Noto Sans CJK SC', 'Cantarell', 'Adwaita Sans', 'DejaVu Sans', sans-serif";
const MONO_FONT_FAMILY =
	"'Google Sans Code', 'Noto Sans Mono CJK SC', 'Noto Sans CJK SC', 'DejaVu Sans Mono', monospace";

const CJK_OR_FULLWIDTH_RE =
	/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]/u;
const CJK_NO_LINE_START = new Set([
	"。",
	"，",
	"、",
	"：",
	"；",
	"！",
	"？",
	"》",
	"）",
	"」",
	"』",
	"】",
	"”",
	"’",
	".",
	",",
	":",
	";",
	"!",
	"?",
	")",
	"]",
]);
const CJK_NO_LINE_END = new Set(["《", "（", "「", "『", "【", "“", "‘", "(", "["]);

const WIDE_LATIN = new Set(["W", "M", "G", "O", "Q", "@", "%", "#"]);
const NARROW_CHARS = new Set([
	"i",
	"l",
	"I",
	"j",
	"t",
	"f",
	"r",
	"1",
	".",
	",",
	":",
	";",
	"'",
	"!",
	"|",
	" ",
	"(",
	")",
	"[",
	"]",
]);

function sanitizeXmlText(value = "") {
	// Strip XML 1.0 illegal control characters while preserving tabs/newlines/printable text.
	return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
}

function normalizeWhitespace(value = "") {
	return sanitizeXmlText(value).replace(/\s+/g, " ").trim();
}

function charWidthUnits(char) {
	if (CJK_OR_FULLWIDTH_RE.test(char)) return 1.03;
	const cp = char.codePointAt(0) || 0;
	if (cp > 0x1f000) return 1.18;
	if (WIDE_LATIN.has(char)) return 0.82;
	if (NARROW_CHARS.has(char)) return 0.34;
	if (char >= "A" && char <= "Z") return 0.68;
	return 0.58;
}

export function measureTextWidth(text, fontSize, letterSpacing = 0) {
	const chars = Array.from(text);
	let units = 0;
	for (const ch of chars) {
		units += charWidthUnits(ch);
	}
	return units * fontSize + Math.max(0, chars.length - 1) * letterSpacing;
}

function tokenizeForWrap(text) {
	const tokens = [];
	const chars = Array.from(text);
	let i = 0;

	while (i < chars.length) {
		const ch = chars[i];
		if (ch === " ") {
			tokens.push({ text: " ", isSpace: true, isCjk: false });
			i += 1;
			continue;
		}
		if (CJK_OR_FULLWIDTH_RE.test(ch)) {
			let chunk = ch;
			i += 1;
			// Keep trailing closing punctuation attached to the preceding CJK character.
			while (i < chars.length && CJK_NO_LINE_START.has(chars[i])) {
				chunk += chars[i];
				i += 1;
			}
			// If this was an opening bracket, attach the following CJK character to avoid dangling openers.
			if (CJK_NO_LINE_END.has(ch) && i < chars.length && CJK_OR_FULLWIDTH_RE.test(chars[i])) {
				chunk += chars[i];
				i += 1;
			}
			tokens.push({ text: chunk, isSpace: false, isCjk: true });
			continue;
		}
		// Accumulate contiguous non-space, non-CJK word characters (Latin, numbers, punctuation).
		let word = "";
		while (i < chars.length && chars[i] !== " " && !CJK_OR_FULLWIDTH_RE.test(chars[i])) {
			word += chars[i];
			i += 1;
		}
		if (word) {
			tokens.push({ text: word, isSpace: false, isCjk: false });
		}
	}

	return tokens;
}

function splitLongToken(tokenText, fontSize, maxWidthPx) {
	const parts = [];
	let current = "";
	for (const ch of Array.from(tokenText)) {
		const next = current + ch;
		if (current && measureTextWidth(next, fontSize) > maxWidthPx) {
			parts.push(current);
			current = ch;
		} else {
			current = next;
		}
	}
	if (current) parts.push(current);
	return parts;
}

function truncateLineToWidth(line, fontSize, maxWidthPx) {
	const ellipsis = "…";
	const ellipsisWidth = measureTextWidth(ellipsis, fontSize);
	const budget = Math.max(0, maxWidthPx - ellipsisWidth);
	const chars = Array.from(line.trimEnd());
	while (chars.length > 0 && measureTextWidth(chars.join(""), fontSize) > budget) {
		chars.pop();
	}
	return `${chars.join("").trimEnd()}${ellipsis}`;
}

export function wrapOgTitle(
	rawTitle,
	{ maxWidthPx = 980, fontSize = 58, maxLines = 3 } = {}
) {
	const clean = normalizeWhitespace(rawTitle);
	if (!clean) {
		return { lines: ["Untitled"], truncated: false };
	}

	const rawTokens = tokenizeForWrap(clean);
	const tokens = [];
	for (const token of rawTokens) {
		if (!token.isSpace && measureTextWidth(token.text, fontSize) > maxWidthPx) {
			for (const piece of splitLongToken(token.text, fontSize, maxWidthPx)) {
				tokens.push({ text: piece, isSpace: false, isCjk: token.isCjk });
			}
		} else {
			tokens.push(token);
		}
	}

	const lines = [];
	let current = "";
	let overflowed = false;

	for (let idx = 0; idx < tokens.length; idx += 1) {
		const token = tokens[idx];
		if (token.isSpace && !current) {
			continue;
		}

		const candidate = current + token.text;
		if (!current || measureTextWidth(candidate, fontSize) <= maxWidthPx) {
			current = candidate;
			continue;
		}

		const finalized = current.trimEnd();
		if (lines.length + 1 >= maxLines) {
			overflowed = true;
			const remaining = [finalized, ...tokens.slice(idx).map((t) => t.text)].join("").trim();
			lines.push(truncateLineToWidth(remaining, fontSize, maxWidthPx));
			current = "";
			break;
		}

		lines.push(finalized);
		current = token.isSpace ? "" : token.text;
	}

	if (current.trim()) {
		lines.push(current.trimEnd());
	}

	return {
		lines: lines.length > 0 ? lines : [clean],
		truncated: overflowed,
	};
}

function chooseTitleLayout(title) {
	const presets = [
		{ fontSize: 62, lineHeight: 82, maxLines: 2 },
		{ fontSize: 52, lineHeight: 70, maxLines: 3 },
		{ fontSize: 44, lineHeight: 60, maxLines: 3 },
	];

	for (const preset of presets) {
		const wrapped = wrapOgTitle(title, {
			maxWidthPx: 980,
			fontSize: preset.fontSize,
			maxLines: preset.maxLines,
		});
		if (!wrapped.truncated) {
			return { ...preset, lines: wrapped.lines };
		}
	}

	const fallback = presets[presets.length - 1];
	const wrapped = wrapOgTitle(title, {
		maxWidthPx: 980,
		fontSize: fallback.fontSize,
		maxLines: fallback.maxLines,
	});
	return { ...fallback, lines: wrapped.lines };
}

function resolveSiteHost(siteHost) {
	if (siteHost) return normalizeWhitespace(siteHost);
	try {
		return new URL(siteConfig.url).host;
	} catch {
		return "stonegate.me";
	}
}

export function renderPostOgSvg(post, { siteHost } = {}) {
	const title = normalizeWhitespace(post?.title || siteConfig.title);
	const rawTag = normalizeWhitespace(post?.primaryTag || post?.tags?.[0] || siteConfig.title).toUpperCase();
	const badgeLabel = rawTag.length > 24 ? `${rawTag.slice(0, 23).trimEnd()}…` : rawTag;
	const lang = post?.lang || siteConfig.defaultPostLanguage;
	const dateText = post?.date ? formatReadableDate(post.date, lang) : "";
	const readingTimeText = normalizeWhitespace(
		typeof post?.readingTime === "string"
			? post.readingTime
			: post?.readingTime?.label || post?.readingTime?.shortLabel || ""
	);
	const metaText = [dateText, readingTimeText].filter(Boolean).join("  ·  ");
	const hostText = resolveSiteHost(siteHost);

	const { fontSize, lineHeight, lines } = chooseTitleLayout(title);

	// Vertically center the title block inside the hero band (y: 174..438).
	const heroTop = 174;
	const heroBottom = 438;
	const blockHeight = (lines.length - 1) * lineHeight + fontSize;
	const firstBaselineY = Math.round(heroTop + (heroBottom - heroTop - blockHeight) / 2 + fontSize * 0.82);

	const badgeFontSize = 18;
	const badgeLetterSpacing = 2.2;
	const badgeTextWidth = measureTextWidth(badgeLabel, badgeFontSize, badgeLetterSpacing);
	const badgeWidth = Math.min(540, Math.max(96, Math.ceil(badgeTextWidth + 40)));

	const titleSpans = lines
		.map((line, index) => {
			const y = firstBaselineY + index * lineHeight;
			return `<text x="88" y="${y}" fill="#171715" font-family="${TITLE_FONT_FAMILY}" font-size="${fontSize}" font-weight="700">${escapeXml(line)}</text>`;
		})
		.join("\n\t");

	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}" role="img" aria-label="${escapeXml(title)}">
	<defs>
		<clipPath id="card-clip">
			<rect x="0" y="0" width="${OG_WIDTH}" height="${OG_HEIGHT}" />
		</clipPath>
	</defs>

	<g clip-path="url(#card-clip)">
		<!-- Warm parchment background -->
		<rect x="0" y="0" width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#E5E3D4" />

		<!-- Subtle Crane ring watermark -->
		<circle cx="1096" cy="336" r="184" fill="none" stroke="#257480" stroke-opacity="0.065" stroke-width="22" />

		<!-- Top teal accent bar -->
		<rect x="0" y="0" width="${OG_WIDTH}" height="10" fill="#257480" />

		<!-- Subtle architectural inner frame -->
		<rect x="36" y="38" width="1128" height="554" rx="14" fill="none" stroke="#257480" stroke-opacity="0.22" stroke-width="1.5" />

		<!-- Primary tag badge (top-left) -->
		<rect x="88" y="84" width="${badgeWidth}" height="42" rx="6" fill="#257480" fill-opacity="0.11" stroke="#257480" stroke-opacity="0.34" stroke-width="1.5" />
		<text x="${88 + Math.round(badgeWidth / 2)}" y="111" text-anchor="middle" fill="#257480" font-family="${MONO_FONT_FAMILY}" font-size="${badgeFontSize}" font-weight="700" letter-spacing="${badgeLetterSpacing}">${escapeXml(badgeLabel)}</text>

		<!-- Crane brand mark (top-right) -->
		<circle cx="1008" cy="105" r="12" fill="none" stroke="#257480" stroke-width="3.2" />
		<text x="1112" y="112" text-anchor="end" fill="#257480" font-family="${MONO_FONT_FAMILY}" font-size="20" font-weight="700" letter-spacing="3.2">CRANE</text>

		<!-- Post title -->
		${titleSpans}

		<!-- Footer divider -->
		<line x1="88" y1="466" x2="1112" y2="466" stroke="#3A3A37" stroke-opacity="0.16" stroke-width="1.5" />
		<line x1="88" y1="466" x2="164" y2="466" stroke="#257480" stroke-width="3" />

		<!-- Publication date & reading time (bottom-left) -->
		<text x="88" y="524" fill="#68675F" font-family="${MONO_FONT_FAMILY}" font-size="22" font-weight="500">${escapeXml(metaText)}</text>

		<!-- Site footer host (bottom-right) -->
		<text x="1112" y="524" text-anchor="end" fill="#257480" font-family="${MONO_FONT_FAMILY}" font-size="22" font-weight="700" letter-spacing="0.8">${escapeXml(hostText)}</text>
	</g>
</svg>
`;
}

export function computeOgHash(svg) {
	return createHash("sha256")
		.update(OG_TEMPLATE_VERSION)
		.update("\n")
		.update(svg)
		.digest("hex")
		.slice(0, 12);
}

async function fileReady(filePath) {
	try {
		await access(filePath);
		const info = await stat(filePath);
		return info.size > 0;
	} catch {
		return false;
	}
}

const inflightByCachePath = new Map();

export async function generatePostOgImage(
	post,
	{
		outDir = siteConfig.paths.outDir,
		cacheDir = siteConfig.paths.cacheDir,
		siteHost,
	} = {}
) {
	const svg = renderPostOgSvg(post, { siteHost });
	const hash = computeOgHash(svg);
	const fileName = `${hash}.png`;
	const ogCacheDir = path.join(cacheDir, "og");
	const ogOutDir = path.join(outDir, "assets", "og");
	const cachePath = path.join(ogCacheDir, fileName);
	const outPath = path.join(ogOutDir, fileName);

	await Promise.all([mkdir(ogCacheDir, { recursive: true }), mkdir(ogOutDir, { recursive: true })]);

	let cached = true;
	let job = inflightByCachePath.get(cachePath);
	if (!job) {
		job = (async () => {
			if (await fileReady(cachePath)) {
				return true;
			}
			const pngBuffer = await sharp(Buffer.from(svg, "utf8"))
				.resize(OG_WIDTH, OG_HEIGHT)
				.png({ compressionLevel: 9, adaptiveFiltering: true })
				.toBuffer();
			await writeFile(cachePath, pngBuffer);
			return false;
		})();
		inflightByCachePath.set(cachePath, job);
		try {
			cached = await job;
		} finally {
			inflightByCachePath.delete(cachePath);
		}
	} else {
		cached = await job;
	}

	if (!(await fileReady(outPath))) {
		await copyFile(cachePath, outPath);
	}

	return {
		url: `/assets/og/${fileName}`,
		hash,
		cachePath,
		outPath,
		cached,
		svg,
	};
}

export async function generatePostOgImages(
	posts,
	{
		outDir = siteConfig.paths.outDir,
		cacheDir = siteConfig.paths.cacheDir,
		siteHost,
		concurrency = 6,
	} = {}
) {
	const ogImageMap = new Map();
	const targets = posts.filter((post) => !post.cover);
	if (targets.length === 0) {
		return ogImageMap;
	}

	let cursor = 0;
	const workerCount = Math.min(Math.max(1, concurrency), targets.length);
	const workers = Array.from({ length: workerCount }, async () => {
		while (cursor < targets.length) {
			const post = targets[cursor++];
			const result = await generatePostOgImage(post, { outDir, cacheDir, siteHost });
			ogImageMap.set(post.url, result.url);
		}
	});
	await Promise.all(workers);

	return ogImageMap;
}
