import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
vi.mock("server-only",()=>({}));
vi.mock("../store",()=>({cmsDirectory:()=>process.env.TEST_BOOKING_DIR || null}));
import { bookingProducts, effectiveBookingSettings, readBookingSettings, saveBookingSettings } from "../booking-settings";
const env = {WEBSITE_BOOKINGS_ENABLED:"mock",NEXT_PUBLIC_PAYMENT_GATEWAY:"mock"};
let dir:string;
beforeEach(()=>{dir=fs.mkdtempSync(path.join(os.tmpdir(),"booking-settings-"));process.env.TEST_BOOKING_DIR=dir; saveBookingSettings(0,{mode:"closed",products:Object.fromEntries(bookingProducts.map(k=>[k,false]))},false);});
afterEach(()=>{delete process.env.TEST_BOOKING_DIR;fs.rmSync(dir,{recursive:true,force:true});});
const choice=()=>({mode:"mock" as const,products:Object.fromEntries(bookingProducts.map(k=>[k,true])) as Record<typeof bookingProducts[number],boolean>});
describe("CMS booking settings",()=>{
 it("persists changes, detects conflicts and retains bounded audit",()=>{let version=1; for(let i=0;i<35;i++) version=saveBookingSettings(version,choice(),false).version; expect(readBookingSettings().audit).toHaveLength(30); expect(()=>saveBookingSettings(1,choice(),false)).toThrow("Conflict"); expect(fs.statSync(path.join(dir,"booking-settings.json")).mode & 0o777).toBe(0o600);});
 it.each(bookingProducts)("restricts %s independently",product=>{const c=choice();c.products[product]=false;saveBookingSettings(1,c,false);const policy=effectiveBookingSettings(env).policy;expect(policy[product]).toBe(false);for(const other of bookingProducts.filter(k=>k!==product))expect(policy[other]).toBe(true);});
 it("enforces environment ceiling and gateway mismatch",()=>{saveBookingSettings(1,choice(),false);expect(Object.values(effectiveBookingSettings({...env,WEBSITE_BOOKINGS_ENABLED:"false"}).policy).every(x=>!x)).toBe(true);expect(Object.values(effectiveBookingSettings({...env,NEXT_PUBLIC_PAYMENT_GATEWAY:"paymob"}).policy).every(x=>!x)).toBe(true);expect(effectiveBookingSettings({...env,WEBSITE_BOOKING_EVENTS_ENABLED:"invalid"}).policy.event).toBe(false);});
 it("requires explicit live confirmation and fails closed on corruption",()=>{expect(()=>saveBookingSettings(1,{...choice(),mode:"live"},false)).toThrow();fs.writeFileSync(path.join(dir,"booking-settings.json"),"invalid");expect(effectiveBookingSettings(env).mode).toBe("closed");});
 it("rejects malformed mode and confirmation without writing",()=>{
  expect(()=>saveBookingSettings(1,{...choice(),mode:["mock"]},false)).toThrow("Invalid settings");
  expect(()=>saveBookingSettings(1,choice(),"false")).toThrow("Invalid settings");
  expect(readBookingSettings().version).toBe(1);
 });
 it("stays closed after storage loss",()=>{fs.unlinkSync(path.join(dir,"booking-settings.json")); expect(effectiveBookingSettings(env).mode).toBe("closed"); fs.rmSync(dir,{recursive:true}); expect(effectiveBookingSettings(env).mode).toBe("closed"); expect(readBookingSettings().version).toBe(0); expect(()=>saveBookingSettings(0,choice(),false)).toThrow();});
 it("resets to environment defaults",()=>{saveBookingSettings(1,choice(),false);saveBookingSettings(2,null,false);expect(readBookingSettings().choice).toBeNull();expect(effectiveBookingSettings(env).policy.event).toBe(true);});
});
