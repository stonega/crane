import { escapeAttr } from "../utils/html.js";
import { renderSiteChrome } from "./chrome.js";

export function renderHomeShell({ content, currentUrl = "/", gallery = null, galleryIndex = 0 }) {
	const photos = gallery?.photos || [];
	const activeIndex = photos.length > 0 ? Math.min(Math.max(0, galleryIndex), photos.length - 1) : 0;
	const activePhoto = photos[activeIndex] || null;

	const galleryHtml = activePhoto
		? `<aside class="home-page__gallery" aria-label="Photo backdrop">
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
