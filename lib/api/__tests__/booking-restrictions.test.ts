import { afterEach, describe, expect, it, vi } from "vitest";
import { getBookingRestrictions, restrictionRanges } from "../booking-restrictions";

afterEach(() => vi.unstubAllGlobals());

describe("booking restrictions contract", () => {
  it("splits inclusive ranges into at most 92 dates across years", () => {
    expect(restrictionRanges("2026-12-30", "2027-04-02")).toEqual([
      { from: "2026-12-30", to: "2027-03-31" },
      { from: "2027-04-01", to: "2027-04-02" },
    ]);
  });
  it.each(["day_use", "observatory", "bubble_stay", "wedding"] as const)("accepts an empty verified response for %s", async product => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{product_type:product,timezone:"Africa/Cairo",from:"2026-12-01",to:"2026-12-31",restricted_dates:[]}}), {status:200})));
    expect(await getBookingRestrictions(product, "2026-12-01", "2026-12-31", "ar")).toEqual([]);
    expect(vi.mocked(fetch).mock.calls[0][1]?.cache).toBe("no-store");
    expect(new Headers(vi.mocked(fetch).mock.calls[0][1]?.headers).get("Accept-Language")).toBe("ar");
  });
  it("rejects malformed success payloads rather than treating them as unrestricted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{restricted_dates:[]}}), {status:200})));
    await expect(getBookingRestrictions("wedding", "2026-12-01", "2026-12-31", "en")).rejects.toThrow();
  });
});
