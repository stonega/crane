// Subtle multi-layer Canvas 2D snowfall for the Snow theme.
// Pauses automatically when the tab is hidden and respects prefers-reduced-motion.

const LAYERS = [
	// Far: fine drifting snow dust
	{
		weight: 0.48,
		radius: [0.9, 1.8],
		opacity: [0.16, 0.32],
		speedY: [14, 26],
		windFactor: 0.45,
		swayAmp: [4, 10],
		swayFreq: [0.35, 0.7],
		crystalChance: 0,
	},
	// Mid: gentle falling flakes
	{
		weight: 0.37,
		radius: [1.8, 3.1],
		opacity: [0.26, 0.46],
		speedY: [26, 44],
		windFactor: 0.85,
		swayAmp: [8, 18],
		swayFreq: [0.45, 0.85],
		crystalChance: 0.25,
	},
	// Near: occasional crisp crystalline flakes
	{
		weight: 0.15,
		radius: [3.0, 4.6],
		opacity: [0.34, 0.56],
		speedY: [42, 66],
		windFactor: 1.25,
		swayAmp: [12, 24],
		swayFreq: [0.55, 1.0],
		crystalChance: 0.75,
	},
];

const WIND_SPEED_X = 14; // px/sec gentle cross-breeze

let active = false;
let canvas = null;
let ctx = null;
let flakes = [];
let rafId = null;
let lastTime = 0;
let elapsed = 0;
let width = 0;
let height = 0;
let dpr = 1;
let resizeTimer = null;
let reducedMotionQuery = null;

function rand(min, max) {
	return min + Math.random() * (max - min);
}

function pickLayer() {
	const roll = Math.random();
	let acc = 0;
	for (let i = 0; i < LAYERS.length; i++) {
		acc += LAYERS[i].weight;
		if (roll <= acc) return LAYERS[i];
	}
	return LAYERS[LAYERS.length - 1];
}

function targetFlakeCount(w, h) {
	return Math.max(38, Math.min(115, Math.round((w * h) / 14500)));
}

function createFlake(initialSpread = false) {
	const layer = pickLayer();
	const radius = rand(layer.radius[0], layer.radius[1]);
	const isCrystal = Math.random() < layer.crystalChance;
	return {
		x: rand(-24, width + 24),
		y: initialSpread ? rand(0, height) : rand(-40, -6),
		radius,
		opacity: rand(layer.opacity[0], layer.opacity[1]),
		speedY: rand(layer.speedY[0], layer.speedY[1]),
		windFactor: layer.windFactor,
		driftX: rand(-6, 6),
		swayAmp: rand(layer.swayAmp[0], layer.swayAmp[1]),
		swayFreq: rand(layer.swayFreq[0], layer.swayFreq[1]),
		phase: rand(0, Math.PI * 2),
		rotation: rand(0, Math.PI * 2),
		rotationSpeed: rand(-0.65, 0.65),
		isCrystal,
		tint: Math.random() < 0.35 ? "214, 238, 255" : "245, 250, 255",
	};
}

function drawCrystal(context, radius) {
	context.beginPath();
	for (let i = 0; i < 6; i++) {
		const angle = (i * Math.PI) / 3;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		context.moveTo(0, 0);
		context.lineTo(cos * radius, sin * radius);

		const branch = radius * 0.56;
		const tip = radius * 0.32;
		const left = angle - 0.55;
		const right = angle + 0.55;
		context.moveTo(cos * branch, sin * branch);
		context.lineTo(cos * branch + Math.cos(left) * tip, sin * branch + Math.sin(left) * tip);
		context.moveTo(cos * branch, sin * branch);
		context.lineTo(cos * branch + Math.cos(right) * tip, sin * branch + Math.sin(right) * tip);
	}
	context.stroke();
}

function renderFrame() {
	if (!ctx) return;
	ctx.clearRect(0, 0, width, height);

	for (let i = 0; i < flakes.length; i++) {
		const f = flakes[i];
		const drawX = f.x + Math.sin(elapsed * f.swayFreq + f.phase) * f.swayAmp;

		if (f.isCrystal) {
			ctx.save();
			ctx.translate(drawX, f.y);
			ctx.rotate(f.rotation);
			ctx.strokeStyle = `rgba(${f.tint}, ${f.opacity})`;
			ctx.lineWidth = Math.max(0.75, f.radius * 0.2);
			ctx.lineCap = "round";
			drawCrystal(ctx, f.radius * 1.15);
			ctx.restore();
		} else {
			ctx.beginPath();
			ctx.arc(drawX, f.y, f.radius, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(${f.tint}, ${f.opacity})`;
			ctx.fill();
		}
	}
}

function step(now) {
	if (!active) return;

	if (!lastTime) {
		lastTime = now;
	}
	const dt = Math.min((now - lastTime) / 1000, 0.05);
	lastTime = now;
	elapsed += dt;

	const margin = 36;
	for (let i = 0; i < flakes.length; i++) {
		const f = flakes[i];
		f.x += (WIND_SPEED_X * f.windFactor + f.driftX) * dt;
		f.y += f.speedY * dt;
		f.rotation += f.rotationSpeed * dt;

		if (f.y > height + margin) {
			f.y = rand(-28, -6);
			f.x = rand(-margin, width + margin);
		}
		if (f.x > width + margin) {
			f.x = -margin;
		} else if (f.x < -margin) {
			f.x = width + margin;
		}
	}

	renderFrame();
	rafId = window.requestAnimationFrame(step);
}

function pauseLoop() {
	if (rafId !== null) {
		window.cancelAnimationFrame(rafId);
		rafId = null;
	}
	lastTime = 0;
}

function isReducedMotion() {
	return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
}

function syncAnimationState() {
	if (!active) return;

	if (document.hidden) {
		pauseLoop();
		return;
	}

	if (isReducedMotion()) {
		pauseLoop();
		renderFrame();
		return;
	}

	if (rafId === null) {
		lastTime = 0;
		rafId = window.requestAnimationFrame(step);
	}
}

function resizeCanvas() {
	if (!canvas || !ctx) return;

	const prevWidth = width || window.innerWidth;
	const prevHeight = height || window.innerHeight;
	width = window.innerWidth;
	height = window.innerHeight;
	dpr = Math.min(window.devicePixelRatio || 1, 2);

	canvas.width = Math.max(1, Math.floor(width * dpr));
	canvas.height = Math.max(1, Math.floor(height * dpr));
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

	if (flakes.length === 0) {
		const count = targetFlakeCount(width, height);
		flakes = Array.from({ length: count }, () => createFlake(true));
	} else {
		const scaleX = prevWidth > 0 ? width / prevWidth : 1;
		const scaleY = prevHeight > 0 ? height / prevHeight : 1;
		for (const flake of flakes) {
			flake.x *= scaleX;
			flake.y *= scaleY;
		}

		const desired = targetFlakeCount(width, height);
		while (flakes.length < desired) {
			flakes.push(createFlake(true));
		}
		if (flakes.length > desired) {
			flakes.length = desired;
		}
	}

	renderFrame();
}

function onVisibilityChange() {
	syncAnimationState();
}

function onResize() {
	if (resizeTimer) window.clearTimeout(resizeTimer);
	resizeTimer = window.setTimeout(() => {
		resizeTimer = null;
		resizeCanvas();
	}, 120);
}

function onReducedMotionChange() {
	syncAnimationState();
}

export function startSnow() {
	if (active) return;
	if (typeof document === "undefined" || !document.body) return;

	active = true;
	elapsed = 0;
	lastTime = 0;

	canvas = document.createElement("canvas");
	canvas.className = "snow-canvas";
	canvas.setAttribute("aria-hidden", "true");
	ctx = canvas.getContext("2d");

	if (!ctx) {
		active = false;
		canvas = null;
		return;
	}

	document.body.appendChild(canvas);

	reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
	resizeCanvas();

	document.addEventListener("visibilitychange", onVisibilityChange);
	window.addEventListener("resize", onResize, { passive: true });
	reducedMotionQuery.addEventListener("change", onReducedMotionChange);

	syncAnimationState();
}

export function stopSnow() {
	if (!active) return;
	active = false;

	pauseLoop();

	if (resizeTimer) {
		window.clearTimeout(resizeTimer);
		resizeTimer = null;
	}

	document.removeEventListener("visibilitychange", onVisibilityChange);
	window.removeEventListener("resize", onResize);
	if (reducedMotionQuery) {
		reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
		reducedMotionQuery = null;
	}

	if (canvas && canvas.parentNode) {
		canvas.parentNode.removeChild(canvas);
	}
	canvas = null;
	ctx = null;
	flakes = [];
}
