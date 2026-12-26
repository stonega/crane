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

function boot() {
	initImageCompare();
	initTheme();
	initAppTree();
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
