import { describe, it, expect, vi, afterEach } from "vitest";
import { releaseObservatoryMarker } from "../observatoryRecovery";

const key = "zalina.observatory.create.pending";
const booking = { product_type: "observatory", booking_reference: "ref", booking_code: "code", status: "expired" } as any;
afterEach(() => vi.unstubAllGlobals());
describe("Observatory recovery", () => {
  it.each(["expired", "cancelled", "confirmed"])('releases a matching terminal %s under the lock', async status => {
    const values = new Map([[key, JSON.stringify({ version: 1, reference: "ref", code: "code" })]]);
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => values.get(k), removeItem: (k: string) => values.delete(k) } });
    const request = vi.fn(async (_: string, callback: (lock: object) => void) => callback({}));
    vi.stubGlobal("navigator", { locks: { request } });
    await releaseObservatoryMarker({ ...booking, status, tickets_count: 1 });
    expect(values.has(key)).toBe(false);
    expect(request).toHaveBeenCalled();
  });
  it.each(["1", JSON.stringify({ version: 1, reference: "other", code: "code" })])("retains unknown or unrelated marker", async marker => {
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => marker, removeItem } });
    vi.stubGlobal("navigator", { locks: { request: async (_: string, cb: (lock: object) => void) => cb({}) } });
    await releaseObservatoryMarker(booking);
    expect(removeItem).not.toHaveBeenCalled();
  });
});
