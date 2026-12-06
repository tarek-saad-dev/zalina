import { prepareProvenance, recordProvenance, hasProvenance, withProvenanceLock } from "@/lib/static-cms/booking-provenance";
import { effectiveBookingSettings } from "@/lib/static-cms/booking-settings";
import { NextRequest, NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/api/config";
import { isWebsiteProductCreateBlocked, isWebsitePaymentGatewayBlocked, isWebsiteMockPaymentBlocked } from "@/lib/api/website-booking-sales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function upstreamBase(): string {
  return getApiBaseUrl();
}

async function proxy(req: NextRequest, pathParts: string[]) {
  const sensitive = ["events", "bookings", "tickets", "booking-restrictions"].includes(pathParts[0]);
  const privacyHeaders = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  };
  try {
    const creationGateway = process.env["NEXT_PUBLIC_PAYMENT_GATEWAY"];
    const target = new URL(
      `/api/v1/${pathParts.map(encodeURIComponent).join("/")}`,
      `${upstreamBase()}/`
    );
    target.search = req.nextUrl.search;

    const headers = new Headers();
    const accept = req.headers.get("accept");
    const acceptLanguage = req.headers.get("accept-language");
    const contentType = req.headers.get("content-type");
    if (accept) headers.set("Accept", accept);
    else headers.set("Accept", "application/json");
    if (acceptLanguage) headers.set("Accept-Language", acceptLanguage);
    if (contentType) headers.set("Content-Type", contentType);
    const previewToken = req.headers.get("x-event-preview-token");
    if (previewToken && pathParts[0] === "events" && pathParts[1] === "preview" &&
        pathParts.length === 3 && ["landing", "card", "banner"].includes(pathParts[2])) {
      headers.set("X-Event-Preview-Token", previewToken);
    }

    // Do not forward Origin / Cookie — upstream currently 500s on
    // Origin: http://localhost:3000 for POST /bookings.
    const init: RequestInit = {
      method: req.method,
      headers,
      cache: "no-store",
    };

    if (req.method !== "GET" && req.method !== "HEAD") {
      const body = await req.text();
      const runtimeEnv = process.env;
      const snapshot = effectiveBookingSettings();
      if (isWebsiteProductCreateBlocked(req.method, pathParts, body, snapshot.policy)) {
        return NextResponse.json({ success: false, code: "WEBSITE_BOOKING_CLOSED", message: "Booking unavailable." }, { status: 403, headers: privacyHeaders });
      }
      if ((isWebsitePaymentGatewayBlocked(req.method, pathParts, body, runtimeEnv["NEXT_PUBLIC_PAYMENT_GATEWAY"], process.env.NEXT_PUBLIC_PAYMENT_GATEWAY) || isWebsiteMockPaymentBlocked(req.method, pathParts, body, runtimeEnv.WEBSITE_BOOKINGS_ENABLED, runtimeEnv["NEXT_PUBLIC_PAYMENT_GATEWAY"]))) {
        return NextResponse.json({ success: false, message: "Booking or payment unavailable. For an existing booking, contact support to recover payment." }, { status: 403, headers: privacyHeaders });
      }
      const pay = req.method === "POST" && pathParts.length === 3 && pathParts[0] === "bookings" && pathParts[2] === "pay";
      if (pay && !hasProvenance(pathParts[1], runtimeEnv["NEXT_PUBLIC_PAYMENT_GATEWAY"])) {
        return NextResponse.json({success:false, message:"Payment unavailable. Contact support to recover this booking."}, {status:403, headers:privacyHeaders});
      }
      init.body = body;
    }

    const create = req.method === "POST" && pathParts.length === 1 && pathParts[0] === "bookings";
    const requestUpstream = async () => {
      if (create) {
        if (isWebsiteProductCreateBlocked(req.method, pathParts, init.body as string, effectiveBookingSettings().policy)) {
          return { error: NextResponse.json({ success: false, code: "WEBSITE_BOOKING_CLOSED", message: "Booking unavailable." }, { status: 403, headers: privacyHeaders }) };
        }
        try { prepareProvenance(); } catch { return { error: NextResponse.json({success:false, message:"Booking unavailable. Contact support."}, {status:503, headers:privacyHeaders}) }; }
      }
      let upstream: Response;
      let body: ArrayBuffer;
      try {
        upstream = await fetch(target.toString(), init);
        body = await upstream.arrayBuffer();
      } catch (error) {
        if (!create) throw error;
        return { error: NextResponse.json({success:false, message:"Booking may have been created, but payment is unavailable. Do not retry; contact support."}, {status:503, headers:privacyHeaders}) };
      }
      if (create && upstream.ok) {
        try { recordProvenance(JSON.parse(Buffer.from(body).toString("utf8")), creationGateway); }
        catch { return { error: NextResponse.json({success:false, message:"Booking may have been created, but payment is unavailable. Do not retry; contact support."}, {status:503, headers:privacyHeaders}) }; }
      }
      return { upstream, body };
    };
    let result;
    if (create) {
      try { result = await withProvenanceLock(requestUpstream); }
      catch { return NextResponse.json({success:false, message:"Booking unavailable. Contact support."}, {status:503, headers:privacyHeaders}); }
    } else result = await requestUpstream();
    if (result.error) return result.error;
    const { upstream, body } = result;
    if (!upstream || !body) throw new Error("Missing upstream response");

    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) responseHeaders.set("Content-Type", upstreamType);
    if (sensitive) {
      for (const [name, value] of Object.entries(privacyHeaders)) responseHeaders.set(name, value);
    }
    const retryAfter = upstream.headers.get("Retry-After");
    if (retryAfter) responseHeaders.set("Retry-After", retryAfter);
    const requestId =
      upstream.headers.get("X-Request-Id") ??
      upstream.headers.get("x-request-id");
    if (requestId) responseHeaders.set("X-Request-Id", requestId);

    return new NextResponse(body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Unable to reach the booking API. Please try again.",
      },
      { status: 502, ...(sensitive ? { headers: privacyHeaders } : {}) }
    );
  }
}

type Ctx = { params: { path: string[] } };

export async function GET(req: NextRequest, ctx: Ctx) {
  return proxy(req, ctx.params.path ?? []);
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return proxy(req, ctx.params.path ?? []);
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  return proxy(req, ctx.params.path ?? []);
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  return proxy(req, ctx.params.path ?? []);
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  return proxy(req, ctx.params.path ?? []);
}
