import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("server-only",()=>({}));
vi.mock("@/lib/static-cms/booking-settings",()=>({effectiveBookingSettings:()=>({policy:{event:false,day_use:false,observatory:false,bubble_stay:false,wedding:false},mode:"closed"})}));
import { GET, POST } from "../../../app/api/v1/[...path]/route";
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("booking proxy handlers",()=>{
 it("blocks direct disabled creates and stale payments, while allowing lookup and compatible recovery",async()=>{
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
});
