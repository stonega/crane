// Instant Command Palette (Cmd+K / Ctrl+K / '/') powered by /assets/search-index.json
function escapeText(str = "") {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function initCommandPalette() {
	const dialog = document.getElementById("crane-search-dialog");
	const input = document.getElementById("crane-search-input");
	const resultsEl = document.getElementById("crane-search-results");
	if (!(dialog instanceof HTMLDialogElement) || !input || !resultsEl) return;

	let indexData = null;
	let selectedIndex = 0;
	let currentMatches = [];

	const loadIndex = async () => {
		if (indexData) return indexData;
		try {
			const res = await fetch("/assets/search-index.json");
			indexData = res.ok ? await res.json() : [];
		} catch {
			indexData = [];
		}
		return indexData;
	};

	const scoreItem = (item, terms) => {
		const title = (item.title || "").toLowerCase();
		const desc = (item.description || "").toLowerCase();
		const keywords = (item.keywords || "").toLowerCase();
		let score = 0;

		for (const term of terms) {
			if (title.includes(term)) score += title.startsWith(term) ? 12 : 8;
			else if (desc.includes(term)) score += 4;
			else if (keywords.includes(term)) score += 2;
			else return 0;
		}
		return score;
	};

	const renderResults = (items) => {
		currentMatches = items;
		selectedIndex = 0;

		if (!items.length) {
			resultsEl.innerHTML = `<div class="search-empty">No matching results found.</div>`;
			return;
		}

		resultsEl.innerHTML = items
			.map((item, idx) => {
				const target = item.external ? ' target="_blank" rel="noopener noreferrer"' : "";
				const typeLabel = item.lang ? `${item.type} · ${item.lang}` : item.type;
				return `<a href="${escapeText(item.url)}" class="search-result${idx === 0 ? " is-selected" : ""}" role="option" data-search-idx="${idx}"${target}>
	<div class="search-result__top">
		<span class="search-result__title">${escapeText(item.title)}</span>
		<span class="search-result__type">${escapeText(typeLabel)}</span>
	</div>
	${item.description ? `<span class="search-result__desc">${escapeText(item.description)}</span>` : ""}
</a>`;
			})
			.join("");
	};

	const updateSelection = (nextIndex) => {
		if (!currentMatches.length) return;
		selectedIndex = (nextIndex + currentMatches.length) % currentMatches.length;
		resultsEl.querySelectorAll(".search-result").forEach((el, idx) => {
			el.classList.toggle("is-selected", idx === selectedIndex);
			if (idx === selectedIndex) {
				el.scrollIntoView({ block: "nearest" });
			}
		});
	};

	const runQuery = async (query) => {
		const data = await loadIndex();
		const trimmed = query.trim().toLowerCase();
		if (!trimmed) {
			renderResults(data.filter((item) => item.type === "page" || item.type === "post").slice(0, 10));
			return;
		}

		const terms = trimmed.split(/\s+/).filter(Boolean);
		const scored = data
			.map((item) => ({ item, score: scoreItem(item, terms) }))
			.filter((entry) => entry.score > 0)
			.sort((a, b) => b.score - a.score)
			.slice(0, 14)
			.map((entry) => entry.item);

		renderResults(scored);
	};

	const open = async () => {
		if (!dialog.open) {
			dialog.showModal();
		}
		input.value = "";
		await runQuery("");
		input.focus();
	};

	const close = () => {
		if (dialog.open) dialog.close();
	};

	document.querySelectorAll("[data-open-search]").forEach((btn) => {
		btn.addEventListener("click", open);
	});
	dialog.querySelector("[data-close-search]")?.addEventListener("click", close);
	dialog.addEventListener("click", (event) => {
		if (event.target === dialog) close();
	});

	input.addEventListener("input", () => {
		runQuery(input.value);
	});

	input.addEventListener("keydown", (event) => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			updateSelection(selectedIndex + 1);
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			updateSelection(selectedIndex - 1);
		} else if (event.key === "Enter") {
			const active = resultsEl.querySelector(`.search-result[data-search-idx="${selectedIndex}"]`);
			if (active instanceof HTMLAnchorElement) {
				event.preventDefault();
				active.click();
				close();
			}
		}
	});

	document.addEventListener("keydown", (event) => {
		const tag = document.activeElement?.tagName;
		const isTyping = tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable;

		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
			event.preventDefault();
			dialog.open ? close() : open();
			return;
		}
		if (!isTyping && event.key === "/" && !dialog.open) {
			event.preventDefault();
			open();
		}
	});
}
