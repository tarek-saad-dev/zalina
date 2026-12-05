import { afterEach, describe, expect, it, vi } from "vitest";
import { websiteBookingsEnabled, isWebsiteBookingCreateBlocked } from "../website-booking-sales";
afterEach(()=>vi.unstubAllEnvs());
describe("website launch gate",()=>{
  it.each(["", "false","TRUE","1","yes"])("fails closed for %s", value=>{
    expect(websiteBookingsEnabled(value)).toBe(false);
    expect(isWebsiteBookingCreateBlocked("POST",["bookings"],value)).toBe(true);
  });
  it("defaults closed and explicitly enables only the exact true value",()=>{
    vi.stubEnv("WEBSITE_BOOKINGS_ENABLED",undefined);
    expect(websiteBookingsEnabled()).toBe(false);
    expect(isWebsiteBookingCreateBlocked("POST",["bookings"])).toBe(true);
    vi.stubEnv("WEBSITE_BOOKINGS_ENABLED","true");
    expect(websiteBookingsEnabled()).toBe(true);
    expect(isWebsiteBookingCreateBlocked("POST",["bookings"])).toBe(false);
  });
  it("preserves lookup, existing payment recovery, and read-only catalog",()=>{
    expect(isWebsiteBookingCreateBlocked("GET",["bookings","reference"],"false")).toBe(false);
    expect(isWebsiteBookingCreateBlocked("POST",["bookings","reference","pay"],"false")).toBe(false);
    expect(isWebsiteBookingCreateBlocked("GET",["day-use"],"false")).toBe(false);
  });
});
