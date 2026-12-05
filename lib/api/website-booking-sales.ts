/** Server-owned launch gate. Never use a NEXT_PUBLIC variable or trust a request flag. */
export function websiteBookingsEnabled(value = process.env.WEBSITE_BOOKINGS_ENABLED): boolean {
  return value === "true";
}

/** All new booking creation is paused; existing booking status/pay recovery is unaffected. */
export function isWebsiteBookingCreateBlocked(method: string, path: string[], enabled = process.env.WEBSITE_BOOKINGS_ENABLED): boolean {
  return method === "POST" && path.length === 1 && path[0] === "bookings" && !websiteBookingsEnabled(enabled);
}
