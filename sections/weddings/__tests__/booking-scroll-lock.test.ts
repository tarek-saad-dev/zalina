import React, { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SmoothScrollProvider, useSmoothScroll } from "@/components/motion/SmoothScrollProvider";
import { useBookingScrollLock } from "../useBookingScrollLock";

const env = vi.hoisted(() => ({
  smooth: true,
  instances: [] as any[],
  change: (() => {}) as () => void,
}));

// Model Lenis' shared root classes, including start() mutating them after destroy().
vi.mock("lenis", () => ({ default: class {
  isStopped = false;
  destroyed = false;
  start = vi.fn(() => { this.isStopped = false; document.documentElement.classList.remove("lenis-stopped"); document.documentElement.classList.add("lenis", "lenis-smooth"); });
  stop = vi.fn(() => { this.isStopped = true; document.documentElement.classList.add("lenis-stopped"); document.documentElement.classList.remove("lenis-smooth"); });
  destroy = vi.fn(() => { this.destroyed = true; document.documentElement.classList.remove("lenis", "lenis-smooth", "lenis-stopped"); });
  constructor() { env.instances.push(this); document.documentElement.classList.add("lenis", "lenis-smooth"); }
  on() {} raf() {} resize() {}
} }));
vi.mock("@/lib/motion/gsap", () => ({ registerGSAP: vi.fn(), gsap: { ticker: { add: vi.fn(), remove: vi.fn(), lagSmoothing: vi.fn() } }, ScrollTrigger: { update: vi.fn(), refresh: vi.fn() } }));
vi.mock("@/lib/motion/deviceCapability", () => ({ getDeviceCapability: () => ({ prefersSmoothScroll: env.smooth }) }));
vi.mock("@/lib/motion/reducedMotion", () => ({ subscribeReducedMotion: (cb: () => void) => { env.change = cb; return () => {}; } }));

function Probe({ open }: { open: boolean }) {
  const { lenis, isLiveInstance } = useSmoothScroll();
  useBookingScrollLock(open, lenis, isLiveInstance);
  return null;
}
function render(open: boolean) {
  return create(React.createElement(SmoothScrollProvider, null, React.createElement(Probe, { open })));
}
function update(root: ReactTestRenderer, open: boolean) {
  root.update(React.createElement(SmoothScrollProvider, null, React.createElement(Probe, { open })));
}
function setup(smooth = true) {
  env.smooth = smooth;
  env.instances = [];
  const classes = new Set<string>();
  const classList = { add: (...names: string[]) => names.forEach(name => classes.add(name)), remove: (...names: string[]) => names.forEach(name => classes.delete(name)) };
  const body = { style: { overflow: "scroll" } };
  vi.stubGlobal("document", { body, documentElement: { classList } });
  vi.stubGlobal("window", { matchMedia: () => ({ addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", () => 0);
  return { body, classes };
}
afterEach(() => vi.unstubAllGlobals());

describe("booking scroll lock with provider lifecycle", () => {
  it("restores owned locks on close and unmount", () => {
    const { body } = setup();
    let root!: ReactTestRenderer;
    act(() => { root = render(true); });
    const first = env.instances[0];
    expect(body.style.overflow).toBe("hidden");
    expect(first.isStopped).toBe(true);
    act(() => update(root, false));
    expect(body.style.overflow).toBe("scroll");
    expect(first.start).toHaveBeenCalledTimes(1);
    act(() => update(root, true));
    act(() => root.unmount());
    expect(body.style.overflow).toBe("scroll");
    // Provider cleanup may destroy before consumer cleanup; never restart a dead instance.
    expect(first.destroyed).toBe(true);
    expect(first.start).toHaveBeenCalledTimes(1);
  });

  it("does not restart a destroyed instance or disturb replacement root classes", () => {
    const { body, classes } = setup();
    let root!: ReactTestRenderer;
    act(() => { root = render(true); });
    const first = env.instances[0];
    act(() => env.change());
    const second = env.instances[1];
    expect(first.destroyed).toBe(true);
    expect(first.start).not.toHaveBeenCalled();
    expect(second.isStopped).toBe(true);
    expect(classes.has("lenis-stopped")).toBe(true);
    expect(classes.has("lenis-smooth")).toBe(false);
    expect(body.style.overflow).toBe("hidden");
    act(() => update(root, false));
    expect(second.start).toHaveBeenCalledTimes(1);
    expect(classes.has("lenis-smooth")).toBe(true);
    act(() => root.unmount());
  });

  it("does not acquire a lock through context captured before replacement", () => {
    const { body, classes } = setup();
    let captured!: ReturnType<typeof useSmoothScroll>;
    function Capture() {
      const context = useSmoothScroll();
      if (context.lenis) captured = context;
      return null;
    }
    function Replace() {
      useEffect(() => { env.change(); }, []);
      return null;
    }
    function StaleProbe() {
      useBookingScrollLock(true, captured.lenis, captured.isLiveInstance);
      return null;
    }
    let root!: ReactTestRenderer;
    act(() => { root = create(React.createElement(SmoothScrollProvider, null, React.createElement(Capture))); });
    const first = env.instances[0];
    act(() => {
      root.update(React.createElement(SmoothScrollProvider, null,
        React.createElement(Replace), React.createElement(StaleProbe)));
    });
    expect(first.destroyed).toBe(true);
    expect(env.instances).toHaveLength(2);
    expect(first.stop).not.toHaveBeenCalled();
    expect(first.start).not.toHaveBeenCalled();
    expect(classes.has("lenis-smooth")).toBe(true);
    expect(classes.has("lenis-stopped")).toBe(false);
    expect(body.style.overflow).toBe("hidden");
    act(() => root.unmount());
    expect(first.start).not.toHaveBeenCalled();
    expect(body.style.overflow).toBe("scroll");
  });

  it("handles native fallback and a later arriving instance", () => {
    const { body, classes } = setup(false);
    let root!: ReactTestRenderer;
    act(() => { root = render(true); });
    expect(body.style.overflow).toBe("hidden");
    env.smooth = true;
    act(() => env.change());
    const first = env.instances[0];
    expect(first.isStopped).toBe(true);
    env.smooth = false;
    act(() => env.change());
    expect(first.start).not.toHaveBeenCalled();
    expect(classes.has("lenis")).toBe(false);
    expect(classes.has("lenis-stopped")).toBe(false);
    act(() => update(root, false));
    expect(body.style.overflow).toBe("scroll");
    act(() => root.unmount());
  });

  it("does not resume an instance stopped before booking opens", () => {
    setup();
    let root!: ReactTestRenderer;
    act(() => { root = render(false); });
    const first = env.instances[0];
    first.stop();
    act(() => update(root, true));
    act(() => update(root, false));
    expect(first.isStopped).toBe(true);
    expect(first.start).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
