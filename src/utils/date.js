const MONTHS_EN = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

export function parseOptionalDate(input) {
	if (input instanceof Date && !Number.isNaN(input.getTime())) {
		return input;
	}
	if (typeof input === "string" && input.trim()) {
		const trimmed = input.trim();
		if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
			const parsed = new Date(`${trimmed}T00:00:00.000Z`);
			if (!Number.isNaN(parsed.getTime())) {
				return parsed;
			}
			return null;
		}
		const parsed = new Date(trimmed);
		if (!Number.isNaN(parsed.getTime())) {
			return parsed;
		}
	}
	return null;
}

export function parseDate(input) {
	return parseOptionalDate(input) || new Date("2024-01-01T00:00:00.000Z");
}

export function formatIsoDate(date) {
	const d = parseDate(date);
	const year = d.getUTCFullYear();
	const month = String(d.getUTCMonth() + 1).padStart(2, "0");
	const day = String(d.getUTCDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function formatReadableDate(date, lang = "en") {
	const d = parseDate(date);
	const year = d.getUTCFullYear();
	const monthIndex = d.getUTCMonth();
	const day = d.getUTCDate();

	if (lang && lang.toLowerCase().startsWith("zh")) {
		return `${year}年${monthIndex + 1}月${day}日`;
	}

	return `${String(day).padStart(2, "0")} ${MONTHS_EN[monthIndex]} ${year}`;
}

export function formatYearMonth(date) {
	const d = parseDate(date);
	return `${d.getUTCFullYear()} ${MONTHS_EN[d.getUTCMonth()]}`;
}

export function formatShortDate(date) {
	const d = parseDate(date);
	const month = String(d.getUTCMonth() + 1).padStart(2, "0");
	const day = String(d.getUTCDate()).padStart(2, "0");
	return `${month}.${day}`;
}

export function formatRfc822(date) {
	return parseDate(date).toUTCString();
}

export function estimateReadingTime(markdown = "", lang = "zh-CN") {
	const plain = markdown
		.replace(/```[\s\S]*?```/g, " code ")
		.replace(/`[^`]+`/g, " code ")
		.replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/<[^>]+>/g, " ")
		.replace(/[#>*_~|-]/g, " ");

	const cjkMatches = plain.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu) || [];
	const cjkCount = cjkMatches.length;
	const withoutCjk = plain.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu, " ");
	const latinWords = withoutCjk.trim() ? withoutCjk.trim().split(/\s+/).filter(Boolean).length : 0;

	const minutes = Math.max(1, Math.ceil(cjkCount / 360 + latinWords / 220));
	const wordCount = cjkCount + latinWords;
	const isZh = lang && lang.toLowerCase().startsWith("zh");

	return {
		minutes,
		wordCount,
		label: isZh ? `约 ${minutes} 分钟阅读` : `${minutes} min read`,
		shortLabel: isZh ? `${minutes} 分钟` : `${minutes} min`,
	};
}
