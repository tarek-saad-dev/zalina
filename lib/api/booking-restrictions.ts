import { apiFetch } from "./client";
import { resolveApiLocale } from "./locale";
import { ApiError } from "./types";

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

/** UTC arithmetic is used only as a neutral calendar-day index, never a local timestamp. */
export function shiftCalendarDate(date: string, days: number): string {
  if (!Number.isSafeInteger(days)) throw new Error("Invalid calendar offset");
  return dateString(parseDate(date) + days * DAY);
}
export function cairoToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function calendarMonthRange(year:number, month:number) {
  const from = `${String(year).padStart(4,"0")}-${String(month).padStart(2,"0")}-01`;
  parseDate(from);
  const end = new Date(parseDate(from));
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return {from,to:dateString(end.getTime())};
}
export function occupiedNightRange(checkIn:string,checkOut:string) {
  if (parseDate(checkOut)<=parseDate(checkIn)) throw new Error("Invalid stay range");
  return {from:checkIn,to:shiftCalendarDate(checkOut,-1)};
}
export const restrictionMessage = (locale:string, stay=false) => stay
  ? locale==="ar"?"فترة الاقامة المحددة تشمل تاريخا غير متاح. يرجى اختيار تواريخ اخرى.":"Your selected stay includes an unavailable date. Please choose alternative dates."
  : locale==="ar"?"هذا التاريخ غير متاح بسبب وجود فعالية مجدولة. يرجى اختيار تاريخ اخر.":"This date is unavailable due to a scheduled event. Please select another date.";
export function isEventRestrictionError(error:unknown): error is ApiError & {status:409;code:"EVENT_BOOKING_RESTRICTED"} {
  return error instanceof ApiError && error.status===409 && error.code==="EVENT_BOOKING_RESTRICTED";
}

const pending = new Map<string, Promise<RestrictedDate[]>>();
let retryUntil = 0;
export function restrictionRetryDelay(now=Date.now()):number {return Math.max(0,retryUntil-now);}
function rememberThrottle(error:unknown) {
  if (!(error instanceof ApiError) || error.status!==429) return;
  const raw=error.retryAfter?.trim();
  const now=Date.now();
  const delay=raw&&/^\d+$/.test(raw)?Number(raw)*1000:raw?Date.parse(raw)-now:NaN;
  retryUntil=Math.max(retryUntil,now+(Number.isFinite(delay)?Math.max(1000,delay):30000));
}

/** Only matching, complete contract responses can verify a range. */
export function getBookingRestrictions(product: RestrictionProduct, from: string, to: string, locale?: string): Promise<RestrictedDate[]> {
  if (restrictionRanges(from, to).length !== 1) return Promise.reject(new Error("Restriction range exceeds 92 dates"));
  const language = resolveApiLocale(locale);
  const key = `${product}:${from}:${to}:${language}`;
  const existing = pending.get(key);
  if (existing) return existing;
  if (restrictionRetryDelay()>0) return Promise.reject(new ApiError("Availability temporarily rate limited",429,undefined,undefined,String(Math.ceil(restrictionRetryDelay()/1000))));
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
  }).catch(error=>{rememberThrottle(error);throw error;}).finally(() => { pending.delete(key); });
  pending.set(key, request);
  return request;
}

/** Sequential bounded requests avoid a burst for a multi-month stay. No settled response is cached. */
export async function verifyRestrictionRange(product:RestrictionProduct,from:string,to:string,locale?:string):Promise<RestrictedDate[]> {
  const result:RestrictedDate[]=[];
  for(const range of restrictionRanges(from,to)) result.push(...await getBookingRestrictions(product,range.from,range.to,locale));
  return result;
}
