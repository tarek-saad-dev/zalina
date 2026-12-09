import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { act, create } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { FeaturedEventReveal } from "../FeaturedEventReveal";

afterEach(() => vi.unstubAllGlobals());

it("renders its content visible before hydration", () => {
  const html = renderToStaticMarkup(React.createElement(FeaturedEventReveal, null, "Event content"));
  expect(html).toContain('data-event-card-reveal="idle"');
  expect(html).toContain("Event content");
});

it("reveals once on entry and pauses offscreen or in a hidden document", () => {
  let callback: IntersectionObserverCallback;
  let visibility = "visible";
  let onVisibility: () => void = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: IntersectionObserverCallback) { callback = cb; }
    observe() {} disconnect() { disconnect(); }
  });
  vi.stubGlobal("document", {
    get visibilityState() { return visibility; },
    addEventListener: (_: string, fn: () => void) => { onVisibility = fn; },
    removeEventListener: vi.fn(),
  });
  let view: ReturnType<typeof create>;
  act(() => { view = create(React.createElement(FeaturedEventReveal, null, "Event"), { createNodeMock: () => ({}) }); });
  const props = () => view!.root.findByType("div").props;
  act(() => callback([{ isIntersecting: true, intersectionRatio: 0.5 } as IntersectionObserverEntry], {} as IntersectionObserver));
  expect(props()["data-event-card-reveal"]).toBe("revealed");
  expect(props()["data-event-card-in-view"]).toBe("true");
  act(() => { visibility = "hidden"; onVisibility(); });
  expect(props()["data-event-card-in-view"]).toBe("false");
  act(() => { visibility = "visible"; onVisibility(); });
  expect(props()["data-event-card-in-view"]).toBe("true");
  act(() => callback([{ isIntersecting: false, intersectionRatio: 0 } as IntersectionObserverEntry], {} as IntersectionObserver));
  expect(props()["data-event-card-in-view"]).toBe("false");
  expect(props()["data-event-card-reveal"]).toBe("revealed");
  act(() => view!.unmount());
  expect(disconnect).toHaveBeenCalled();
  // A queued observer callback after disconnect must be harmless.
  act(() => callback([{ isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry], {} as IntersectionObserver));
  act(() => onVisibility());
});


it("never applies entrance animations to visible card content", () => {
  const css = readFileSync("app/globals.css", "utf8");
  expect(css).not.toMatch(/animation\s*:\s*event-card-(?:enter|detail|artwork)/);
  expect(css).not.toMatch(/@keyframes\s+event-card-(?:enter|detail|artwork)/);
  expect(css).toContain('data-event-card-in-view="true"');
});
