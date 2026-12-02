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
  try {
    const state = createInitialBookingState();
    state.productType = "observatory";
    state.dayUse = { productId: null, visitDate: "2099-12-15", guests: 3 };
    state.guest = { name: "Guest", email: "guest@example.com", phone: "+201000000000" };
    const create = vi.fn().mockRejectedValue(new Error("malformed response"));
    await new BookingCheckoutRunner({ createObservatory: create }).create(state, []);
    await new BookingCheckoutRunner({ createObservatory: create }).create(state, []);
    expect(create).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});
