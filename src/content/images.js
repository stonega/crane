import { createHash } from "node:crypto";
import { access, copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { siteConfig } from "../config.js";

const OPTIMIZABLE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"]);

async function exists(filePath) {
	try {
		await access(filePath);
		return true;
	} catch {
		return false;
	}
}

export class ImagePipeline {
	constructor({ outDir = siteConfig.paths.outDir, cacheDir = siteConfig.paths.cacheDir } = {}) {
		this.outDir = outDir;
		this.imgOutDir = path.join(outDir, "assets", "img");
		this.imgCacheDir = path.join(cacheDir, "img-build");
		this.remoteCacheDir = path.join(cacheDir, "remote-images");
		this.manifest = new Map();
		this.pending = new Map();
	}

	async init() {
		await mkdir(this.imgOutDir, { recursive: true });
		await mkdir(this.imgCacheDir, { recursive: true });
		await mkdir(this.remoteCacheDir, { recursive: true });
	}

	resolveLocalPath(src, sourceFilePath) {
		if (!src || /^https?:\/\//i.test(src) || src.startsWith("data:")) {
			return null;
		}
		if (src.startsWith("/")) {
			return path.join(siteConfig.paths.publicDir, src.slice(1));
		}
		if (sourceFilePath) {
			return path.resolve(path.dirname(sourceFilePath), src);
		}
		return path.resolve(siteConfig.paths.publicDir, src);
	}

	async processLocalImage(filePath, { maxWidth = 1600, quality = 82 } = {}) {
		const cacheKey = `${filePath}|${maxWidth}|${quality}`;
		if (this.manifest.has(cacheKey)) {
			return this.manifest.get(cacheKey);
		}
		if (this.pending.has(cacheKey)) {
			return this.pending.get(cacheKey);
		}

		const job = this.#processLocalImageImpl(filePath, { maxWidth, quality });
		this.pending.set(cacheKey, job);
		try {
			const result = await job;
			this.manifest.set(cacheKey, result);
			return result;
		} finally {
			this.pending.delete(cacheKey);
		}
	}

	async #processLocalImageImpl(filePath, { maxWidth, quality }) {
		if (!(await exists(filePath))) {
			return null;
		}

		const ext = path.extname(filePath).toLowerCase();
		const fileBuffer = await readFile(filePath);
		const hash = createHash("sha256")
			.update(fileBuffer)
			.update(`${maxWidth}:${quality}`)
			.digest("hex")
			.slice(0, 12);

		if (ext === ".svg" || !OPTIMIZABLE_EXTS.has(ext)) {
			const outName = `${hash}${ext || ".bin"}`;
			const outPath = path.join(this.imgOutDir, outName);
			if (!(await exists(outPath))) {
				await writeFile(outPath, fileBuffer);
			}
			return {
				src: `/assets/img/${outName}`,
				webpSrc: null,
				width: null,
				height: null,
				isSvg: ext === ".svg",
			};
		}

		const metaCachePath = path.join(this.imgCacheDir, `${hash}.json`);
		if (await exists(metaCachePath)) {
			try {
				const cachedMeta = JSON.parse(await readFile(metaCachePath, "utf8"));
				const filesToCopy = [cachedMeta.fallbackFile, cachedMeta.webpFile].filter(Boolean);
				let allPresent = true;
				for (const fileName of filesToCopy) {
					const cachedFile = path.join(this.imgCacheDir, fileName);
					if (!(await exists(cachedFile))) {
						allPresent = false;
						break;
					}
					const targetFile = path.join(this.imgOutDir, fileName);
					if (!(await exists(targetFile))) {
						await copyFile(cachedFile, targetFile);
					}
				}
				if (allPresent) {
					return {
						src: `/assets/img/${cachedMeta.fallbackFile}`,
						webpSrc: cachedMeta.webpFile ? `/assets/img/${cachedMeta.webpFile}` : null,
						width: cachedMeta.width,
						height: cachedMeta.height,
						isSvg: false,
					};
				}
			} catch {
				// Rebuild on corrupted cache entry.
			}
		}

		const isGif = ext === ".gif";
		const image = sharp(fileBuffer, { animated: isGif });
		const metadata = await image.metadata();
		const origWidth = metadata.width || maxWidth;
		const origHeight = metadata.pageHeight || metadata.height || Math.round(origWidth * 0.625);
		const targetWidth = Math.min(origWidth, maxWidth);
		const targetHeight = Math.round((origHeight / origWidth) * targetWidth);

		let fallbackExt = ext === ".jpeg" ? ".jpg" : ext;
		if (fallbackExt === ".avif") fallbackExt = ".jpg";
		const fallbackFile = `${hash}${fallbackExt}`;
		const fallbackCachePath = path.join(this.imgCacheDir, fallbackFile);

		if (isGif) {
			await writeFile(fallbackCachePath, fileBuffer);
		} else {
			let pipeline = sharp(fileBuffer).rotate().resize({
				width: targetWidth,
				withoutEnlargement: true,
			});

			if (fallbackExt === ".png") {
				pipeline = pipeline.png({ compressionLevel: 9, adaptiveFiltering: true });
			} else if (fallbackExt === ".webp") {
				pipeline = pipeline.webp({ quality });
			} else {
				pipeline = pipeline.jpeg({ quality, mozjpeg: true });
			}

			await pipeline.toFile(fallbackCachePath);
		}
		await copyFile(fallbackCachePath, path.join(this.imgOutDir, fallbackFile));

		let webpFile = null;
		if (!isGif && fallbackExt !== ".webp") {
			webpFile = `${hash}.webp`;
			const webpCachePath = path.join(this.imgCacheDir, webpFile);
			await sharp(fileBuffer)
				.rotate()
				.resize({ width: targetWidth, withoutEnlargement: true })
				.webp({ quality })
				.toFile(webpCachePath);
			await copyFile(webpCachePath, path.join(this.imgOutDir, webpFile));
		}

		const metaPayload = {
			fallbackFile,
			webpFile,
			width: targetWidth,
			height: targetHeight,
		};
		await writeFile(metaCachePath, `${JSON.stringify(metaPayload)}\n`);

		return {
			src: `/assets/img/${fallbackFile}`,
			webpSrc: webpFile ? `/assets/img/${webpFile}` : null,
			width: targetWidth,
			height: targetHeight,
			isSvg: false,
		};
	}

	async processRemoteImage(url, { maxWidth = 1600, quality = 80 } = {}) {
		const urlHash = createHash("sha256").update(url).digest("hex").slice(0, 16);
		const urlExt = path.extname(new URL(url).pathname).toLowerCase() || ".jpg";
		const safeExt = OPTIMIZABLE_EXTS.has(urlExt) ? urlExt : ".jpg";
		const cachedRemotePath = path.join(this.remoteCacheDir, `${urlHash}${safeExt}`);

		if (!(await exists(cachedRemotePath))) {
			try {
				const controller = new AbortController();
				const timer = setTimeout(() => controller.abort(), 10000);
				const response = await fetch(url, {
					signal: controller.signal,
					headers: { "User-Agent": "Crane-SSG/1.0 (+https://stonegate.me)" },
				});
				clearTimeout(timer);
				if (!response.ok) {
					throw new Error(`HTTP ${response.status}`);
				}
				const arrayBuf = await response.arrayBuffer();
				await writeFile(cachedRemotePath, Buffer.from(arrayBuf));
			} catch (error) {
				// Fallback to original remote URL if offline or unreachable.
				return {
					src: url,
					webpSrc: null,
					width: null,
					height: null,
					isRemoteFallback: true,
					error: error.message,
				};
			}
		}

		const fileStat = await stat(cachedRemotePath);
		if (fileStat.size === 0) {
			return { src: url, webpSrc: null, width: null, height: null, isRemoteFallback: true };
		}

		return this.processLocalImage(cachedRemotePath, { maxWidth, quality });
	}
}
