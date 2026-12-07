import { effectiveBookingSettings } from "@/lib/static-cms/booking-settings";
import { BookingComingSoon } from "@/components/book-now/BookingComingSoon";
import { setRequestLocale } from "next-intl/server";
import { BookNowPage } from "@/components/book-now/BookNowPage";
import { listAccommodationTypes } from "@/lib/api";
import type { AccommodationTypeMeta } from "@/components/book-now/types";
import {
  buildPageMetadata,
  localeFromParams,
} from "@/lib/i18n/metadata";

export const dynamic = "force-dynamic";

type Props = {
  params: { locale: string };
};

export async function generateMetadata({ params }: Props) {
  return buildPageMetadata(params.locale, "bookNow", "/book-now");
}

export default async function BookNow({ params }: Props) {
  setRequestLocale(params.locale);
  const locale = localeFromParams(params.locale);
  const snapshot = effectiveBookingSettings();
  if (![snapshot.policy.day_use, snapshot.policy.observatory, snapshot.policy.bubble_stay].some(Boolean)) return <BookingComingSoon />;
  const accommodations = snapshot.policy.bubble_stay
    ? await listAccommodationTypes({ locale })
    : [];

  const catalog = {
    accommodationTypes: accommodations
      .filter((a) => a.is_active)
      .map(
        (a): AccommodationTypeMeta => ({
          id: a.id,
          slug: a.slug_en,
          name_en: a.name_en,
          name_ar: a.name_ar,
          description_en: a.description_en,
          description_ar: a.description_ar,
          max_guests: a.max_guests,
          price_per_night: a.price_per_night,
          is_active: a.is_active,
          bubbles_count: a.bubbles_count,
          cover_image: a.cover_image,
          gallery: a.gallery,
          media: a.media,
          bubbles: a.bubbles.map((b) => ({
            id: b.id,
            name_en: b.name_en,
            name_ar: b.name_ar,
            status: b.status,
            cover_image: b.cover_image,
            gallery: b.gallery,
            media: b.media,
          })),
        })
      ),
  };

  return <BookNowPage catalog={catalog} mockMode={snapshot.mode === "mock"} policy={snapshot.policy} />;
}
