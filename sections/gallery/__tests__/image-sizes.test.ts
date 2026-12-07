import { describe, expect, it } from "vitest";
import { galleryImageSizes, GALLERY_LIGHTBOX_SIZES, GALLERY_CTA_SIZES } from "../image-sizes";

describe("gallery image slots", () => {
  it("caps single and two-item layouts at their grid widths", () => {
    expect(galleryImageSizes(1, "wide")).toContain("560px");
    expect(galleryImageSizes(2, "wide")).toContain("440px");
  });

  it("accounts for wide masonry spans at tablet and desktop", () => {
    const wide = galleryImageSizes(3, "wide");
    const square = galleryImageSizes(3, "square");
    expect(wide).toContain("(min-width: 1024px) calc((100vw - 80px) / 2)");
    expect(wide).toContain("(min-width: 769px) calc(100vw - 64px)");
    expect(square).toContain("(min-width: 1024px) calc((100vw - 112px) / 4)");
  });

  it("caps the lightbox and CTA to their containers", () => {
    expect(GALLERY_LIGHTBOX_SIZES).toBe("(min-width: 1088px) 1024px, (min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)");
    expect(GALLERY_CTA_SIZES).toContain("1256px");
  });
});

it("sizes wedding cards for the four-column grid and container cap", async () => {
  const { WEDDING_CARD_SIZES } = await import("../../weddings/image-sizes");
  expect(WEDDING_CARD_SIZES).toContain("299px");
  expect(WEDDING_CARD_SIZES).toContain("(min-width: 1280px) calc((100vw - 124px) / 4)");
});
