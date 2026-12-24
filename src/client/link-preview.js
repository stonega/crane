// Viewport-aware hover & focus link preview popover card
function escapeText(str = "") {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function initLinkPreviews() {
	const dataEl = document.getElementById("crane-link-previews");
	const card = document.getElementById("crane-link-preview");
	if (!dataEl || !card) return;

	let previews = {};
	try {
		previews = JSON.parse(dataEl.textContent || "{}");
	} catch {
		return;
	}

	if (!Object.keys(previews).length) return;

	// Disable hover popovers on coarse touch-only pointers to avoid blocking tap navigation.
	const isCoarsePointer = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
	if (isCoarsePointer) return;

	let activeAnchor = null;
	let showTimer = null;
	let hideTimer = null;

	const clearTimers = () => {
		if (showTimer) {
			clearTimeout(showTimer);
			showTimer = null;
		}
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = null;
		}
	};

	const positionCard = (anchor) => {
		const rect = anchor.getBoundingClientRect();
		const margin = 12;
		const cardWidth = Math.min(336, window.innerWidth - margin * 2);
		card.style.width = `${cardWidth}px`;

		const cardHeight = card.offsetHeight || 160;
		let left = rect.left + rect.width / 2 - cardWidth / 2;
		left = Math.max(margin, Math.min(left, window.innerWidth - cardWidth - margin));

		let top = rect.bottom + 10;
		if (top + cardHeight > window.innerHeight - margin) {
			const above = rect.top - cardHeight - 10;
			if (above >= margin) {
				top = above;
			} else {
				top = Math.max(margin, window.innerHeight - cardHeight - margin);
			}
		}

		card.style.left = `${Math.round(left)}px`;
		card.style.top = `${Math.round(top)}px`;
	};

	const renderCard = (data) => {
		const mediaHtml = data.image
			? `<div class="link-preview__media"><img src="${escapeText(data.image)}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.remove()"></div>`
			: "";

		const faviconHtml = data.favicon
			? `<img class="link-preview__favicon" src="${escapeText(data.favicon)}" alt="" width="14" height="14" onerror="this.remove()">`
			: "";

		const badge = data.type === "internal" ? `<span class="link-preview__badge">CRANE</span>` : "";
		const descHtml = data.description ? `<p class="link-preview__desc">${escapeText(data.description)}</p>` : "";

		const metaParts = [];
		if (data.meta) metaParts.push(`<span>${escapeText(data.meta)}</span>`);
		if (Array.isArray(data.tags) && data.tags.length) {
			metaParts.push(data.tags.map((t) => `<span>#${escapeText(t)}</span>`).join(""));
		}
		const metaHtml = metaParts.length ? `<div class="link-preview__meta">${metaParts.join("")}</div>` : "";

		card.innerHTML = `${mediaHtml}
<div class="link-preview__body">
	<div class="link-preview__source">
		${faviconHtml}
		<span>${escapeText(data.domain || "")}</span>
		${badge}
	</div>
	<p class="link-preview__title">${escapeText(data.title || data.domain || "")}</p>
	${descHtml}
	${metaHtml}
</div>`;
	};

	const showFor = (anchor) => {
		const url = anchor.getAttribute("data-preview-url");
		const data = url ? previews[url] : null;
		if (!data) return;

		activeAnchor = anchor;
		renderCard(data);
		card.hidden = false;
		positionCard(anchor);

		requestAnimationFrame(() => {
			if (activeAnchor === anchor) {
				card.classList.add("is-visible");
			}
		});
	};

	const hide = () => {
		activeAnchor = null;
		card.classList.remove("is-visible");
		hideTimer = setTimeout(() => {
			if (!activeAnchor) {
				card.hidden = true;
			}
		}, 160);
	};

	const links = document.querySelectorAll("a[data-preview-url]");
	for (const link of links) {
		link.addEventListener("mouseenter", () => {
			clearTimers();
			showTimer = setTimeout(() => showFor(link), 180);
		});
		link.addEventListener("mouseleave", () => {
			clearTimers();
			hide();
		});
		link.addEventListener("focus", () => {
			clearTimers();
			showTimer = setTimeout(() => showFor(link), 120);
		});
		link.addEventListener("blur", () => {
			clearTimers();
			hide();
		});
	}

	window.addEventListener(
		"scroll",
		() => {
			if (activeAnchor) {
				clearTimers();
				hide();
			}
		},
		{ passive: true }
	);
}
