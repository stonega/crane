import { readFile } from "node:fs/promises";
import path from "node:path";
import { siteConfig } from "../config.js";

const cachePath = path.join(siteConfig.paths.cacheDir, "home-gallery.json");
const dataPath = path.join(siteConfig.paths.dataDir, "home-gallery.json");
const defaultBaseUrl = "https://pub-68d4e56b495346c097026e9087c01342.r2.dev";

function splitList(value = "") {
	return value
		.split(/[\n,]/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function joinUrl(...parts) {
	return parts
		.filter(Boolean)
		.map((part, index) => (index === 0 ? part.replace(/\/+$/, "") : part.replace(/^\/+|\/+$/g, "")))
		.join("/");
}

function labelFromPath(filePath, index) {
	const raw = filePath.split("/").pop()?.replace(/\.[^.]+$/, "") || `photo-${index + 1}`;
	return raw.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim() || `Gallery photo ${index + 1}`;
}

function normalizePhoto(photo, index, baseUrl, prefix) {
	if (typeof photo === "string") {
		return {
			src: joinUrl(baseUrl, prefix, photo),
			alt: labelFromPath(photo, index),
		};
	}
	if (!photo || typeof photo !== "object") {
		return null;
	}
	const rawSrc = photo.src || photo.path || photo.key || "";
	const src = rawSrc.startsWith("http") ? rawSrc : joinUrl(baseUrl, prefix, rawSrc);
	if (!src) return null;
	return {
		src,
		alt: photo.alt || labelFromPath(rawSrc, index),
	};
}

export async function loadGallery(imagePipeline) {
	let rawPhotos = [];

	for (const candidatePath of [cachePath, dataPath]) {
		try {
			const cached = await readFile(candidatePath, "utf8");
			const parsed = JSON.parse(cached);
			if (Array.isArray(parsed.photos) && parsed.photos.length) {
				rawPhotos = parsed.photos;
				break;
			}
		} catch {
			// Try next fallback source.
		}
	}

	if (!rawPhotos.length) {
		const baseUrl = process.env.CLOUDFLARE_IMAGE_BUCKET_URL || defaultBaseUrl;
		const prefix = process.env.CLOUDFLARE_IMAGE_BUCKET_PREFIX || "";
		const manifestUrl = process.env.CLOUDFLARE_IMAGE_BUCKET_MANIFEST_URL || "";
		let sourcePhotos = splitList(process.env.CLOUDFLARE_IMAGE_BUCKET_IMAGES || "");

		if (manifestUrl) {
			try {
				const response = await fetch(manifestUrl);
				if (response.ok) {
					const manifest = await response.json();
					sourcePhotos = Array.isArray(manifest) ? manifest : manifest.photos || manifest.images || [];
				}
			} catch {
				// Ignore manifest failure when offline.
			}
		}

		rawPhotos = sourcePhotos.map((photo, index) => normalizePhoto(photo, index, baseUrl, prefix)).filter(Boolean);
	}

	const photos = [];
	for (const photo of rawPhotos) {
		const processed = await imagePipeline.processRemoteImage(photo.src, { maxWidth: 1600, quality: 78 });
		photos.push({
			src: processed?.src || photo.src,
			webpSrc: processed?.webpSrc || null,
			width: processed?.width || null,
			height: processed?.height || null,
			alt: photo.alt,
		});
	}

	return { photos };
}
