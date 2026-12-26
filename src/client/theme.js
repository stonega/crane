import { startSnow, stopSnow } from "./snow.js";

// Three-mode theme toggle (snow -> dark -> light -> snow) with flicker-free GPU clip-path
// View Transitions, snowfall effect, and Giscus theme sync.
// Matches Stone's original icon mapping:
//   snow:  ❄️ (click -> dark)
//   dark:  ☀️ (click -> light)
//   light: 🌙 (click -> snow)
const MODE_META = {
	snow: {
		icon: "❄️",
		next: "dark",
		label: "Theme: Snow (click for Dark)",
	},
	dark: {
		icon: "☀️",
		next: "light",
		label: "Theme: Dark (click for Light)",
	},
	light: {
		icon: "🌙",
		next: "snow",
		label: "Theme: Light (click for Snow)",
	},
};

function isValidMode(mode) {
	return mode === "snow" || mode === "dark" || mode === "light";
}

export function initTheme() {
	const toggle = document.querySelector("[data-theme-toggle]");
	const icon = document.querySelector("[data-theme-icon]");

	const syncGiscusTheme = (mode) => {
		const iframe = document.querySelector("iframe.giscus-frame");
		if (!iframe || !iframe.contentWindow) return;
		iframe.contentWindow.postMessage(
			{
				giscus: {
					setConfig: {
						theme: mode === "light" ? "light" : "dark_dimmed",
					},
				},
			},
			"https://giscus.app"
		);
	};

	const getEffectiveMode = () => {
		try {
			const saved = localStorage.getItem("mode");
			if (isValidMode(saved)) return saved;
		} catch {
			// Ignore storage access errors.
		}
		return "snow";
	};

	let currentMode = getEffectiveMode();

	const applyMode = (mode, persist = true) => {
		const resolved = isValidMode(mode) ? mode : "snow";
		const isSnow = resolved === "snow";
		const isDark = resolved === "dark" || isSnow;
		const root = document.documentElement;

		root.classList.toggle("dark", isDark);
		root.classList.toggle("light", !isDark);
		root.classList.toggle("snow", isSnow);
		root.dataset.themeMode = resolved;
		currentMode = resolved;

		if (isSnow) {
			startSnow();
		} else {
			stopSnow();
		}

		const meta = MODE_META[resolved];
		if (icon) {
			icon.textContent = meta.icon;
		}
		if (toggle) {
			toggle.setAttribute("aria-label", meta.label);
			toggle.setAttribute("title", meta.label);
			toggle.setAttribute("data-theme-state", resolved);
			toggle.setAttribute("aria-pressed", String(isDark));
		}
		if (persist) {
			try {
				localStorage.setItem("mode", resolved);
			} catch {
				// Ignore storage quota errors.
			}
		}
		syncGiscusTheme(resolved);
	};

	applyMode(currentMode, false);

	if (!toggle) return;

	toggle.addEventListener("click", () => {
		const rect = toggle.getBoundingClientRect();
		const x = rect.left + rect.width / 2;
		const y = rect.top + rect.height / 2;
		const endRadius = Math.hypot(
			Math.max(x, window.innerWidth - x),
			Math.max(y, window.innerHeight - y)
		);

		const nextMode = MODE_META[currentMode].next;
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

		if (!document.startViewTransition || reducedMotion) {
			applyMode(nextMode, true);
			return;
		}

		document.documentElement.classList.add("theme-transition");
		const transition = document.startViewTransition(() => {
			applyMode(nextMode, true);
		});

		transition.ready
			.then(() => {
				document.documentElement.animate(
					{
						clipPath: [
							`circle(0px at ${x}px ${y}px)`,
							`circle(${endRadius}px at ${x}px ${y}px)`,
						],
					},
					{
						duration: 520,
						easing: "cubic-bezier(0.22, 1, 0.36, 1)",
						pseudoElement: "::view-transition-new(root)",
					}
				);
			})
			.catch(() => {
				// Fallback gracefully if transition is skipped.
			});

		transition.finished.finally(() => {
			document.documentElement.classList.remove("theme-transition");
		});
	});
}
