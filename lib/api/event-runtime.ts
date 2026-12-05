import type { EventAvailability, EventEdition, EventStatusOnly } from "./events";

const object = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const cap = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const text = (v: unknown): v is string => typeof v === "string";
const nullableText = (v: unknown) => v === null || text(v);
const money = (v: unknown) => text(v) && /^\d+(?:\.\d+)?$/.test(v);
const positiveId = (v: unknown) => cap(v) && (v as number) > 0;
const names = (v: Record<string, any>) => text(v.name_en) && text(v.name_ar);
const packageNames = (v: Record<string, any>) => text(v.package_name_en) && text(v.package_name_ar);
const nullableCap = (v: unknown) => v === null || cap(v);
const date = (v: unknown) => v === null || (typeof v === "string" && Number.isFinite(Date.parse(v)));
const dates = (v: Record<string, any>, keys: string[]) => keys.every(k => date(v[k]));
const optionalText = (v: unknown) => v === undefined || nullableText(v);
const optionalDates = (v: Record<string, any>, keys: string[]) => keys.every(k => v[k] === undefined || date(v[k]));
const sharedCapacity = (v: Record<string, any>) => (v.unlimited === undefined || typeof v.unlimited === "boolean") &&
  (cap(v.remaining_guest_capacity) || (v.remaining_guest_capacity === null && v.unlimited === true));
export function isEventDateOnly(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const timestamp = Date.parse(v + "T12:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0,10) === v;
}
const optionalDay = (v: unknown) => v == null || isEventDateOnly(v);
const schedule = (v: unknown) => v === undefined || (object(v) &&
  optionalDay(v.resolved_visit_date) && optionalDay(v.event_start_date) && optionalDay(v.event_end_date) &&
  ["visit_date_required","is_single_day","is_multi_day"].every(k => v[k] === undefined || typeof v[k] === "boolean") &&
  (v.timezone === undefined || typeof v.timezone === "string"));
const states = ["sales_not_open", "booking_open", "sold_out", "sales_closed", "archived", "cancelled"];
export function isEventLanding(v: unknown): v is EventEdition | EventStatusOnly {
  if (!object(v) || !states.includes(v.availability_state) || typeof v.slug !== "string" || typeof v.name_en !== "string" || typeof v.name_ar !== "string") return false;
  if (!positiveId(v.event_edition_id) || typeof v.public_sales_enabled !== "boolean" || typeof v.purchase_enabled !== "boolean") return false;
  if (v.availability_state === "archived" || v.availability_state === "cancelled") return v.purchase_enabled === false && typeof v.is_cancelled === "boolean";
  return Array.isArray(v.packages) && (v.gallery === undefined || Array.isArray(v.gallery)) && sharedCapacity(v) &&
    optionalText(v.description_en) && optionalText(v.description_ar) && optionalText(v.cover_url) && text(v.currency) &&
    schedule(v.schedule_meta) && (v.date_availability === undefined || Array.isArray(v.date_availability)) &&
    optionalDates(v, ["event_starts_at", "event_ends_at", "admission_opens_at", "admission_closes_at", "sales_opens_at", "sales_closes_at"]) &&
    (v.gallery === undefined || v.gallery.every((g: unknown) => object(g) && nullableText(g.url) && cap(g.sort_order))) &&
    v.packages.every((p: unknown) => object(p) && cap(p.id) && p.id > 0 && cap(p.guests_per_package) && p.guests_per_package > 0 && nullableCap(p.remaining_units) && nullableCap(p.max_purchasable_units) && money(p.website_price) && names(p) && optionalText(p.description_en) && optionalText(p.description_ar) && optionalText(p.image_url) && typeof p.is_active === "boolean" && typeof p.is_purchasable === "boolean");
}
export function isEventAvailability(v: unknown): v is EventAvailability {
  return object(v) && [...states, "feature_disabled"].includes(v.availability_state) && typeof v.sales_enabled === "boolean" && sharedCapacity(v) && Array.isArray(v.packages) && v.packages.every((p: unknown) => object(p) && cap(p.id) && p.id > 0 && nullableCap(p.remaining_units) && nullableCap(p.max_purchasable_units) && typeof p.is_purchasable === "boolean");
}
export function isEventBooking(v: unknown): boolean {
  if (!object(v) || v.product_type !== "event" || typeof v.booking_reference !== "string" || !v.booking_reference || typeof v.booking_code !== "string" || !v.booking_code || typeof v.status !== "string" || typeof v.total !== "string" || !/^\d+(?:\.\d+)?$/.test(v.total) || typeof v.currency !== "string" || !cap(v.guests) || !date(v.hold_expires_at) || !date(v.payment_expires_at)) return false;
  if (v.event_edition != null && (!object(v.event_edition) || !names(v.event_edition) || !dates(v.event_edition, ["event_starts_at", "admission_opens_at"]))) return false;
  if (v.event_items !== undefined && (!Array.isArray(v.event_items) || !v.event_items.every((item: unknown) => object(item) && positiveId(item.package_id) && packageNames(item) && cap(item.quantity_purchased) && cap(item.quantity_active) && item.quantity_active <= item.quantity_purchased && (item.quantity_cancelled === undefined || cap(item.quantity_cancelled)) && positiveId(item.guests_per_package) && money(item.applied_unit_price) && money(item.line_subtotal) && (item.currency === undefined || text(item.currency))))) return false;
  if (v.tickets !== undefined && (!Array.isArray(v.tickets) || !v.tickets.every((t: unknown) => object(t) && typeof t.ticket_code === "string" && !!t.ticket_code && nullableText(t.package_name_en) && nullableText(t.package_name_ar) && (t.guests_per_package === null || positiveId(t.guests_per_package)) && ["valid", "invalidated"].includes(t.status) && (t.valid_from == null || date(t.valid_from)) && (t.valid_to == null || date(t.valid_to))))) return false;
  return true;
}

/** Validate all fields rendered by the public announcement and its preview. */
export function isEventAnnouncement(v: unknown, preview = false): boolean {
  if (!object(v) || !["card", "banner"].includes(v.type)) return false;
  const title = preview ? nullableText : text;
  return title(v.title_en) && title(v.title_ar) && nullableText(v.description_en) && nullableText(v.description_ar) && nullableText(v.image_url) &&
    (preview ? nullableText(v.landing_path) && nullableText(v.edition_slug) : text(v.landing_path) && text(v.edition_slug));
}
