// Article reading progress, TOC scroll-spy, copy buttons, image lightbox, image-compare, write filters, lazy Giscus

function copyToClipboard(text) {
	if (navigator.clipboard?.writeText) {
		return navigator.clipboard.writeText(text);
	}
	const textarea = document.createElement("textarea");
	textarea.value = text;
	textarea.style.position = "fixed";
	textarea.style.opacity = "0";
	document.body.appendChild(textarea);
	textarea.select();
	document.execCommand("copy");
	textarea.remove();
	return Promise.resolve();
}

export function initCopyButtons() {
	document.querySelectorAll("[data-copy-code]").forEach((button) => {
		button.addEventListener("click", async () => {
			const block = button.closest(".code-block");
			const codeEl = block?.querySelector("pre code");
			if (!codeEl) return;

			const label = button.querySelector(".code-block__copy-label") || button;
			try {
				await copyToClipboard(codeEl.innerText);
				label.textContent = "Copied!";
				button.classList.add("is-copied");
				setTimeout(() => {
					label.textContent = "Copy";
					button.classList.remove("is-copied");
				}, 1800);
			} catch {
				label.textContent = "Failed";
			}
		});
	});

	document.querySelectorAll("[data-copy-text]").forEach((button) => {
		button.addEventListener("click", async () => {
			const text = button.getAttribute("data-copy-text");
			if (!text) return;
			const original = button.textContent;
			try {
				await copyToClipboard(text);
				button.textContent = "Copied!";
				button.classList.add("is-copied");
				setTimeout(() => {
					button.textContent = original;
					button.classList.remove("is-copied");
				}, 1800);
			} catch {
				button.textContent = "Failed";
			}
		});
	});
}

export function initReadingProgress() {
	const bar = document.querySelector("[data-reading-progress]");
	const backToTop = document.querySelector("[data-back-to-top]");
	if (!bar && !backToTop) return;

	let ticking = false;
	const update = () => {
		ticking = false;
		const doc = document.documentElement;
		const scrollTop = window.scrollY || doc.scrollTop;
		const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
		const progress = Math.min(1, Math.max(0, scrollTop / scrollable));

		if (bar) {
			bar.style.transform = `scaleX(${progress})`;
		}
		if (backToTop) {
			backToTop.hidden = scrollTop < 480;
		}
	};

	window.addEventListener(
		"scroll",
		() => {
			if (!ticking) {
				ticking = true;
				requestAnimationFrame(update);
			}
		},
		{ passive: true }
	);
	update();

	backToTop?.addEventListener("click", () => {
		window.scrollTo({ top: 0, behavior: "smooth" });
	});
}

export function initTocScrollSpy() {
	const tocLinks = [...document.querySelectorAll("[data-toc-link]")];
	if (!tocLinks.length) return;

	const headings = tocLinks
		.map((link) => document.getElementById(link.getAttribute("data-toc-link")))
		.filter(Boolean);
	if (!headings.length) return;

	const setActive = (id) => {
		for (const link of tocLinks) {
			link.classList.toggle("is-active", link.getAttribute("data-toc-link") === id);
		}
	};

	const observer = new IntersectionObserver(
		(entries) => {
			const visible = entries.filter((entry) => entry.isIntersecting);
			if (visible.length) {
				setActive(visible[0].target.id);
			}
		},
		{
			rootMargin: "-10% 0px -75% 0px",
			threshold: 0,
		}
	);

	headings.forEach((heading) => observer.observe(heading));
}

export function initLightbox() {
	const dialog = document.getElementById("crane-lightbox");
	if (!(dialog instanceof HTMLDialogElement)) return;

	const imgEl = dialog.querySelector(".lightbox-dialog__image");
	const captionEl = dialog.querySelector(".lightbox-dialog__caption");
	const closeBtn = dialog.querySelector("[data-close-lightbox]");

	const close = () => {
		if (dialog.open) dialog.close();
	};

	closeBtn?.addEventListener("click", close);
	dialog.addEventListener("click", (event) => {
		if (event.target === dialog) close();
	});

	document.querySelectorAll('img[data-lightbox="true"]').forEach((img) => {
		img.addEventListener("click", () => {
			const src = img.currentSrc || img.src;
			if (!src || !imgEl) return;
			imgEl.src = src;
			imgEl.alt = img.alt || "";
			if (captionEl) {
				captionEl.textContent = img.alt || "";
				captionEl.hidden = !img.alt;
			}
			dialog.showModal();
		});
	});
}

export function initImageCompare() {
	if (customElements.get("image-compare")) return;

	customElements.define(
		"image-compare",
		class ImageCompareElement extends HTMLElement {
			connectedCallback() {
				if (this.dataset.initialized) return;
				this.dataset.initialized = "true";

				const initialValue = Number.parseFloat(this.getAttribute("value") || "50");
				const value = Number.isFinite(initialValue) ? Math.min(100, Math.max(0, initialValue)) : 50;
				const beforeLabel = this.getAttribute("before-label") || "";
				const afterLabel = this.getAttribute("after-label") || "";

				this.style.setProperty("--position", `${value}%`);

				const divider = document.createElement("div");
				divider.className = "ic-divider";
				divider.setAttribute("aria-hidden", "true");

				const handle = document.createElement("div");
				handle.className = "ic-handle";
				handle.setAttribute("aria-hidden", "true");
				handle.textContent = "⇄";

				const range = document.createElement("input");
				range.type = "range";
				range.min = "0";
				range.max = "100";
				range.value = String(value);
				range.className = "ic-range";
				range.setAttribute("aria-label", "Image comparison slider");

				range.addEventListener("input", () => {
					this.style.setProperty("--position", `${range.value}%`);
				});

				this.append(divider, handle, range);

				if (beforeLabel) {
					const el = document.createElement("span");
					el.className = "ic-label ic-label--before";
					el.textContent = beforeLabel;
					this.append(el);
				}
				if (afterLabel) {
					const el = document.createElement("span");
					el.className = "ic-label ic-label--after";
					el.textContent = afterLabel;
					this.append(el);
				}
			}
		}
	);
}

export function initWriteFilters() {
	const container = document.querySelector("[data-write-filters]");
	if (!container) return;

	const buttons = [...container.querySelectorAll("[data-filter-tag]")];
	const items = [...document.querySelectorAll("[data-post-tags]")];
	const groups = [...document.querySelectorAll("[data-year-group]")];
	const emptyMsg = document.querySelector("[data-empty-filter]");

	const applyFilter = (tag) => {
		buttons.forEach((btn) => btn.classList.toggle("is-active", btn.getAttribute("data-filter-tag") === tag));

		let visibleCount = 0;
		for (const item of items) {
			const tags = (item.getAttribute("data-post-tags") || "").split(",").filter(Boolean);
			const match = tag === "all" || tags.includes(tag);
			item.hidden = !match;
			if (match) visibleCount++;
		}

		for (const group of groups) {
			const anyVisible = [...group.querySelectorAll("[data-post-tags]")].some((el) => !el.hidden);
			group.hidden = !anyVisible;
		}

		if (emptyMsg) {
			emptyMsg.hidden = visibleCount > 0;
		}
	};

	buttons.forEach((btn) => {
		btn.addEventListener("click", () => {
			applyFilter(btn.getAttribute("data-filter-tag") || "all");
		});
	});
}

export function initLazyGiscus() {
	const host = document.querySelector("[data-giscus]");
	if (!host) return;

	const load = () => {
		if (host.dataset.loaded) return;
		host.dataset.loaded = "true";

		const script = document.createElement("script");
		script.src = "https://giscus.app/client.js";
		script.async = true;
		script.crossOrigin = "anonymous";
		script.setAttribute("data-repo", host.dataset.repo || "");
		script.setAttribute("data-repo-id", host.dataset.repoId || "");
		script.setAttribute("data-category", host.dataset.category || "General");
		script.setAttribute("data-category-id", host.dataset.categoryId || "");
		script.setAttribute("data-mapping", host.dataset.mapping || "pathname");
		script.setAttribute("data-strict", "0");
		script.setAttribute("data-reactions-enabled", "1");
		script.setAttribute("data-emit-metadata", "0");
		script.setAttribute("data-input-position", "bottom");
		script.setAttribute(
			"data-theme",
			document.documentElement.classList.contains("dark") ? "dark_dimmed" : "light"
		);
		script.setAttribute("data-lang", host.dataset.lang || "zh-CN");
		host.appendChild(script);
	};

	const observer = new IntersectionObserver(
		(entries) => {
			if (entries.some((e) => e.isIntersecting)) {
				observer.disconnect();
				load();
			}
		},
		{ rootMargin: "320px 0px" }
	);
	observer.observe(host);
}
