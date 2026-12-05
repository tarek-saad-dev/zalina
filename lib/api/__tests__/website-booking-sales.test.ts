import { afterEach, describe, expect, it, vi } from "vitest";
import { websiteBookingsEnabled, isWebsiteBookingCreateBlocked, websiteMockBookingsEnabled, isWebsiteMockPaymentBlocked } from "../website-booking-sales";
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

describe("explicit mock-only website testing",()=>{
  it.each(["paymob","MOCK","", "mock_gateway"])("rejects mock mode unless the frontend gateway is explicitly mock (%s)",gateway=>{
    expect(websiteMockBookingsEnabled("mock",gateway)).toBe(false);
    expect(websiteBookingsEnabled("mock",gateway)).toBe(false);
    expect(isWebsiteBookingCreateBlocked("POST",["bookings"],"mock",gateway)).toBe(true);
  });
  it("opens mock mode without changing regular production semantics",()=>{
    expect(websiteBookingsEnabled("mock","mock")).toBe(true);
    expect(websiteMockBookingsEnabled("true","mock")).toBe(false);
    expect(websiteBookingsEnabled("false","mock")).toBe(false);
    expect(websiteBookingsEnabled("true","paymob")).toBe(true);
    expect(isWebsiteBookingCreateBlocked("POST",["bookings"],"mock","mock")).toBe(false);
  });
  it.each(["paymob","MOCK","",null])("rejects non-mock payment gateway %s during test mode",gateway=>{
    expect(isWebsiteMockPaymentBlocked("POST",["bookings","ref","pay"],JSON.stringify({gateway}),"mock","mock")).toBe(true);
  });
  it("rejects malformed bodies and misconfigured mock mode, preserves normal recovery",()=>{
    const path=["bookings","ref","pay"];
    expect(isWebsiteMockPaymentBlocked("POST",path,"{","mock","mock")).toBe(true);
    expect(isWebsiteMockPaymentBlocked("POST",path,'{"gateway":"mock"}',"mock","paymob")).toBe(true);
    expect(isWebsiteMockPaymentBlocked("POST",path,'{"gateway":"mock"}',"mock","mock")).toBe(false);
    expect(isWebsiteMockPaymentBlocked("POST",path,'{"gateway":"paymob"}',"false","paymob")).toBe(false);
    expect(isWebsiteMockPaymentBlocked("POST",path,'{"gateway":"paymob"}',"true","paymob")).toBe(false);
    expect(isWebsiteMockPaymentBlocked("GET",["bookings","ref"],"","mock","mock")).toBe(false);
  });
});
