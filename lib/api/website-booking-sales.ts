/** Server-owned launch gate. Default closed; normal sales still require exact true. */
export function websiteMockBookingsEnabled(value=process.env.WEBSITE_BOOKINGS_ENABLED,gateway=process.env.NEXT_PUBLIC_PAYMENT_GATEWAY):boolean {
  return value==="mock" && gateway==="mock";
}
export function websiteBookingsEnabled(value=process.env.WEBSITE_BOOKINGS_ENABLED,gateway=process.env.NEXT_PUBLIC_PAYMENT_GATEWAY):boolean {
  return value==="true" || websiteMockBookingsEnabled(value,gateway);
}
/** All new booking creation is paused unless explicitly enabled. */
export function isWebsiteBookingCreateBlocked(method:string,path:string[],enabled=process.env.WEBSITE_BOOKINGS_ENABLED,gateway=process.env.NEXT_PUBLIC_PAYMENT_GATEWAY):boolean {
  return method==="POST" && path.length===1 && path[0]==="bookings" && !websiteBookingsEnabled(enabled,gateway);
}
/** Test mode must never initiate a real payment via this website proxy. */
export function isWebsiteMockPaymentBlocked(method:string,path:string[],body:string,mode=process.env.WEBSITE_BOOKINGS_ENABLED,gateway=process.env.NEXT_PUBLIC_PAYMENT_GATEWAY):boolean {
  if(mode!=="mock" || method!=="POST" || path.length!==3 || path[0]!=="bookings" || path[2]!=="pay")return false;
  if(!websiteMockBookingsEnabled(mode,gateway))return true;
  try{
    const parsed:unknown=JSON.parse(body);
    return !parsed || typeof parsed!=="object" || Array.isArray(parsed) || (parsed as Record<string,unknown>).gateway!=="mock";
  }catch{return true;}
}

export type WebsiteProduct = "event" | "day_use" | "observatory" | "bubble_stay" | "wedding";
const flags: Record<WebsiteProduct, string> = {
  event: "WEBSITE_BOOKING_EVENTS_ENABLED", day_use: "WEBSITE_BOOKING_DAY_USE_ENABLED",
  observatory: "WEBSITE_BOOKING_OBSERVATORY_ENABLED", bubble_stay: "WEBSITE_BOOKING_CABIN_STAY_ENABLED",
  wedding: "WEBSITE_BOOKING_WEDDINGS_ENABLED",
};
export function websiteBookingPolicy(env: Readonly<Record<string, string | undefined>> = process.env): Record<WebsiteProduct, boolean> {
  const mock = env.WEBSITE_BOOKINGS_ENABLED === "mock" && env.NEXT_PUBLIC_PAYMENT_GATEWAY === "mock";
  const master = env.WEBSITE_BOOKINGS_ENABLED === "true" || mock;
  return Object.fromEntries((Object.keys(flags) as WebsiteProduct[]).map(type => {
    const flag = env[flags[type]];
    const fallback = mock || (type === "observatory" ? env.OBSERVATORY_SALES_ENABLED === "true" : type !== "bubble_stay");
    return [type, master && (flag === undefined ? fallback : flag === "true")];
  })) as Record<WebsiteProduct, boolean>;
}
export function isWebsiteProductCreateBlocked(method: string, path: string[], body: string, policy = websiteBookingPolicy()): boolean {
  if (method !== "POST" || path.length !== 1 || path[0] !== "bookings") return false;
  try {
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return true;
    const type = (parsed as Record<string, unknown>).product_type;
    return typeof type !== "string" || !Object.prototype.hasOwnProperty.call(policy, type) || !policy[type as WebsiteProduct];
  } catch { return true; }
}

/** Payment recovery is allowed only with the server's supported gateway. A stale
 * client cannot prove which gateway an existing booking used. */
export function isWebsitePaymentGatewayBlocked(method: string, path: string[], body: string, runtimeGateway: string | undefined, buildGateway: string | undefined): boolean {
  if (method !== "POST" || path.length !== 3 || path[0] !== "bookings" || path[2] !== "pay") return false;
  if ((runtimeGateway !== "mock" && runtimeGateway !== "paymob") || runtimeGateway !== buildGateway) return true;
  try {
    const parsed: unknown = JSON.parse(body);
    return !parsed || typeof parsed !== "object" || Array.isArray(parsed) || (parsed as Record<string, unknown>).gateway !== runtimeGateway;
  } catch { return true; }
}
