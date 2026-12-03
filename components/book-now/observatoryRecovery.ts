import type { ApiBooking } from "@/lib/api";
import { isDurableTerminalBooking } from "@/components/booking-status/bookingStatusModel";

export const OBSERVATORY_MARKER = "zalina.observatory.create.pending";
export const OBSERVATORY_LOCK = "zalina.observatory.create";

/** Release only an identified create after an authoritative matching terminal response. */
export async function releaseObservatoryMarker(booking: ApiBooking): Promise<void> {
  if (booking.product_type !== "observatory" || !isDurableTerminalBooking(booking) || !navigator.locks?.request) return;
  try {
    await navigator.locks.request(OBSERVATORY_LOCK, () => {
      const raw = window.localStorage.getItem(OBSERVATORY_MARKER);
      if (!raw) return;
      const marker = JSON.parse(raw);
      if (marker.version !== 1 || marker.reference !== booking.booking_reference || marker.code !== booking.booking_code) return;
      if (window.localStorage.getItem(OBSERVATORY_MARKER) === raw) window.localStorage.removeItem(OBSERVATORY_MARKER);
    });
  } catch {
    // Unknown, legacy, or inaccessible markers remain blocked for support recovery.
  }
}
