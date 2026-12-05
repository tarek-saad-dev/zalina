import { apiFetch } from "./client";
import { resolveApiLocale } from "./locale";

export type RestrictionProduct = "day_use" | "observatory" | "bubble_stay" | "wedding";
export interface RestrictedDate {
  date: string;
  available: false;
  reason_code: "EVENT_BOOKING_RESTRICTED";
  message: string;
}

const DAY = 86_400_000;
function parseDate(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid calendar date");
  const time = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new Error("Invalid calendar date");
  return time;
}
function dateString(time: number): string { return new Date(time).toISOString().slice(0, 10); }

/** Inclusive date ranges, with no browser-local timezone conversion. */
export function restrictionRanges(from: string, to: string): Array<{from: string; to: string}> {
  const start = parseDate(from);
  const end = parseDate(to);
  if (end < start) throw new Error("Invalid calendar range");
  const ranges = [];
  for (let cursor = start; cursor <= end; cursor += 92 * DAY) {
    ranges.push({ from: dateString(cursor), to: dateString(Math.min(cursor + 91 * DAY, end)) });
  }
  return ranges;
}

const pending = new Map<string, Promise<RestrictedDate[]>>();

/** Only matching, complete contract responses can verify a range. */
export function getBookingRestrictions(product: RestrictionProduct, from: string, to: string, locale?: string): Promise<RestrictedDate[]> {
  if (restrictionRanges(from, to).length !== 1) return Promise.reject(new Error("Restriction range exceeds 92 dates"));
  const language = resolveApiLocale(locale);
  const key = `${product}:${from}:${to}:${language}`;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = apiFetch<unknown>("/booking-restrictions", {
    locale: language, cache: "no-store", unwrap: false,
    searchParams: { product_type: product, from, to },
  }).then(value => {
    if (!value || typeof value !== "object") throw new Error("Invalid restriction response");
    const envelope = value as Record<string, unknown>;
    if (envelope.success !== true || !envelope.data || typeof envelope.data !== "object") throw new Error("Invalid restriction response");
    const data = envelope.data as Record<string, unknown>;
    if (data.product_type !== product || data.timezone !== "Africa/Cairo" || data.from !== from || data.to !== to || !Array.isArray(data.restricted_dates)) throw new Error("Invalid restriction response");
    const seen = new Set<string>();
    return data.restricted_dates.map((item: unknown) => {
      if (!item || typeof item !== "object") throw new Error("Invalid restricted date");
      const entry = item as Record<string, unknown>;
      if (typeof entry.date !== "string" || entry.date < from || entry.date > to || entry.available !== false || entry.reason_code !== "EVENT_BOOKING_RESTRICTED" || typeof entry.message !== "string" || seen.has(entry.date)) throw new Error("Invalid restricted date");
      parseDate(entry.date);
      seen.add(entry.date);
      return entry as unknown as RestrictedDate;
    });
  }).finally(() => { pending.delete(key); });
  pending.set(key, request);
  return request;
}
