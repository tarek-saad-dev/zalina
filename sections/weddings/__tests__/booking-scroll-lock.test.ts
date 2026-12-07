import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBookingScrollLock } from "../useBookingScrollLock";

function instance(stopped = false) {
  return { isStopped: stopped, stop() { this.isStopped = true; }, start() { this.isStopped = false; } };
}
function Probe({ open, lenis }: { open: boolean; lenis: ReturnType<typeof instance> | null; phase?: string }) {
  useBookingScrollLock(open, lenis as never);
  return null;
}
afterEach(() => vi.unstubAllGlobals());

describe("booking scroll lock", () => {
  it("keeps the lock across loading, error, retry and ready, then restores on cancel", () => {
    const body = { style: { overflow: "scroll" } };
    vi.stubGlobal("document", { body });
    const lenis = instance();
    let root!: ReactTestRenderer;
    act(() => { root = create(React.createElement(Probe, { open: true, lenis })); });
    expect(body.style.overflow).toBe("hidden");
    expect(lenis.isStopped).toBe(true);
    for (const phase of ["error", "retry", "ready"]) {
      act(() => root.update(React.createElement(Probe, { open: true, lenis, phase })));
      expect(body.style.overflow).toBe("hidden");
      expect(lenis.isStopped).toBe(true);
    }
    act(() => root.update(React.createElement(Probe, { open: false, lenis })));
    expect(body.style.overflow).toBe("scroll");
    expect(lenis.isStopped).toBe(false);
    act(() => root.unmount());
  });

  it("handles arriving and changing instances and preserves a previously stopped instance on disable and unmount", () => {
    const body = { style: { overflow: "auto" } };
    vi.stubGlobal("document", { body });
    const first = instance();
    const second = instance(true);
    let root!: ReactTestRenderer;
    act(() => { root = create(React.createElement(Probe, { open: true, lenis: null })); });
    act(() => root.update(React.createElement(Probe, { open: true, lenis: first })));
    expect(first.isStopped).toBe(true);
    act(() => root.update(React.createElement(Probe, { open: true, lenis: second })));
    expect(first.isStopped).toBe(false);
    expect(second.isStopped).toBe(true);
    expect(body.style.overflow).toBe("hidden");
    act(() => root.update(React.createElement(Probe, { open: false, lenis: second })));
    expect(second.isStopped).toBe(true);
    expect(body.style.overflow).toBe("auto");
    act(() => root.update(React.createElement(Probe, { open: true, lenis: first })));
    act(() => root.unmount());
    expect(first.isStopped).toBe(false);
    expect(body.style.overflow).toBe("auto");
  });
});
