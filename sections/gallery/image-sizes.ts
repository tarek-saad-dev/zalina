/** Slot widths from zones-container padding and the gallery grid's 16px gaps. */
export function galleryImageSizes(count: number, aspect: "wide" | "portrait" | "square" | "tall"): string {
  if (count === 1) {
    return "(min-width: 624px) 560px, (max-width: 480px) calc(100vw - 32px), calc(100vw - 40px)";
  }
  if (count === 2) {
    return "(min-width: 960px) 440px, (min-width: 769px) calc((100vw - 80px) / 2), (min-width: 640px) calc((100vw - 56px) / 2), (max-width: 480px) calc(100vw - 32px), calc(100vw - 40px)";
  }
  if (aspect === "wide") {
    return "(min-width: 1320px) 620px, (min-width: 1024px) calc((100vw - 80px) / 2), (min-width: 769px) calc(100vw - 64px), (min-width: 768px) calc(100vw - 40px), (min-width: 640px) calc((100vw - 56px) / 2), (max-width: 480px) calc(100vw - 32px), calc(100vw - 40px)";
  }
  return "(min-width: 1320px) 302px, (min-width: 1024px) calc((100vw - 112px) / 4), (min-width: 769px) calc((100vw - 80px) / 2), (min-width: 640px) calc((100vw - 56px) / 2), (max-width: 480px) calc(100vw - 32px), calc(100vw - 40px)";
}

export const GALLERY_LIGHTBOX_SIZES = "(min-width: 1088px) 1024px, (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)";
export const GALLERY_CTA_SIZES = "(min-width: 1320px) 1256px, (min-width: 769px) calc(100vw - 64px), (max-width: 480px) calc(100vw - 32px), calc(100vw - 40px)";
