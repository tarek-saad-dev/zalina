import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("server-only",()=>({}));
const mocks = vi.hoisted(() => ({ settings: vi.fn(), lock: vi.fn() }));
vi.mock("@/lib/static-cms/booking-settings",()=>({effectiveBookingSettings:mocks.settings}));
vi.mock("@/lib/static-cms/booking-provenance",()=>({prepareProvenance:vi.fn(), recordProvenance:vi.fn(), hasProvenance:vi.fn(()=>false), withProvenanceLock:mocks.lock}));
const policy = (event: boolean) => ({policy:{event,day_use:false,observatory:false,bubble_stay:false,wedding:false},mode:"closed"});
import { GET, POST } from "../../../app/api/v1/[...path]/route";
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("booking proxy handlers",()=>{
 it("blocks direct disabled creates and stale payments, while allowing lookup and compatible recovery",async()=>{
  mocks.settings.mockReturnValue(policy(false));
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL","http://127.0.0.1:4188"); vi.stubEnv("NEXT_PUBLIC_PAYMENT_GATEWAY","paymob"); vi.stubEnv("WEBSITE_BOOKINGS_ENABLED","false");
  const fetcher=vi.fn(async()=>new Response('{}',{status:200})); vi.stubGlobal("fetch",fetcher);
  const post=(path:string[], body:object)=>POST(new NextRequest('http://localhost/api/v1/'+path.join('/'),{method:'POST',body:JSON.stringify(body)}),{params:{path}});
  const closed = await post(['bookings'],{product_type:'event'});
  expect(closed.status).toBe(403);
  expect(await closed.json()).toMatchObject({code: 'WEBSITE_BOOKING_CLOSED'});
  expect((await post(['bookings','ref','pay'],{gateway:'mock'})).status).toBe(403);
  expect(fetcher).not.toHaveBeenCalled();
  expect((await post(['bookings','ref','pay'],{gateway:'paymob'})).status).toBe(403);
  expect((await GET(new NextRequest('http://localhost/api/v1/bookings/ref'),{params:{path:['bookings','ref']}})).status).toBe(200);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it("rechecks the product gate after waiting for the provenance lock", async()=>{
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL","http://127.0.0.1:4188");
  mocks.settings.mockReturnValueOnce(policy(true)).mockReturnValue(policy(false));
  mocks.lock.mockImplementationOnce(async (callback:()=>Promise<unknown>)=>callback());
  const fetcher=vi.fn(); vi.stubGlobal("fetch",fetcher);
  const response=await POST(new NextRequest("http://localhost/api/v1/bookings",{method:"POST",body:JSON.stringify({product_type:"event"})}),{params:{path:["bookings"]}});
  expect(response.status).toBe(403);
  expect(await response.json()).toMatchObject({code:"WEBSITE_BOOKING_CLOSED"});
  expect(fetcher).not.toHaveBeenCalled();
 });
});
