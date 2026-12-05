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
