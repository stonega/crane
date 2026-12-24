export function slugifyAscii(value = "") {
	return String(value)
		.normalize("NFKD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, " ")
		.trim()
		.replace(/[\s_-]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export function slugifyHeading(value = "") {
	const cleaned = String(value)
		.normalize("NFKC")
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s-]/gu, "")
		.trim()
		.replace(/[\s_]+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-+|-+$/g, "");

	return cleaned;
}

export function createUniqueSlugger() {
	const counts = new Map();
	return (text, fallback = "section") => {
		const base = slugifyHeading(text) || fallback;
		const current = counts.get(base) || 0;
		counts.set(base, current + 1);
		return current === 0 ? base : `${base}-${current + 1}`;
	};
}
