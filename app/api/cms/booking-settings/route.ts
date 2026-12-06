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
 return {settings:readBookingSettings(), effective:effectiveBookingSettings(), capabilities:{mock:env.WEBSITE_BOOKINGS_ENABLED === "mock" && env.NEXT_PUBLIC_PAYMENT_GATEWAY === "mock" && buildGateway === "mock", live:env.WEBSITE_BOOKINGS_ENABLED === "true" && env.NEXT_PUBLIC_PAYMENT_GATEWAY === "paymob" && buildGateway === "paymob"}};
}
export async function GET(req: NextRequest) {
 const error=deny(req); if(error)return error;
 try { return NextResponse.json(response(), {headers}); } catch { return NextResponse.json({message:"Booking settings unavailable"},{status:503,headers}); }
}
async function boundedBody(req: NextRequest): Promise<string> {
 const reader = req.body?.getReader();
 if (!reader) throw new Error("Invalid settings");
 const chunks: Uint8Array[] = [];
 let size = 0;
 try {
  while (true) {
   const {done, value} = await reader.read();
   if (done) break;
   size += value.byteLength;
   if (size > 4096) { await reader.cancel(); throw new Error("Invalid settings"); }
   chunks.push(value);
  }
 } finally { reader.releaseLock(); }
 return Buffer.concat(chunks).toString("utf8");
}
export async function PATCH(req: NextRequest) {
 const error=deny(req,true); if(error)return error;
 try {
  const raw=await boundedBody(req);
  const input=JSON.parse(raw);
  if(!input || typeof input!=="object" || Array.isArray(input) || Object.keys(input).sort().join()!=="choice,confirmLive,version") throw new Error("Invalid settings");
  if (typeof input.confirmLive !== "boolean") throw new Error("Invalid settings");
  const {capabilities} = response();
  if ((input.choice?.mode === "mock" && !capabilities.mock) ||
      (input.choice?.mode === "live" && !capabilities.live) ||
      (input.choice === null && capabilities.live && input.confirmLive !== true)) throw new Error("Invalid settings");
  saveBookingSettings(input.version,input.choice,input.confirmLive);
  for(const locale of ["ar","en"]) revalidatePath(`/${locale}`, "layout");
  return NextResponse.json(response(),{headers});
 } catch(e) { const message=e instanceof Error?e.message:"Invalid settings"; return NextResponse.json({message:message === "Conflict" ? "Settings changed; reload before saving" : message === "Invalid settings" || e instanceof SyntaxError ? "Invalid settings" : "Booking settings unavailable"},{status:message === "Conflict"?409:message === "Invalid settings" || e instanceof SyntaxError?422:503,headers}); }
}
