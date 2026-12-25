export function escapeHtml(value = "") {
	return String(value)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export function escapeAttr(value = "") {
	return escapeHtml(value).replace(/`/g, "&#96;");
}

export function escapeXml(value = "") {
	return String(value)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export function stripHtml(html = "") {
	return String(html)
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/\s+/g, " ")
		.trim();
}

export function absoluteUrl(pathname = "/", baseUrl = "https://stonegate.me") {
	if (/^https?:\/\//i.test(pathname)) {
		return pathname;
	}
	const cleanBase = baseUrl.replace(/\/+$/, "");
	const cleanPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
	return `${cleanBase}${cleanPath}`;
}

export function normalizePathname(pathname = "/") {
	if (!pathname) return "/";
	let clean = pathname.startsWith("/") ? pathname : `/${pathname}`;
	clean = clean.replace(/\/index\.html$/i, "/");
	if (clean !== "/" && !clean.endsWith("/") && !/\.[a-z0-9]+$/i.test(clean)) {
		clean = `${clean}/`;
	}
	return clean;
}

export const EXTERNAL_LINK_ICON = `<svg class="ext-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11 5M6 5h5v5"/></svg>`;

export function safeJsonForScript(data) {
	return JSON.stringify(data)
		.replace(/</g, "\\u003c")
		.replace(/>/g, "\\u003e")
		.replace(/&/g, "\\u0026")
		.replace(/\u2028/g, "\\u2028")
		.replace(/\u2029/g, "\\u2029");
}
