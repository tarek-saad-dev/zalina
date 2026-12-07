import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => {
  let resolve!: (value: any) => void;
  const promise = new Promise<any>((done) => { resolve = done; });
  return { promise, resolve, constructed: 0 };
});
vi.mock("lenis", () => gate.promise);
vi.mock("@/lib/motion/gsap", () => ({ gsap: { ticker: { add: vi.fn(), remove: vi.fn() } }, ScrollTrigger: { update: vi.fn(), refresh: vi.fn() } }));
import { SmoothScrollProvider } from "../SmoothScrollProvider";

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it("does not acquire resources when the import resolves after unmount", async () => {
  const classes = new Set<string>();
  vi.stubGlobal("document", { documentElement: { classList: {
    contains: (name: string) => classes.has(name), add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name),
  } } });
  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(React.createElement(SmoothScrollProvider, { enabled: true, children: null })); });
  act(() => { renderer.unmount(); });
  await act(async () => { gate.resolve({ default: class { constructor() { gate.constructed++; } } }); await vi.dynamicImportSettled(); });
  expect(gate.constructed).toBe(0);
  expect(classes.size).toBe(0);
});
