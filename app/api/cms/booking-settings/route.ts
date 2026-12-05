import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { cmsConfigured, isCmsAdmin, safeCmsOrigin } from "@/lib/static-cms/auth";
import { readBookingSettings, saveBookingSettings, effectiveBookingSettings } from "@/lib/static-cms/booking-settings";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"no-store"};
function deny(req: NextRequest, write = false) {
 if (!cmsConfigured()) return NextResponse.json({message:"CMS not configured"}, {status:503, headers});
 if (!isCmsAdmin(req)) return NextResponse.json({message:"CMS sign-in required"}, {status:401, headers});
 if (write && !safeCmsOrigin(req)) return NextResponse.json({message:"Invalid origin"}, {status:403, headers});
 return null;
}
function response() {
 const env = process.env;
 const buildGateway = process.env.NEXT_PUBLIC_PAYMENT_GATEWAY;
 return {settings:readBookingSettings(), effective:effectiveBookingSettings(), capabilities:{mock:env.WEBSITE_BOOKINGS_ENABLED === "mock" && env.NEXT_PUBLIC_PAYMENT_GATEWAY === "mock" && buildGateway === "mock", live:env.WEBSITE_BOOKINGS_ENABLED === "true" && env.NEXT_PUBLIC_PAYMENT_GATEWAY !== "mock" && buildGateway !== "mock"}};
}
export async function GET(req: NextRequest) {
 const error=deny(req); if(error)return error;
 try { return NextResponse.json(response(), {headers}); } catch { return NextResponse.json({message:"Booking settings unavailable"},{status:503,headers}); }
}
export async function PATCH(req: NextRequest) {
 const error=deny(req,true); if(error)return error;
 try {
  const raw=await req.text(); if(raw.length>4096) return NextResponse.json({message:"Invalid settings"},{status:422,headers});
  const input=JSON.parse(raw);
  if(!input || typeof input!=="object" || Array.isArray(input) || Object.keys(input).sort().join()!=="choice,confirmLive,version") throw new Error("Invalid settings");
  saveBookingSettings(input.version,input.choice,input.confirmLive);
  for(const locale of ["ar","en"]) revalidatePath(`/${locale}`, "layout");
  return NextResponse.json(response(),{headers});
 } catch(e) { const message=e instanceof Error?e.message:"Invalid settings"; return NextResponse.json({message:message === "Conflict" ? "Settings changed; reload before saving" : message === "Invalid settings" || e instanceof SyntaxError ? "Invalid settings" : "Booking settings unavailable"},{status:message === "Conflict"?409:message === "Invalid settings" || e instanceof SyntaxError?422:503,headers}); }
}
