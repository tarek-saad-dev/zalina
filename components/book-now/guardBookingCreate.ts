import { ApiError } from "@/lib/api";

/** A durable marker and browser lock prevent a second POST after an uncertain outcome. */
export async function guardBookingCreate<T>(product: string, create: () => Promise<T>, persist: (result: T) => void): Promise<T> {
  if (typeof window === "undefined") { const result = await create(); persist(result); return result; }
  const key = `zalina.${product}.create.pending`;
  if (!navigator.locks?.request) throw new TypeError("Booking creation unavailable");
  return navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new TypeError("Booking creation already in progress");
    try {
      if (window.localStorage.getItem(key)) throw new Error("Pending booking");
      window.localStorage.setItem(key, "pending");
      if (window.localStorage.getItem(key) !== "pending") throw new Error("Marker unavailable");
    } catch { throw new TypeError("Booking creation requires support"); }
    let result: T;
    try {
      result = await create();
    } catch (error) {
      // Only a definitive client rejection is safe to retry. Server and transport
      // failures may have occurred after the upstream created the booking.
      if (error instanceof ApiError && ([409, 422, 429].includes(error.status) || (error.status === 403 && error.code === "WEBSITE_BOOKING_CLOSED"))) {
        try { window.localStorage.removeItem(key); } catch { throw new TypeError("Booking creation requires support"); }
        throw error;
      }
      throw new TypeError("Booking creation requires support");
    }
    try {
      persist(result);
      window.localStorage.removeItem(key);
    } catch { throw new TypeError("Booking creation requires support"); }
    return result;
  });
}
