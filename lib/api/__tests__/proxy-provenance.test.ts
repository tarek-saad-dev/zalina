import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
vi.mock("server-only",()=>({}));
vi.mock("@/lib/static-cms/store",()=>({cmsDirectory:()=>process.env.TEST_PROVENANCE_DIR}));
vi.mock("@/lib/static-cms/booking-settings",()=>({effectiveBookingSettings:()=>({policy:{event:true,day_use:true,observatory:true,bubble_stay:true,wedding:true},mode:"mock"})}));
import { POST } from "../../../app/api/v1/[...path]/route";
let dir:string;
beforeEach(()=>{dir=fs.mkdtempSync(path.join(os.tmpdir(),"provenance-"));process.env.TEST_PROVENANCE_DIR=dir;process.env.NEXT_PUBLIC_API_BASE_URL="http://127.0.0.1:4188";});
afterEach(()=>{fs.rmSync(dir,{recursive:true,force:true});vi.unstubAllGlobals();for(const k of ["TEST_PROVENANCE_DIR","NEXT_PUBLIC_API_BASE_URL","NEXT_PUBLIC_PAYMENT_GATEWAY","WEBSITE_BOOKINGS_ENABLED"])delete process.env[k];});
const post=(parts:string[],body:object)=>POST(new NextRequest("http://localhost/api/v1/"+parts.join("/"),{method:"POST",body:JSON.stringify(body)}),{params:{path:parts}});
it.each(["event","day_use","observatory","bubble_stay","wedding"])("binds successful %s creation to its gateway",async product=>{
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY="mock";process.env.WEBSITE_BOOKINGS_ENABLED="mock";
 const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({success:true,data:{booking_reference:"reference",hold_expires_at:new Date(Date.now()+3600000).toISOString(),payment_expires_at:null}}),{status:201})).mockResolvedValue(new Response("{}"));vi.stubGlobal("fetch",fetcher);
 expect((await post(["bookings"],{product_type:product})).status).toBe(201);
 expect(fs.readFileSync(path.join(dir,"booking-provenance.json"),"utf8")).not.toContain("reference");
 process.env.WEBSITE_BOOKINGS_ENABLED="false";
 expect((await post(["bookings","reference","pay"],{gateway:"mock"})).status).toBe(200);
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY="paymob";
 expect((await post(["bookings","reference","pay"],{gateway:"paymob"})).status).toBe(403);
 expect((await post(["bookings","unknown","pay"],{gateway:"paymob"})).status).toBe(403);
 fs.writeFileSync(path.join(dir,"booking-provenance.json"),"broken");
 expect((await post(["bookings","reference","pay"],{gateway:"paymob"})).status).toBe(403);
});
it("blocks a live booking after switching to mock",async()=>{
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY="paymob";process.env.WEBSITE_BOOKINGS_ENABLED="true";
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{booking_reference:"live-ref",payment_expires_at:new Date(Date.now()+3600000).toISOString()}}),{status:201})));
 expect((await post(["bookings"],{product_type:"event"})).status).toBe(201);
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY="mock";process.env.WEBSITE_BOOKINGS_ENABLED="mock";
 expect((await post(["bookings","live-ref","pay"],{gateway:"mock"})).status).toBe(403);
});

it("does not forward creation when storage is unavailable",async()=>{
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY="mock";process.env.WEBSITE_BOOKINGS_ENABLED="mock";
 fs.rmSync(dir,{recursive:true}); const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 expect((await post(["bookings"],{product_type:"event"})).status).toBe(503);expect(fetcher).not.toHaveBeenCalled();
});
it.each([
 {status:'confirmed',total:'0.00',requires_payment:false},
 {status:'pending_payment',total:'10.00',requires_payment:true},
])('accepts valid $status creation with nullable deadlines',async booking=>{
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY='mock';process.env.WEBSITE_BOOKINGS_ENABLED='mock';
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{booking_reference:'nullable',...booking,hold_expires_at:null,payment_expires_at:null}}),{status:201})));
 expect((await post(['bookings'],{product_type:'event'})).status).toBe(201);
});
it.each(['rejected fetch', 'interrupted response body'])('warns against retry after %s during creation', async failure => {
 process.env.NEXT_PUBLIC_PAYMENT_GATEWAY='mock';process.env.WEBSITE_BOOKINGS_ENABLED='mock';
 const fetcher = failure === 'rejected fetch'
  ? vi.fn().mockRejectedValue(new Error('connection lost'))
  : vi.fn().mockResolvedValue(new Response(new ReadableStream({start(controller){controller.error(new Error('body interrupted'));}}),{status:201}));
 vi.stubGlobal('fetch',fetcher);
 const response=await post(['bookings'],{product_type:'day_use'});
 expect(response.status).toBe(503);
 expect((await response.json()).message).toBe('Booking may have been created, but payment is unavailable. Do not retry; contact support.');
 expect(response.headers.get('cache-control')).toBe('private, no-store');
 expect(fetcher).toHaveBeenCalledTimes(1);
});
