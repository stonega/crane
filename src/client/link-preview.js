// Viewport-aware hover & focus link preview popover card (and dedicated App Card mode)
function escapeText(str = "") {
	return String(str)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

const APP_LINK_ICONS = {
	web: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><ellipse cx="8" cy="8" rx="2.8" ry="6"/><path d="M2.2 8h11.6"/></svg>`,
	github: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M8 0.5a7.5 7.5 0 0 0-2.37 14.62c.38.07.52-.16.52-.36v-1.28c-2.1.46-2.54-1.01-2.54-1.01-.34-.88-.84-1.11-.84-1.11-.69-.47.05-.46.05-.46.76.05 1.16.78 1.16.78.68 1.16 1.77.82 2.2.63.07-.49.26-.82.48-1.01-1.68-.19-3.44-.84-3.44-3.73 0-.82.29-1.5.78-2.02-.08-.19-.34-.96.07-2 0 0 .64-.2 2.08.77a7.2 7.2 0 0 1 3.78 0c1.44-.98 2.08-.77 2.08-.77.41 1.04.15 1.81.07 2 .49.52.78 1.2.78 2.02 0 2.9-1.77 3.54-3.45 3.73.27.23.51.69.51 1.4v2.07c0 .2.14.43.52.36A7.5 7.5 0 0 0 8 0.5Z"/></svg>`,
	ios: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M10.45 1.5c.08.95-.27 1.88-.83 2.52-.56.63-1.48 1.12-2.38 1.05-.1-.91.32-1.86.86-2.46.58-.64 1.53-1.1 2.35-1.11Zm2.48 6.95c-.02-1.52 1.24-2.25 1.3-2.29-.71-1.04-1.81-1.18-2.2-1.2-.93-.1-1.83.55-2.31.55-.48 0-1.22-.54-2-.52-1.03.02-1.98.6-2.51 1.52-1.07 1.86-.27 4.61.77 6.12.51.74 1.12 1.57 1.92 1.54.77-.03 1.06-.5 1.99-.5.93 0 1.2.5 2.01.48.83-.01 1.35-.75 1.86-1.49.59-.86.83-1.69.84-1.73-.02-.01-1.65-.63-1.67-2.48Z"/></svg>`,
	android: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M5.3 6.7 4 4.4M10.7 6.7 12 4.4" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path fill="currentColor" fill-rule="evenodd" d="M2.5 11.4a5.5 5.5 0 0 1 11 0v.4a.7.7 0 0 1-.7.7H3.2a.7.7 0 0 1-.7-.7v-.4Zm4.05-2.1a.72.72 0 1 0-1.44 0 .72.72 0 0 0 1.44 0Zm4.34 0a.72.72 0 1 0-1.44 0 .72.72 0 0 0 1.44 0Z"/></svg>`,
	gnome: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><ellipse cx="3.2" cy="7.1" rx="0.95" ry="1.35" transform="rotate(-24 3.2 7.1)"/><ellipse cx="5.4" cy="4.9" rx="1.05" ry="1.5" transform="rotate(-12 5.4 4.9)"/><ellipse cx="8.1" cy="3.6" rx="1.15" ry="1.65" transform="rotate(2 8.1 3.6)"/><ellipse cx="11.6" cy="3.7" rx="1.6" ry="2.25" transform="rotate(18 11.6 3.7)"/><path d="M9.6 6.8c-2.2 0-4.4 1.35-4.7 3.35-.28 1.85 1.15 4.05 3.65 4.05 1.75 0 2.9-.85 3.2-1.85.22-.72-.25-1.25-.95-1.25-.68 0-1.05.45-1.85.45-.88 0-1.28-.62-1.08-1.32.22-.78 1.18-1.15 2.45-1.28 1.22-.12 2.28-.62 2.28-1.55 0-.82-1.28-.6-3-.6Z"/></svg>`,
	download: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5"/><path d="M5 7.5 8 10.5l3-3"/><path d="M2.75 11.5v1.25a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1V11.5"/></svg>`,
	flathub: `<svg class="app-card__link-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8 13.4 4.9v6.2L8 14.2 2.6 11.1V4.9L8 1.8Z"/><path d="M2.6 4.9 8 8l5.4-3.1"/><path d="M8 8v6.2"/></svg>`,
};

function renderAppLinkIcon(kind = "web") {
	return APP_LINK_ICONS[String(kind).toLowerCase()] || APP_LINK_ICONS.web;
}

function renderAppCard(data, anchor = null) {
	const mediaClass = data.transparent ? "app-card__media is-transparent" : "app-card__media";
	const mediaHtml = data.image
		? `<div class="${mediaClass}"><img src="${escapeText(data.image)}" alt="" loading="lazy" decoding="async" onerror="this.closest('.app-card__media')?.remove()"></div>`
		: "";

	const iconSrc = data.icon || data.favicon || "";
	const iconHtml = iconSrc
		? `<span class="app-card__icon"><img src="${escapeText(iconSrc)}" alt="" width="38" height="38" loading="lazy" decoding="async" onerror="this.closest('.app-card__icon')?.remove()"></span>`
		: "";

	const titleHtml = `<p class="app-card__title">${escapeText(data.title || "")}</p>`;
	const subtitle = data.meta || data.category || "";
	const subHtml = subtitle ? `<p class="app-card__sub">${escapeText(subtitle)}</p>` : "";
	const descHtml = data.description ? `<p class="app-card__desc">${escapeText(data.description)}</p>` : "";

	const validLinks = Array.isArray(data.links)
		? data.links.filter(
				(item) =>
					item &&
					typeof item.url === "string" &&
					/^(https?:\/\/|\/)/i.test(item.url.trim()) &&
					typeof item.label === "string" &&
					item.label.trim()
			)
		: [];

	if (!validLinks.length && anchor?.tagName === "A") {
		const fallbackHref = (anchor.getAttribute("href") || "").trim();
		if (/^(https?:\/\/|\/)/i.test(fallbackHref)) {
			const isGithub = /^https?:\/\/(www\.)?github\.com(\/|$)/i.test(fallbackHref);
			validLinks.push({
				label: isGithub ? "GitHub" : "Website",
				kind: isGithub ? "github" : "web",
				url: fallbackHref,
			});
		}
	}

	const linksHtml = validLinks.length
		? `<div class="app-card__links">${validLinks
				.map((item) => {
					const kind = typeof item.kind === "string" && item.kind.trim() ? item.kind.trim().toLowerCase() : "web";
					return `<a class="app-card__link" href="${escapeText(item.url.trim())}" target="_blank" rel="noopener noreferrer" data-link-kind="${escapeText(kind)}">${renderAppLinkIcon(kind)}<span>${escapeText(item.label.trim())}</span></a>`;
				})
				.join("")}</div>`
		: "";

	return `${mediaHtml}
<div class="app-card__body">
	<div class="app-card__header">
		${iconHtml}
		<div class="app-card__identity">
			${titleHtml}
			${subHtml}
		</div>
	</div>
	${descHtml}
	${linksHtml}
</div>`;
}

export function initLinkPreviews() {
	const dataEl = document.getElementById("crane-link-previews");
	const card = document.getElementById("crane-link-preview");
	const appDialog = document.getElementById("crane-app-dialog");
	const appDialogContent = document.getElementById("crane-app-dialog-content");
	if (!card && !appDialog) return;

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

	const isCoarsePointer = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;

	let hideHoverNow = () => {};

	// Mobile & touch tap-to-open App Card modal for [data-app-preview] items.
	if (appPreviewTargets.length && appDialog instanceof HTMLDialogElement && appDialogContent) {
		const closeAppDialog = () => {
			if (appDialog.open) appDialog.close();
		};

		const openAppDialog = (anchor) => {
			const data = resolvePreviewData(anchor);
			if (!data) return;

			hideHoverNow();
			appDialog.setAttribute("aria-label", data.title ? `${data.title} details` : "App details");
			appDialogContent.innerHTML = renderAppCard(data, anchor);
			appDialogContent.classList.toggle("has-media", Boolean(data.image));
			if (!appDialog.open) {
				appDialog.showModal();
			}
		};

		appDialog.querySelector("[data-close-app-dialog]")?.addEventListener("click", closeAppDialog);
		appDialog.addEventListener("click", (event) => {
			if (event.target === appDialog) closeAppDialog();
		});

		for (const target of appPreviewTargets) {
			let lastPointerType = "";

			target.addEventListener(
				"pointerdown",
				(event) => {
					lastPointerType = event.pointerType || "";
				},
				{ passive: true }
			);

			target.addEventListener("click", (event) => {
				const isTouchInteraction =
					isCoarsePointer() || lastPointerType === "touch" || lastPointerType === "pen";
				lastPointerType = "";

				const isStaticTarget = target.tagName !== "A";
				if (!isTouchInteraction && !isStaticTarget) return;
				if (!isStaticTarget && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)) {
					return;
				}

				event.preventDefault();
				openAppDialog(target);
			});

			if (target.tagName !== "A") {
				target.addEventListener("keydown", (event) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						openAppDialog(target);
					}
				});
			}
		}
	}

	// Disable hover popovers on coarse touch-only pointers to avoid blocking tap navigation on normal links.
	if (!card || isCoarsePointer()) return;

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
		const maxWidth = card.classList.contains("link-preview--app") ? 344 : 336;
		const cardWidth = Math.min(maxWidth, window.innerWidth - margin * 2);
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
		const isAppCard = data.type === "app";
		card.classList.toggle("link-preview--app", isAppCard);

		if (isAppCard) {
			card.innerHTML = renderAppCard(data, anchor);
			return;
		}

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
	</div>
	${titleHtml}
	${descHtml}
	${metaHtml}
</div>`;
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
		clearTimers();
		activeAnchor = null;
		card.classList.remove("is-visible");
		fadeTimer = setTimeout(() => {
			if (!activeAnchor) {
				card.hidden = true;
				card.classList.remove("link-preview--app");
			}
		}, 160);
	};
	hideHoverNow = hideNow;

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
