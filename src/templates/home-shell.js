import { escapeAttr } from "../utils/html.js";
import { renderSiteChrome } from "./chrome.js";

const DUOTONE_FILTERS_SVG = `<svg class="visually-hidden" aria-hidden="true" focusable="false">
	<defs>
		<filter id="crane-duotone-light" color-interpolation-filters="sRGB">
			<feColorMatrix type="saturate" values="0"/>
			<feComponentTransfer>
				<feFuncR type="table" tableValues="0.09 0.42 0.91"/>
				<feFuncG type="table" tableValues="0.28 0.61 0.90"/>
				<feFuncB type="table" tableValues="0.32 0.61 0.84"/>
			</feComponentTransfer>
		</filter>
		<filter id="crane-duotone-dark" color-interpolation-filters="sRGB">
			<feColorMatrix type="saturate" values="0"/>
			<feComponentTransfer>
				<feFuncR type="table" tableValues="0.03 0.09 0.34"/>
				<feFuncG type="table" tableValues="0.10 0.26 0.64"/>
				<feFuncB type="table" tableValues="0.12 0.30 0.69"/>
			</feComponentTransfer>
		</filter>
	</defs>
</svg>`;

export function renderHomeShell({ content, currentUrl = "/", gallery = null, galleryIndex = 0 }) {
	const photos = gallery?.photos || [];
	const activeIndex = photos.length > 0 ? Math.min(Math.max(0, galleryIndex), photos.length - 1) : 0;
	const activePhoto = photos[activeIndex] || null;

	const galleryHtml = activePhoto
		? `${DUOTONE_FILTERS_SVG}
	<aside class="home-page__gallery" aria-label="Photo backdrop">
		<div class="home-page__gallery-sticky">
			<figure class="photo-gallery__item" data-gallery-active="${activeIndex}">
				${
					activePhoto.webpSrc
						? `<picture><source type="image/webp" srcset="${escapeAttr(activePhoto.webpSrc)}"><img class="photo-gallery__image" src="${escapeAttr(activePhoto.src)}" alt="${escapeAttr(activePhoto.alt)}"${activePhoto.width ? ` width="${activePhoto.width}"` : ""}${activePhoto.height ? ` height="${activePhoto.height}"` : ""} loading="eager" decoding="async"></picture>`
						: `<img class="photo-gallery__image" src="${escapeAttr(activePhoto.src)}" alt="${escapeAttr(activePhoto.alt)}"${activePhoto.width ? ` width="${activePhoto.width}"` : ""}${activePhoto.height ? ` height="${activePhoto.height}"` : ""} loading="eager" decoding="async">`
				}
				<div class="photo-gallery__tint" aria-hidden="true"></div>
				<div class="photo-gallery__grain" aria-hidden="true"></div>
			</figure>
		</div>
	</aside>`
		: "";

	return `<section class="home-page">
	<div class="home-page__content">
		${content}
		${renderSiteChrome(currentUrl)}
	</div>
	${galleryHtml}
</section>`;
}
