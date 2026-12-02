import { apiFetch } from "./client";
import { resolveApiLocale } from "./locale";

/** Public singleton catalog; this is not a Day Use subtype. */
export interface ObservatoryProduct {
  id: number;
  slug: string;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  price_per_guest: string;
  currency: string;
  is_active: true;
  product_type: "observatory";
  has_subtypes: false;
}

export interface CreateObservatoryBookingPayload {
  product_type: "observatory";
  visit_date: string;
  guests: number;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
}

/** Null is the documented inactive/unpriced response. Invalid wire data
 * is a contract error, not a successful empty catalog. Fail closed.
 */
export function normalizeObservatoryProduct(raw: unknown): ObservatoryProduct | null {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid Observatory catalog response");
  }
  const p = raw as Record<string, unknown>;
  if (
    typeof p.id !== "number" || !Number.isSafeInteger(p.id) || p.id < 1 ||
    p.product_type !== "observatory" || p.has_subtypes !== false ||
    p.is_active !== true ||
    typeof p.slug !== "string" || !p.slug.trim() ||
    typeof p.name_en !== "string" || !p.name_en.trim() ||
    typeof p.name_ar !== "string" || !p.name_ar.trim() ||
    (p.description_en !== null && typeof p.description_en !== "string") ||
    (p.description_ar !== null && typeof p.description_ar !== "string") ||
    typeof p.price_per_guest !== "string" ||
    !/^\d+(?:\.\d{1,2})?$/.test(p.price_per_guest) ||
    !Number.isFinite(Number(p.price_per_guest)) ||
    Number(p.price_per_guest) <= 0 ||
    typeof p.currency !== "string" || !/^[A-Z]{3}$/.test(p.currency)
  ) {
    throw new Error("Invalid Observatory catalog response");
  }
  return {
    id: p.id, slug: p.slug, name_en: p.name_en, name_ar: p.name_ar,
    description_en: p.description_en, description_ar: p.description_ar,
    price_per_guest: p.price_per_guest, currency: p.currency,
    is_active: true, product_type: "observatory", has_subtypes: false,
  };
}

/** Preserve null vs transport/contract errors; caller owns caching and UI. */
export async function getObservatoryProduct(locale?: string): Promise<ObservatoryProduct | null> {
  const raw = await apiFetch<unknown>("/observatory", {
    locale: resolveApiLocale(locale),
    cache: "no-store",
  });
  return normalizeObservatoryProduct(raw);
}

/** Explicit allowlist prevents legacy subtype IDs, add-ons or price fields
 * from leaking out of shared form state. No network mutation here.
 */
export function buildObservatoryBookingPayload(
  input: Omit<CreateObservatoryBookingPayload, "product_type">
): CreateObservatoryBookingPayload {
  return {
    product_type: "observatory",
    visit_date: input.visit_date,
    guests: input.guests,
    guest_name: input.guest_name,
    guest_email: input.guest_email,
    guest_phone: input.guest_phone,
  };
}
