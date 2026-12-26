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
	if (!card) return;

	let previews = {};
	if (dataEl) {
		try {
			previews = JSON.parse(dataEl.textContent || "{}");
		} catch {
			previews = {};
		}
	}

	const appPreviewTargets = [...document.querySelectorAll("[data-app-preview]")];
	if (!Object.keys(previews).length && !appPreviewTargets.length) return;

	// Disable hover popovers on coarse touch-only pointers to avoid blocking tap navigation.
	const isCoarsePointer = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
	if (isCoarsePointer) return;

	let activeAnchor = null;
	let showTimer = null;
	let hideTimer = null;
	let fadeTimer = null;

	const clearTimers = () => {
		if (showTimer) {
			clearTimeout(showTimer);
			showTimer = null;
		}
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = null;
		}
		if (fadeTimer) {
			clearTimeout(fadeTimer);
			fadeTimer = null;
		}
	};

	const positionCard = (anchor) => {
		const rect = anchor.getBoundingClientRect();
		const margin = 12;
		const gap = 8;
		const cardWidth = Math.min(336, window.innerWidth - margin * 2);
		card.style.width = `${cardWidth}px`;

		const cardHeight = card.offsetHeight || 160;
		let left = rect.left + rect.width / 2 - cardWidth / 2;
		left = Math.max(margin, Math.min(left, window.innerWidth - cardWidth - margin));

		let top = rect.bottom + gap;
		if (top + cardHeight > window.innerHeight - margin) {
			const above = rect.top - cardHeight - gap;
			if (above >= margin) {
				top = above;
			} else {
				top = Math.max(margin, window.innerHeight - cardHeight - margin);
			}
		}

		card.style.left = `${Math.round(left)}px`;
		card.style.top = `${Math.round(top)}px`;
	};

	const renderCard = (data, anchor) => {
		const href = anchor?.tagName === "A" ? anchor.getAttribute("href") || "" : "";
		const isExternal = Boolean(href && /^https?:\/\//i.test(href));
		const linkAttrs = href
			? `href="${escapeText(href)}"${isExternal ? ' target="_blank" rel="noopener noreferrer"' : ""}`
			: "";

		const mediaClass = data.transparent ? "link-preview__media is-transparent" : "link-preview__media";
		const imgHtml = data.image
			? `<img src="${escapeText(data.image)}" alt="" loading="lazy" decoding="async" onerror="this.closest('.link-preview__media')?.remove()">`
			: "";
		const mediaHtml = data.image
			? `<div class="${mediaClass}">${
					href
						? `<a class="link-preview__media-link" ${linkAttrs} tabindex="-1" aria-hidden="true">${imgHtml}</a>`
						: imgHtml
				}</div>`
			: "";

		const faviconHtml = data.favicon
			? `<img class="link-preview__favicon" src="${escapeText(data.favicon)}" alt="" width="14" height="14" onerror="this.remove()">`
			: "";

		const domainText = escapeText(data.domain || "");
		const domainHtml = href
			? `<a class="link-preview__domain-link" ${linkAttrs}>${domainText}</a>`
			: `<span>${domainText}</span>`;

		const badge = data.type === "internal" ? `<span class="link-preview__badge">CRANE</span>` : "";
		const titleText = escapeText(data.title || data.domain || "");
		const titleHtml = href
			? `<p class="link-preview__title"><a class="link-preview__link" ${linkAttrs}>${titleText}</a></p>`
			: `<p class="link-preview__title">${titleText}</p>`;
		const descHtml = data.description ? `<p class="link-preview__desc">${escapeText(data.description)}</p>` : "";

		const metaParts = [];
		if (data.meta) {
			metaParts.push(
				href
					? `<a class="link-preview__meta-link" ${linkAttrs}>${escapeText(data.meta)}</a>`
					: `<span>${escapeText(data.meta)}</span>`
			);
		}
		if (Array.isArray(data.tags) && data.tags.length) {
			metaParts.push(data.tags.map((t) => `<span>#${escapeText(t)}</span>`).join(""));
		}
		const metaHtml = metaParts.length ? `<div class="link-preview__meta">${metaParts.join("")}</div>` : "";

		card.innerHTML = `${mediaHtml}
<div class="link-preview__body">
	<div class="link-preview__source">
		${faviconHtml}
		${domainHtml}
		${badge}
	</div>
	${titleHtml}
	${descHtml}
	${metaHtml}
</div>`;
	};

	const resolvePreviewData = (anchor) => {
		const inlineJson = anchor.getAttribute("data-app-preview");
		if (inlineJson) {
			try {
				return JSON.parse(inlineJson);
			} catch {
				// Fall through to URL preview lookup.
			}
		}
		const url = anchor.getAttribute("data-preview-url");
		return url ? previews[url] : null;
	};

	const showFor = (anchor) => {
		const data = resolvePreviewData(anchor);
		if (!data) return;

		activeAnchor = anchor;
		renderCard(data, anchor);
		card.hidden = false;
		positionCard(anchor);

		requestAnimationFrame(() => {
			if (activeAnchor === anchor) {
				card.classList.add("is-visible");
			}
		});
	};

	const hideNow = () => {
		activeAnchor = null;
		card.classList.remove("is-visible");
		fadeTimer = setTimeout(() => {
			if (!activeAnchor) {
				card.hidden = true;
			}
		}, 160);
	};

	const scheduleHide = (delay = 190) => {
		if (hideTimer) clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			hideTimer = null;
			hideNow();
		}, delay);
	};

	card.addEventListener("mouseenter", () => {
		clearTimers();
	});

	card.addEventListener("mouseleave", () => {
		scheduleHide(180);
	});

	card.addEventListener("focusin", () => {
		clearTimers();
	});

	card.addEventListener("focusout", () => {
		if (hideTimer) clearTimeout(hideTimer);
		hideTimer = setTimeout(() => {
			hideTimer = null;
			if (!card.contains(document.activeElement) && document.activeElement !== activeAnchor) {
				hideNow();
			}
		}, 180);
	});

	const targets = new Set([...document.querySelectorAll("a[data-preview-url]"), ...appPreviewTargets]);
	for (const link of targets) {
		link.addEventListener("mouseenter", () => {
			clearTimers();
			if (activeAnchor === link && !card.hidden) {
				card.classList.add("is-visible");
				return;
			}
			showTimer = setTimeout(() => showFor(link), 180);
		});
		link.addEventListener("mouseleave", () => {
			if (showTimer) {
				clearTimeout(showTimer);
				showTimer = null;
			}
			scheduleHide(190);
		});
		link.addEventListener("focus", () => {
			clearTimers();
			if (activeAnchor === link && !card.hidden) {
				card.classList.add("is-visible");
				return;
			}
			showTimer = setTimeout(() => showFor(link), 120);
		});
		link.addEventListener("blur", () => {
			if (showTimer) {
				clearTimeout(showTimer);
				showTimer = null;
			}
			if (hideTimer) clearTimeout(hideTimer);
			hideTimer = setTimeout(() => {
				hideTimer = null;
				if (!card.contains(document.activeElement)) {
					hideNow();
				}
			}, 180);
		});
	}

	window.addEventListener("keydown", (event) => {
		if (event.key === "Escape" && activeAnchor) {
			clearTimers();
			hideNow();
		}
	});

	window.addEventListener(
		"scroll",
		() => {
			if (activeAnchor) {
				clearTimers();
				hideNow();
			}
		},
		{ passive: true }
	);
}
