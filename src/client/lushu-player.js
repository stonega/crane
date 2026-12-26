const LAST_EP_STORAGE_KEY = "crane-lushu-last-ep";
const PLAYBACK_RATES = [1, 1.25, 1.5, 2];

function formatTime(seconds) {
	const total = Math.max(0, Math.floor(Number(seconds) || 0));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n) => String(n).padStart(2, "0");
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function readLastEpisodeNumber() {
	try {
		const raw = sessionStorage.getItem(LAST_EP_STORAGE_KEY);
		const num = Number(raw);
		return Number.isFinite(num) ? num : null;
	} catch {
		return null;
	}
}

function writeLastEpisodeNumber(num) {
	try {
		sessionStorage.setItem(LAST_EP_STORAGE_KEY, String(num));
	} catch {
		// Ignore storage restrictions.
	}
}

function pickRandomIndex(episodes, excludeNumber) {
	if (episodes.length <= 1) return 0;
	const candidates = [];
	for (let i = 0; i < episodes.length; i++) {
		if (episodes[i].n !== excludeNumber) {
			candidates.push(i);
		}
	}
	const pool = candidates.length > 0 ? candidates : episodes.map((_, i) => i);
	return pool[Math.floor(Math.random() * pool.length)];
}

export function initLushuPlayer() {
	const root = document.querySelector("[data-lushu-player]");
	if (!root) return;

	const dataScript = root.querySelector("[data-lushu-data]");
	const audio = root.querySelector("[data-lushu-audio]");
	const epEl = root.querySelector("[data-lushu-ep]");
	const dateEl = root.querySelector("[data-lushu-date]");
	const titleEl = root.querySelector("[data-lushu-title]");
	const seekEl = root.querySelector("[data-lushu-seek]");
	const currentEl = root.querySelector("[data-lushu-current]");
	const durationEl = root.querySelector("[data-lushu-duration]");
	const statusEl = root.querySelector("[data-lushu-status]");
	const rateBtn = root.querySelector("[data-lushu-rate]");
	const shuffleBtn = root.querySelector("[data-lushu-shuffle]");
	const playBtn = root.querySelector(".lushu-player__play");
	const toggleBtns = [...root.querySelectorAll("[data-lushu-toggle]")];

	if (!dataScript || !audio || !seekEl) return;

	let payload;
	try {
		payload = JSON.parse(dataScript.textContent || "{}");
	} catch {
		return;
	}

	const episodes = Array.isArray(payload.episodes) ? payload.episodes : [];
	if (!episodes.length) return;

	const baseUrl = payload.baseUrl || "";
	const fallbackBaseUrl = payload.fallbackBaseUrl || "";
	const coverUrl = payload.cover || "/img/lushu-cover.webp";

	let currentIndex = -1;
	let rateIndex = 0;
	let isSeeking = false;
	let pendingSeek = null;
	let usedFallback = false;
	let loadToken = 0;

	const setState = (state) => {
		root.dataset.state = state;
		const isPlaying = state === "playing" || state === "loading";
		if (playBtn) {
			playBtn.setAttribute("aria-pressed", String(isPlaying));
			playBtn.setAttribute("aria-label", isPlaying ? "暂停" : "播放");
		}
	};

	const setStatus = (text) => {
		if (statusEl) statusEl.textContent = text;
	};

	const setProgressVisual = (current, total) => {
		const ratio = total > 0 ? Math.min(1, Math.max(0, current / total)) : 0;
		seekEl.style.setProperty("--progress", `${(ratio * 100).toFixed(2)}%`);
	};

	const getAudioUrl = (ep, fallback = false) => {
		if (fallback && ep.x && fallbackBaseUrl) {
			return `${fallbackBaseUrl}${ep.x}`;
		}
		return `${baseUrl}${ep.f}`;
	};

	const updateMediaSession = (ep) => {
		if (!("mediaSession" in navigator)) return;
		try {
			const absoluteCover = new URL(coverUrl, window.location.origin).href;
			navigator.mediaSession.metadata = new MediaMetadata({
				title: `EP.${ep.n} ${ep.t}`,
				artist: "路书",
				album: "路书 · On the Road",
				artwork: [{ src: absoluteCover, sizes: "240x240", type: "image/webp" }],
			});
		} catch {
			// Ignore MediaMetadata errors on older browsers.
		}
	};

	const loadEpisode = (index, { autoplay = false } = {}) => {
		const ep = episodes[index];
		if (!ep) return;

		currentIndex = index;
		usedFallback = false;
		pendingSeek = null;
		loadToken += 1;
		const token = loadToken;

		writeLastEpisodeNumber(ep.n);

		if (epEl) epEl.textContent = `EP.${ep.n}`;
		if (dateEl) {
			dateEl.textContent = ep.d || "";
			dateEl.setAttribute("datetime", ep.d || "");
		}
		if (titleEl) titleEl.textContent = ep.t || "";

		const knownDuration = Math.max(1, Number(ep.s) || 0);
		seekEl.max = String(knownDuration);
		seekEl.value = "0";
		setProgressVisual(0, knownDuration);
		if (currentEl) currentEl.textContent = "00:00";
		if (durationEl) durationEl.textContent = formatTime(knownDuration);

		setStatus("");
		audio.pause();
		audio.src = getAudioUrl(ep, false);
		audio.playbackRate = PLAYBACK_RATES[rateIndex];
		updateMediaSession(ep);

		if (autoplay) {
			startPlayback(token);
		} else {
			setState("idle");
		}
	};

	const startPlayback = (token = loadToken) => {
		setState("loading");
		setStatus("正在缓冲…");
		audio.playbackRate = PLAYBACK_RATES[rateIndex];

		const promise = audio.play();
		if (promise && typeof promise.then === "function") {
			promise.catch((err) => {
				if (token !== loadToken) return;
				if (err?.name === "AbortError") return;
				if (err?.name === "NotAllowedError") {
					setState("idle");
					setStatus("");
					return;
				}
				// Let the audio error handler try fallback if available.
				if (!audio.error) {
					setState("error");
					setStatus("无法播放，试试换一期");
				}
			});
		}
	};

	const togglePlayback = () => {
		if (root.dataset.state === "playing" || root.dataset.state === "loading") {
			audio.pause();
			setState("paused");
			setStatus("");
			return;
		}
		startPlayback();
	};

	const shuffleEpisode = ({ forceAutoplay = null } = {}) => {
		const currentEp = episodes[currentIndex];
		const shouldPlay =
			forceAutoplay !== null
				? forceAutoplay
				: root.dataset.state === "playing" || root.dataset.state === "loading";
		const nextIndex = pickRandomIndex(episodes, currentEp?.n ?? null);

		if (shuffleBtn) {
			shuffleBtn.classList.remove("is-rolling");
			void shuffleBtn.offsetWidth;
			shuffleBtn.classList.add("is-rolling");
		}

		loadEpisode(nextIndex, { autoplay: shouldPlay });
	};

	// Wire UI events
	for (const btn of toggleBtns) {
		btn.addEventListener("click", togglePlayback);
	}

	if (shuffleBtn) {
		shuffleBtn.addEventListener("click", () => shuffleEpisode());
	}

	if (rateBtn) {
		rateBtn.addEventListener("click", () => {
			rateIndex = (rateIndex + 1) % PLAYBACK_RATES.length;
			const rate = PLAYBACK_RATES[rateIndex];
			audio.playbackRate = rate;
			rateBtn.textContent = `${rate}×`;
		});
	}

	seekEl.addEventListener("input", () => {
		isSeeking = true;
		const target = Number(seekEl.value) || 0;
		const max = Number(seekEl.max) || 1;
		if (currentEl) currentEl.textContent = formatTime(target);
		setProgressVisual(target, max);
	});

	seekEl.addEventListener("change", () => {
		const target = Number(seekEl.value) || 0;
		isSeeking = false;
		if (audio.readyState >= 1 && Number.isFinite(audio.duration)) {
			audio.currentTime = Math.min(target, audio.duration);
		} else {
			pendingSeek = target;
			startPlayback();
		}
	});

	// Wire Audio events
	audio.addEventListener("loadedmetadata", () => {
		if (Number.isFinite(audio.duration) && audio.duration > 0) {
			seekEl.max = String(Math.floor(audio.duration));
			if (durationEl) durationEl.textContent = formatTime(audio.duration);
		}
		if (pendingSeek !== null && Number.isFinite(audio.duration)) {
			audio.currentTime = Math.min(pendingSeek, audio.duration);
			pendingSeek = null;
		}
	});

	audio.addEventListener("playing", () => {
		setState("playing");
		setStatus("");
	});

	audio.addEventListener("waiting", () => {
		if (!audio.paused) {
			setState("loading");
			setStatus("缓冲中…");
		}
	});

	audio.addEventListener("pause", () => {
		if (!audio.ended && root.dataset.state !== "error" && root.dataset.state !== "idle") {
			setState("paused");
			setStatus("");
		}
	});

	audio.addEventListener("timeupdate", () => {
		if (isSeeking) return;
		const current = audio.currentTime || 0;
		const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(seekEl.max) || 1;
		seekEl.value = String(Math.floor(current));
		if (currentEl) currentEl.textContent = formatTime(current);
		setProgressVisual(current, total);
	});

	audio.addEventListener("ended", () => {
		shuffleEpisode({ forceAutoplay: true });
	});

	audio.addEventListener("error", () => {
		const ep = episodes[currentIndex];
		if (ep && !usedFallback && ep.x && fallbackBaseUrl) {
			usedFallback = true;
			const token = loadToken;
			audio.src = getAudioUrl(ep, true);
			startPlayback(token);
			return;
		}
		setState("error");
		setStatus("音频加载失败，点「换一期」试试");
	});

	if ("mediaSession" in navigator) {
		try {
			navigator.mediaSession.setActionHandler("play", () => startPlayback());
			navigator.mediaSession.setActionHandler("pause", () => {
				audio.pause();
				setState("paused");
			});
			navigator.mediaSession.setActionHandler("nexttrack", () => shuffleEpisode({ forceAutoplay: true }));
		} catch {
			// Ignore unsupported MediaSession actions.
		}
	}

	// Pick a fresh random episode every time the home page opens.
	const initialIndex = pickRandomIndex(episodes, readLastEpisodeNumber());
	loadEpisode(initialIndex, { autoplay: false });
}
