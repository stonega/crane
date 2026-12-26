import { initAppTree } from "./app-tree.js";
import { initCommandPalette } from "./command-palette.js";
import { initLinkPreviews } from "./link-preview.js";
import { initLushuPlayer } from "./lushu-player.js";
import {
	initCopyButtons,
	initImageCompare,
	initLazyGiscus,
	initLightbox,
	initReadingProgress,
	initTocScrollSpy,
	initWriteFilters,
} from "./post-enhancements.js";
import { initTheme } from "./theme.js";

function initArsenalCannon() {
	const figures = [...document.querySelectorAll(".arsenal-cannon")];
	if (!figures.length) return;

	const MAX_SCALE = 0.46; // 16px * 0.46 = 7.36px (0.46rem cap on wide viewports)

	for (const figure of figures) {
		const art = figure.querySelector(".arsenal-cannon__art");
		if (!art) continue;

		const fit = () => {
			figure.classList.add("is-scaled");
			const available = figure.clientWidth;
			const naturalWidth = Math.max(art.offsetWidth, art.scrollWidth);
			const naturalHeight = Math.max(art.offsetHeight, art.scrollHeight);
			if (!available || !naturalWidth || !naturalHeight) return;

			const scale = Math.min(MAX_SCALE, Math.max(0.1, (available - 1) / naturalWidth));
			figure.style.setProperty("--cannon-scale", scale.toFixed(6));
			figure.style.height = `${Math.ceil(naturalHeight * scale)}px`;
		};

		fit();

		if (typeof ResizeObserver === "function") {
			const ro = new ResizeObserver(fit);
			ro.observe(figure);
		} else {
			window.addEventListener("resize", fit, { passive: true });
		}

		if (document.fonts && document.fonts.ready) {
			document.fonts.ready.then(fit).catch(() => {});
		}
	}
}

function boot() {
	initImageCompare();
	initTheme();
	initAppTree();
	initArsenalCannon();
	initLushuPlayer();
	initLinkPreviews();
	initCopyButtons();
	initReadingProgress();
	initTocScrollSpy();
	initLightbox();
	initWriteFilters();
	initCommandPalette();
	initLazyGiscus();
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
	boot();
}
