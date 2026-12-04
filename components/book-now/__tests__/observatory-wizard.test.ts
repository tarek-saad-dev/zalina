import { describe, expect, it } from "vitest";
import { createInitialBookingState } from "../bookingStateFactory";
import { getActiveSteps } from "../bookingSteps";
import { prepareBookingPayload } from "../prepareBookingPayload";
import { selectEstimatedTotal } from "../bookingSelectors";

describe("independent Observatory wizard", () => {
  it("skips subtype and submits only the six contract fields", () => {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: 99, visitDate: "2099-12-15", guests: 3 };
    state.lanternAddOnId = 42;
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    expect(getActiveSteps("observatory").map(s => s.id)).toEqual(["product", "date_guests", "guest_details", "review"]);
    expect(prepareBookingPayload(state, [])).toEqual({ product: "observatory", payload: { product_type: "observatory", visit_date: "2099-12-15", guests: 3, guest_name: "Guest", guest_email: "guest@example.com", guest_phone: "+201000000000" } });
    expect(selectEstimatedTotal(state, [], 700)).toBe(2100);
  });
});

it("does not repeat an uncertain Observatory create after a new runner is constructed", async () => {
  const { BookingCheckoutRunner } = await import("../bookingCheckoutRunner");
  const { vi } = await import("vitest");
  const data = new Map<string, string>();
  const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
  vi.stubGlobal("window", { localStorage: storage });
  // The production runner deliberately fails closed without Web Locks.
  // Supply a cooperating lock manager so this test reaches the POST.
  const request = vi.fn(async (_name: string, _options: unknown, callback: (lock: object | null) => Promise<unknown>) => callback({}));
  vi.stubGlobal("navigator", { locks: { request } });
  try {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 3 };
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    const create = vi.fn().mockRejectedValue(new Error("malformed response"));
    await new BookingCheckoutRunner({ createObservatory: create }).create(state, []);
    await new BookingCheckoutRunner({ createObservatory: create }).create(state, []);
    expect(create).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(2);
    expect(JSON.parse(storage.getItem("zalina.observatory.create.pending")!)).toEqual({ version: 2, attemptId: expect.any(String) });
  } finally { vi.unstubAllGlobals(); }
});


it("fails closed when browser Web Locks are unavailable", async () => {
  const { BookingCheckoutRunner } = await import("../bookingCheckoutRunner");
  const { vi } = await import("vitest");
  vi.stubGlobal("navigator", {});
  try {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 3 };
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    const create = vi.fn();
    const runner = new BookingCheckoutRunner({ createObservatory: create });
    expect(await runner.create(state, [])).toBeNull();
    expect(create).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it("does not create when another tab holds the Web Lock", async () => {
  const { BookingCheckoutRunner } = await import("../bookingCheckoutRunner");
  const { vi } = await import("vitest");
  const request = vi.fn(async (_name: string, _options: unknown, callback: (lock: null) => Promise<unknown>) => callback(null));
  vi.stubGlobal("navigator", { locks: { request } });
  try {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 3 };
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    const create = vi.fn();
    expect(await new BookingCheckoutRunner({ createObservatory: create }).create(state, [])).toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});

it("publishes creating before a deferred create completes", async () => {
  const { BookingCheckoutRunner } = await import("../bookingCheckoutRunner");
  const { vi } = await import("vitest");
  const state = createInitialBookingState();
  state.productType = "day_use";
  state.dayUse = { productId: 1, visitDate: "2099-12-15", guests: 3 };
  state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
  let reject!: (error: Error) => void;
  const create = vi.fn(() => new Promise<any>((_, fail) => { reject = fail; }));
  const phases: string[] = [];
  const runner = new BookingCheckoutRunner({ createDayUse: create, onStateChange: next => phases.push(next.phase) });
  const operation = runner.create(state, []);
  expect(phases).toContain("creating");
  reject(new Error("failed"));
  await operation;
  expect(phases.at(-1)).toBe("error");
});


it("cannot clear a later unresolved create using stale support confirmation", async () => {
  const { BookingCheckoutRunner } = await import("../bookingCheckoutRunner");
  const { OBSERVATORY_MARKER, readObservatoryResetSnapshot, clearObservatoryMarkerAfterSupport } = await import("../observatoryRecovery");
  const { vi } = await import("vitest");
  const data = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) } });
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, _options: unknown, cb: (lock: object) => unknown) => cb({}) } });
  try {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 3 };
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    const create = vi.fn().mockRejectedValue(new Error("response lost"));
    const attempt = () => new BookingCheckoutRunner({ createObservatory: create }).create(state, []);
    await attempt();
    const staleConfirmation = readObservatoryResetSnapshot();
    expect(staleConfirmation).toBeTruthy();
    // Another tab gets support confirmation, clears A, and starts B.
    await expect(clearObservatoryMarkerAfterSupport(staleConfirmation)).resolves.toBe(true);
    await attempt();
    const laterMarker = data.get(OBSERVATORY_MARKER);
    expect(laterMarker).toBeTruthy();
    expect(laterMarker).not.toBe(staleConfirmation);
    await expect(clearObservatoryMarkerAfterSupport(staleConfirmation)).resolves.toBe(false);
    expect(data.get(OBSERVATORY_MARKER)).toBe(laterMarker);
    await attempt();
    expect(create).toHaveBeenCalledTimes(2);
  } finally { vi.unstubAllGlobals(); }
});

it("fails closed if a unique attempt identity cannot be generated or persisted", async () => {
  const { BookingCheckoutRunner } = await import("../bookingCheckoutRunner");
  const { vi } = await import("vitest");
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, _options: unknown, cb: (lock: object) => unknown) => cb({}) } });
  const originalCrypto = globalThis.crypto;
  try {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 3 };
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    const create = vi.fn();
    const setItem = vi.fn();
    vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem } });
    vi.stubGlobal("crypto", {});
    expect(await new BookingCheckoutRunner({ createObservatory: create }).create(state, [])).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    vi.stubGlobal("crypto", originalCrypto);
    expect(await new BookingCheckoutRunner({ createObservatory: create }).create(state, [])).toBeNull();
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
