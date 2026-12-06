import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeroRevealGate } from "../HeroRevealGate";

describe("public hero shell", () => {
  it("renders usable children without a blocking overlay before hydration", () => {
    const html = renderToStaticMarkup(<HeroRevealGate><a href="/book-now">Book now</a></HeroRevealGate>);
    expect(html).toContain('href="/book-now"');
    expect(html).not.toContain('opacity:0');
    expect(html).not.toContain('data-zalina-loading-overlay');
  });
});
