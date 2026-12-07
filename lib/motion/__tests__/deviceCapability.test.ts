import { describe, expect, it } from "vitest";
import { computeDeviceCapability } from "../deviceCapability";

const desktop = { width: 1440, canHover: true, isCoarsePointer: false };

describe("motion capability policy", () => {
  it("keeps unknown and server signals conservative", () => {
    expect(computeDeviceCapability({}).prefersSmoothScroll).toBe(false);
    expect(computeDeviceCapability({ width: 1440 }).allowPinning).toBe(false);
  });
  it("allows capable desktop with optional hardware signals missing", () => {
    expect(computeDeviceCapability(desktop).allowPinning).toBe(true);
  });
  it.each([
    { reducedMotion: true }, { isCoarsePointer: true }, { saveData: true },
    { effectiveType: "2g" }, { deviceMemory: 2 }, { hardwareConcurrency: 2 },
  ])("disables heavy effects for constrained signals %o", (signal) => {
    const result = computeDeviceCapability({ ...desktop, ...signal });
    expect(result.prefersSmoothScroll).toBe(false);
    expect(result.allowParallax).toBe(false);
    expect(result.allowContinuousDecoration).toBe(false);
  });
  it("uses native scrolling on small layouts", () => {
    expect(computeDeviceCapability({ ...desktop, width: 600 }).prefersSmoothScroll).toBe(false);
  });
});
