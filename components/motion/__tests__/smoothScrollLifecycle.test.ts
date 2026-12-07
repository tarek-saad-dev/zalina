import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ ticker: new Set<Function>(), instances: [] as any[], observeThrows: false, disconnectThrows: false }));
vi.mock("@/lib/motion/gsap", () => ({ gsap: { ticker: { add: (fn: Function) => mocks.ticker.add(fn), remove: (fn: Function) => mocks.ticker.delete(fn) } }, ScrollTrigger: { update: vi.fn(), refresh: vi.fn() } }));
vi.mock("lenis", () => ({ default: class {
  destroyed = false;
  constructor() { mocks.instances.push(this); }
  on() {} raf() {} resize() {}
  destroy() { this.destroyed = true; }
} }));
import { ScrollTrigger } from "@/lib/motion/gsap";
import { SmoothScrollProvider, useSmoothScroll } from "../SmoothScrollProvider";

let classes: Set<string>;
let listeners: Set<EventListener>;
let frames: Map<number, FrameRequestCallback>;
let disconnected: boolean;
let hidden: boolean;
let renderer: ReactTestRenderer | null;
let observerCallback: ResizeObserverCallback;
let state: ReturnType<typeof useSmoothScroll>;
function Consumer() { state = useSmoothScroll(); return null; }

beforeEach(() => {
  vi.clearAllMocks(); renderer = null; mocks.ticker.clear(); mocks.instances.length = 0; mocks.observeThrows = false; mocks.disconnectThrows = false;
  classes = new Set(["unrelated", "lenis"]); listeners = new Set(); frames = new Map(); disconnected = false; hidden = false;
  vi.stubGlobal("document", { body: {}, get hidden() { return hidden; }, documentElement: { classList: {
    add: (...names: string[]) => names.forEach(name => classes.add(name)),
    remove: (...names: string[]) => names.forEach(name => classes.delete(name)),
    contains: (name: string) => classes.has(name),
  } }, addEventListener: (_: string, fn: EventListener) => listeners.add(fn), removeEventListener: (_: string, fn: EventListener) => listeners.delete(fn) });
  vi.stubGlobal("ResizeObserver", class { constructor(callback: ResizeObserverCallback) { observerCallback = callback; } observe() { if (mocks.observeThrows) throw Error("observe"); } disconnect() { disconnected = true; if (mocks.disconnectThrows) throw Error("disconnect"); } });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.set(1, fn); return 1; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => { if (renderer) act(() => renderer?.unmount()); vi.unstubAllGlobals(); });
async function mount() { await act(async () => { renderer = create(React.createElement(SmoothScrollProvider, { enabled: true, children: React.createElement(Consumer) })); }); }

describe("smooth scroll lifecycle", () => {
  it("releases partially acquired resources when observation fails, even if cleanup throws", async () => {
    mocks.observeThrows = true; mocks.disconnectThrows = true;
    await mount();
    expect(disconnected).toBe(true);
    expect(mocks.instances[0].destroyed).toBe(true);
    expect(mocks.ticker.size).toBe(0);
    expect(listeners.size).toBe(0);
    expect(frames.size).toBe(0);
    expect([...classes].sort()).toEqual(["lenis", "unrelated"]);
    expect(state).toEqual({ lenis: null, enabled: false });
  });
  it("cleans up a pending refresh and handles hidden-tab resume", async () => {
    await mount();
    expect(state.enabled).toBe(true);
    hidden = true; listeners.forEach(fn => fn(new Event("visibilitychange")));
    expect(mocks.ticker.size).toBe(0);
    hidden = false; listeners.forEach(fn => fn(new Event("visibilitychange")));
    expect(mocks.ticker.size).toBe(1);
    act(() => renderer?.unmount()); renderer = null;
    expect(mocks.instances[0].destroyed).toBe(true);
    expect(mocks.ticker.size).toBe(0); expect(listeners.size).toBe(0); expect(frames.size).toBe(0);
    expect([...classes].sort()).toEqual(["lenis", "unrelated"]);
  });
  it("ignores callbacks retained after teardown", async () => {
    await mount();
    const instance = mocks.instances[0];
    const resize = vi.spyOn(instance, "resize");
    const raf = vi.spyOn(instance, "raf");
    const queuedFrame = frames.get(1)!;
    const queuedTick = [...mocks.ticker][0];
    const queuedVisibility = [...listeners][0];
    act(() => renderer?.unmount()); renderer = null;
    observerCallback([], {} as ResizeObserver);
    queuedFrame(0);
    queuedTick(1);
    queuedVisibility(new Event("visibilitychange"));
    expect(frames.size).toBe(0);
    expect(resize).not.toHaveBeenCalled();
    expect(raf).not.toHaveBeenCalled();
    expect(ScrollTrigger.refresh).not.toHaveBeenCalled();
    expect(mocks.ticker.size).toBe(0);
  });
});
