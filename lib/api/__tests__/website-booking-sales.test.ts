import { afterEach, describe, expect, it, vi } from "vitest";
import { websiteBookingPolicy, isWebsiteProductCreateBlocked, websiteBookingsEnabled, isWebsiteBookingCreateBlocked, websiteMockBookingsEnabled, isWebsiteMockPaymentBlocked } from "../website-booking-sales";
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

describe("independent booking policy", () => {
  const types = [
    ["event", "WEBSITE_BOOKING_EVENTS_ENABLED"],
    ["day_use", "WEBSITE_BOOKING_DAY_USE_ENABLED"],
    ["observatory", "WEBSITE_BOOKING_OBSERVATORY_ENABLED"],
    ["bubble_stay", "WEBSITE_BOOKING_CABIN_STAY_ENABLED"],
    ["wedding", "WEBSITE_BOOKING_WEDDINGS_ENABLED"],
  ] as const;
  it.each(types)("controls %s independently and blocks direct creates", (type, flag) => {
    const env = { WEBSITE_BOOKINGS_ENABLED: "mock", NEXT_PUBLIC_PAYMENT_GATEWAY: "mock", [flag]: "false" };
    const policy = websiteBookingPolicy(env);
    expect(policy[type]).toBe(false);
    for (const [other] of types) if (other !== type) expect(policy[other]).toBe(true);
    expect(isWebsiteProductCreateBlocked("POST", ["bookings"], JSON.stringify({product_type:type}), policy)).toBe(true);
    expect(websiteBookingPolicy({...env, [flag]: "true"})[type]).toBe(true);
    expect(websiteBookingPolicy({...env, [flag]: "TRUE"})[type]).toBe(false);
    expect(websiteBookingPolicy({...env, WEBSITE_BOOKINGS_ENABLED:"false", [flag]:"true"})[type]).toBe(false);
    expect(websiteBookingPolicy({...env, NEXT_PUBLIC_PAYMENT_GATEWAY:"paymob", [flag]:"true"})[type]).toBe(false);
  });
  it("preserves normal defaults and recovery, rejecting missing or unknown create types", () => {
    const policy = websiteBookingPolicy({WEBSITE_BOOKINGS_ENABLED:"true"});
    expect(policy).toEqual({event:true,day_use:true,observatory:false,bubble_stay:false,wedding:true});
    expect(websiteBookingPolicy({WEBSITE_BOOKINGS_ENABLED:"true",OBSERVATORY_SALES_ENABLED:"true"}).observatory).toBe(true);
    for (const body of ['{}', '{', '{"product_type":"other"}']) expect(isWebsiteProductCreateBlocked("POST",["bookings"],body,policy)).toBe(true);
    expect(isWebsiteProductCreateBlocked("GET",["bookings","ref"],"",policy)).toBe(false);
    expect(isWebsiteProductCreateBlocked("POST",["bookings","ref","pay"],"",policy)).toBe(false);
  });
});

describe("payment gateway recovery guard", () => {
  it("rejects stale clients and inconsistent or unknown server gateways", async () => {
    const {isWebsitePaymentGatewayBlocked: blocked} = await import("../website-booking-sales");
    const path = ["bookings", "ref", "pay"];
    for (const [runtime, build, requested, expected] of [
      ["paymob", "paymob", "mock", true], ["mock", "mock", "paymob", true],
      ["paymob", "paymob", "paymob", false], ["mock", "mock", "mock", false],
      ["paymob", "mock", "paymob", true], ["", "", "mock", true],
    ] as const) expect(blocked("POST",path,JSON.stringify({gateway:requested}),runtime,build)).toBe(expected);
    expect(blocked("GET",["bookings","ref"],"",undefined,undefined)).toBe(false);
  });
});
