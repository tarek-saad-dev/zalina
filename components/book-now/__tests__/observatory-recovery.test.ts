import { describe, it, expect, vi, afterEach } from "vitest";
import { releaseObservatoryMarker, clearObservatoryMarkerAfterSupport } from "../observatoryRecovery";

const key = "zalina.observatory.create.pending";
const booking = {
  product_type: "observatory", booking_reference: "ref", booking_code: "code", status: "expired",
  credential: { type: "booking", booking_code: "code", lookup_path: "/api/v1/tickets/code", qr_payload_url: "https://api.example.test/api/v1/tickets/code" },
} as any;
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe("Observatory recovery", () => {
  it.each(["expired", "cancelled", "confirmed"])('releases a matching terminal %s under the lock', async status => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.test");
    const values = new Map([[key, JSON.stringify({ version: 1, reference: "ref", code: "code" })]]);
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => values.get(k), removeItem: (k: string) => values.delete(k) } });
    const request = vi.fn(async (_: string, callback: (lock: object) => void) => callback({}));
    vi.stubGlobal("navigator", { locks: { request } });
    await releaseObservatoryMarker({ ...booking, status, tickets_count: 0 });
    expect(values.has(key)).toBe(false);
    expect(request).toHaveBeenCalled();
  });
  it.each(["1", JSON.stringify({ version: 1, reference: "other", code: "code" }), JSON.stringify({ version: 1, reference: "ref", code: "other" })])("retains unknown or unrelated marker", async marker => {
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => marker, removeItem } });
    vi.stubGlobal("navigator", { locks: { request: async (_: string, cb: (lock: object) => void) => cb({}) } });
    await releaseObservatoryMarker(booking);
    expect(removeItem).not.toHaveBeenCalled();
  });
});


describe("Observatory terminal release safeguards", () => {
  it.each(["pending_payment", "paid", "unknown"])("keeps a matching %s marker", async status => {
    const removeItem = vi.fn();
    const request = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => JSON.stringify({ version: 1, reference: "ref", code: "code" }), removeItem } });
    vi.stubGlobal("navigator", { locks: { request } });
    await releaseObservatoryMarker({ ...booking, status });
    expect(removeItem).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
  it("retains a marker replaced before deletion", async () => {
    const original = JSON.stringify({ version: 1, reference: "ref", code: "code" });
    const replacement = JSON.stringify({ version: 1, reference: "new", code: "new" });
    const removeItem = vi.fn();
    const getItem = vi.fn().mockReturnValueOnce(original).mockReturnValueOnce(replacement);
    vi.stubGlobal("window", { localStorage: { getItem, removeItem } });
    vi.stubGlobal("navigator", { locks: { request: async (_: string, cb: () => void) => cb() } });
    await releaseObservatoryMarker(booking);
    expect(removeItem).not.toHaveBeenCalled();
  });
  it("does not reject or remove a marker when storage is inaccessible", async () => {
    const removeItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => { throw new Error("storage unavailable"); }, removeItem } });
    vi.stubGlobal("navigator", { locks: { request: async (_: string, cb: () => void) => cb() } });
    await expect(releaseObservatoryMarker(booking)).resolves.toBeUndefined();
    expect(removeItem).not.toHaveBeenCalled();
  });
});

it('reads only a minimal known marker and handles inaccessible storage', async () => {
  const { readObservatoryMarker } = await import('../observatoryRecovery');
  vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify({ version: 1, reference: 'ref', code: 'code' }) } });
  expect(readObservatoryMarker()).toEqual({ version: 1, reference: 'ref', code: 'code' });
  vi.stubGlobal('window', { localStorage: { getItem: () => '1' } });
  expect(readObservatoryMarker()).toBeNull();
  vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify({ version: 1, reference: 'ref', code: 'code', extra: 'private' }) } });
  expect(readObservatoryMarker()).toBeNull();
  vi.stubGlobal('window', { localStorage: { getItem: () => { throw Error('unavailable'); } } });
  expect(readObservatoryMarker()).toBeNull();
});


describe("support-confirmed reset", () => {
  it.each(["throw", "reject", "busy", "changed"])("fails closed for %s", async mode => {
    const removeItem = vi.fn();
    const request = mode === "throw" ? () => { throw Error("lock"); } : mode === "reject" ? () => Promise.reject(Error("lock")) : async (_: string, __: unknown, cb: (lock: object | null) => unknown) => cb(mode === "busy" ? null : {});
    vi.stubGlobal("navigator", { locks: { request } });
    vi.stubGlobal("window", { localStorage: { getItem: () => mode === "changed" ? "replacement" : "1", removeItem } });
    await expect(clearObservatoryMarkerAfterSupport("1")).resolves.toBe(false);
    expect(removeItem).not.toHaveBeenCalled();
  });
  it("clears only the marker captured for support confirmation", async () => {
    let marker: string | null = "1";
    vi.stubGlobal("window", { localStorage: { getItem: () => marker, removeItem: () => { marker = null; } } });
    vi.stubGlobal("navigator", { locks: { request: async (_: string, __: unknown, cb: (lock: object) => unknown) => cb({}) } });
    await expect(clearObservatoryMarkerAfterSupport(null)).resolves.toBe(false);
    expect(marker).toBe("1");
    await expect(clearObservatoryMarkerAfterSupport("1")).resolves.toBe(true);
    expect(marker).toBeNull();
  });
});
