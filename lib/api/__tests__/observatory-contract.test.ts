import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildObservatoryBookingPayload,
  getObservatoryProduct,
  normalizeObservatoryProduct,
} from "../observatory";

const product = {
  id: 1, slug: "zalina-observatory", name_en: "Observatory", name_ar: "المرصد",
  description_en: null, description_ar: null, price_per_guest: "700.00",
  currency: "USD", is_active: true, product_type: "observatory", has_subtypes: false,
};

describe("Observatory public contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("preserves the singleton price and currency without a Day Use mapping", () => {
    expect(normalizeObservatoryProduct(product)).toEqual(product);
    expect(normalizeObservatoryProduct({ ...product, currency: "EGP" })?.currency).toBe("EGP");
  });

  it("accepts documented null as unavailable", () => {
    expect(normalizeObservatoryProduct(null)).toBeNull();
  });

  it.each([
    undefined, [], { ...product, is_active: false },
    { ...product, has_subtypes: true }, { ...product, product_type: "day_use" },
    { ...product, price_per_guest: "" }, { ...product, price_per_guest: "NaN" },
    { ...product, price_per_guest: "-1.00" }, { ...product, price_per_guest: "0.00" },
    { ...product, currency: "" },
  ])("rejects invalid catalog data (%j)", (raw) => {
    expect(() => normalizeObservatoryProduct(raw)).toThrow(/Invalid Observatory catalog/);
  });

  it("creates exactly six fields, stripping stale shared state", () => {
    const staleState = {
      visit_date: "2026-12-15", guests: 3, guest_name: "Example Guest",
      guest_email: "guest@example.com", guest_phone: "+201000000000",
      product_type: "day_use", day_use_product_id: 4, observatory_product_id: 1,
      ticket_add_ons: [{ id: 2, quantity: 3 }], currency: "EGP", total: "1",
    };
    expect(buildObservatoryBookingPayload(staleState)).toEqual({
      product_type: "observatory", visit_date: "2026-12-15", guests: 3,
      guest_name: "Example Guest", guest_email: "guest@example.com",
      guest_phone: "+201000000000",
    });
  });

  it("uses the existing API client with locale and no-store, preserving null", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.test");
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ success: true, message: "Success", data: null }), { status: 200 }
    ));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getObservatoryProduct("ar")).resolves.toBeNull();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/observatory$/);
    expect(new Headers(init.headers).get("Accept-Language")).toBe("ar");
    expect(init.cache).toBe("no-store");
  });

  it("does not turn a failed network request into an empty catalog", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(getObservatoryProduct("en")).rejects.toThrow("offline");
  });
});
