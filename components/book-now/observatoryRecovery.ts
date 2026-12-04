import type { ApiBooking } from "@/lib/api";
import { isDurableTerminalBooking } from "@/components/booking-status/bookingStatusModel";

export const OBSERVATORY_MARKER = "zalina.observatory.create.pending";
export const OBSERVATORY_LOCK = "zalina.observatory.create";

function parseMarker(raw: string | null): { version: 1; reference: string; code: string } | null {
  try {
    if (!raw) return null;
    const marker = JSON.parse(raw);
    if (!marker || typeof marker !== "object" || Array.isArray(marker) ||
        Object.keys(marker).sort().join(",") !== "code,reference,version" || marker.version !== 1 ||
        typeof marker.reference !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(marker.reference) ||
        typeof marker.code !== "string" || !/^[A-Za-z0-9-]{1,128}$/.test(marker.code)) return null;
    return marker;
  } catch { return null; }
}

export function readObservatoryMarker(): { version: 1; reference: string; code: string } | null {
  try { return parseMarker(window.localStorage.getItem(OBSERVATORY_MARKER)); } catch { return null; }
}

/** Release only an identified create after an authoritative matching terminal response. */
export async function releaseObservatoryMarker(booking: ApiBooking): Promise<void> {
  if (booking.product_type !== "observatory" || !isDurableTerminalBooking(booking) || !navigator.locks?.request) return;
  try {
    await navigator.locks.request(OBSERVATORY_LOCK, () => {
      const raw = window.localStorage.getItem(OBSERVATORY_MARKER);
      if (!raw) return;
      const marker = parseMarker(raw);
      if (!marker || marker.version !== 1 || marker.reference !== booking.booking_reference || marker.code !== booking.booking_code) return;
      if (window.localStorage.getItem(OBSERVATORY_MARKER) === raw) window.localStorage.removeItem(OBSERVATORY_MARKER);
    });
  } catch {
    // Unknown, legacy, or inaccessible markers remain blocked for support recovery.
  }
}

/** Capture the marker before support confirmation; never clear a different attempt. */
export function readObservatoryResetSnapshot(): string | null {
  try { return window.localStorage.getItem(OBSERVATORY_MARKER); } catch { return null; }
}

export async function clearObservatoryMarkerAfterSupport(expected: string | null): Promise<boolean> {
  if (!expected) return false;
  try {
    if (!navigator.locks?.request) return false;
    return await navigator.locks.request(OBSERVATORY_LOCK, { ifAvailable: true }, (lock) => {
      if (!lock || window.localStorage.getItem(OBSERVATORY_MARKER) !== expected) return false;
      window.localStorage.removeItem(OBSERVATORY_MARKER);
      return window.localStorage.getItem(OBSERVATORY_MARKER) === null;
    });
  } catch { return false; }
}
