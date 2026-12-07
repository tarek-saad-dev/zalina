import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({ fill, priority, ...props }: Record<string, unknown>) =>
    React.createElement("img", props),
}));

import { CmsImage } from "../CmsImage";

describe("CmsImage server rendering", () => {
  it("keeps lazy images visible without a client load callback", () => {
    const html = renderToStaticMarkup(React.createElement(CmsImage, {
      src: "/photo.webp", alt: "A photo", fill: true, sizes: "50vw",
    }));
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('sizes="50vw"');
    expect(html).not.toContain("opacity-0");
  });
});
