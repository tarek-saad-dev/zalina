import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../store", () => ({ cmsDirectory: () => process.env.TEST_BOOKING_DIR || null }));
import { makeSession } from "../auth";
import { GET, PATCH } from "../../../app/api/cms/booking-settings/route";
import { bookingProducts } from "../booking-settings";
let root: string;
const url = "http://localhost/api/cms/booking-settings";
function request(method: string, body?: string, authenticated = true, origin = "http://localhost") {
 return new NextRequest(url, { method, headers: { ...(authenticated ? {cookie:`zalina_cms_session=${makeSession()}`} : {}), origin }, ...(body === undefined ? {} : {body}) });
}
const choice = {mode:"mock", products:Object.fromEntries(bookingProducts.map(k=>[k,true]))};
beforeEach(() => { root=fs.mkdtempSync(path.join(os.tmpdir(),"cms-route-")); process.env.TEST_BOOKING_DIR=path.join(root,"fresh"); process.env.ZALINA_CMS_PASSWORD_HASH=`scrypt:${"a".repeat(32)}:${"b".repeat(128)}`; process.env.ZALINA_CMS_SESSION_SECRET="x".repeat(32); process.env.WEBSITE_BOOKINGS_ENABLED="mock"; process.env.NEXT_PUBLIC_PAYMENT_GATEWAY="mock"; });
afterEach(() => { for(const key of ["TEST_BOOKING_DIR","ZALINA_CMS_PASSWORD_HASH","ZALINA_CMS_SESSION_SECRET","WEBSITE_BOOKINGS_ENABLED","NEXT_PUBLIC_PAYMENT_GATEWAY"]) delete process.env[key]; fs.rmSync(root,{recursive:true,force:true}); });
describe("booking settings HTTP handlers", () => {
 it("requires authentication and origin, and rejects invalid and oversized requests without writes", async () => {
  expect((await GET(request("GET",undefined,false))).status).toBe(401);
  expect((await PATCH(request("PATCH","{}",true,"http://evil.test"))).status).toBe(403);
  expect((await PATCH(request("PATCH",JSON.stringify({version:0,choice:{...choice,mode:["mock"]},confirmLive:false})))).status).toBe(422);
  expect((await PATCH(request("PATCH","x".repeat(5000)))).status).toBe(422);
  expect(fs.existsSync(process.env.TEST_BOOKING_DIR!)).toBe(false);
 });
 it("reads fresh storage without creating it, saves, and rejects stale versions", async () => {
  expect((await GET(request("GET"))).status).toBe(200);
  expect(fs.existsSync(process.env.TEST_BOOKING_DIR!)).toBe(false);
  const body=JSON.stringify({version:0,choice:{...choice,mode:"closed"},confirmLive:false});
  expect((await PATCH(request("PATCH",body))).status).toBe(200);
  const file=path.join(process.env.TEST_BOOKING_DIR!,"booking-settings.json"); const saved=fs.readFileSync(file,"utf8");
  expect((await PATCH(request("PATCH",body))).status).toBe(409);
  expect(fs.readFileSync(file,"utf8")).toBe(saved);
 });
});
