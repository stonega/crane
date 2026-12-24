// Theme toggle with View Transitions circular reveal + Giscus theme sync
export function initTheme() {
	const toggle = document.querySelector("[data-theme-toggle]");
	const icon = document.querySelector("[data-theme-icon]");
	const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

	const syncGiscusTheme = (mode) => {
		const iframe = document.querySelector("iframe.giscus-frame");
		if (!iframe || !iframe.contentWindow) return;
		iframe.contentWindow.postMessage(
			{
				giscus: {
					setConfig: {
						theme: mode === "dark" ? "dark_dimmed" : "light",
					},
				},
			},
			"https://giscus.app"
		);
	};

	const getEffectiveMode = () => {
		const saved = localStorage.getItem("mode");
		const normalized = saved === "snow" ? "dark" : saved;
		if (normalized === "dark" || normalized === "light") return normalized;
		return darkQuery.matches ? "dark" : "light";
	};

	const applyMode = (mode, persist = true) => {
		const isDark = mode === "dark";
		document.documentElement.classList.toggle("dark", isDark);
		document.documentElement.classList.toggle("light", !isDark);

		if (icon) {
			icon.textContent = isDark ? "☀️" : "🌙";
		}
		if (toggle) {
			toggle.setAttribute("aria-pressed", String(isDark));
		}
		if (persist) {
			try {
				localStorage.setItem("mode", mode);
			} catch {
				// Ignore storage quota errors.
			}
		}
		syncGiscusTheme(mode);
	};

	applyMode(getEffectiveMode(), false);

	darkQuery.addEventListener("change", (event) => {
		const saved = localStorage.getItem("mode");
		if (!saved) {
			applyMode(event.matches ? "dark" : "light", false);
		}
	});

	if (!toggle) return;

	toggle.addEventListener("click", () => {
		const rect = toggle.getBoundingClientRect();
		document.documentElement.style.setProperty("--mask-x", `${rect.left + rect.width / 2}px`);
		document.documentElement.style.setProperty("--mask-y", `${rect.top + rect.height / 2}px`);

		const nextMode = document.documentElement.classList.contains("dark") ? "light" : "dark";
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

		if (!document.startViewTransition || reducedMotion) {
			applyMode(nextMode, true);
			return;
		}

		document.documentElement.classList.add("theme-transition");
		const transition = document.startViewTransition(() => {
			applyMode(nextMode, true);
		});
		transition.finished.finally(() => {
			document.documentElement.classList.remove("theme-transition");
		});
	});
}
