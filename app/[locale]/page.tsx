import { Suspense } from "react";
import { effectiveBookingSettings } from "@/lib/static-cms/booking-settings";
import type { Metadata } from "next";
import { eventLandingPath, getEventAnnouncement, getEventEdition } from "@/lib/api/events";
import { isEventAnnouncement, isEventLanding } from "@/lib/api/event-runtime";
import { EventAnnouncementView } from "@/components/events/EventAnnouncement";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  LuxuryHero,
  HeritageStory,
  MarketShowcase,
  SignatureMoments,
  DayNightExperience,
  ZalinaPromise,
  WeddingShowcase,
  FinalCTA,
  LuxuryFooter,
  GlimpseGallery,
} from "@/sections/home";
import { getExperiences, getZones } from "@/lib/api";
import {
  experiencesToMomentCards,
  filterGalleryItems,
  findMarketZone,
  galleryItemsToCatalogCards,
  loadGalleryCatalog,
  marketZoneCoverCard,
} from "@/lib/media";
import {
  buildPageMetadata,
  localeFromParams,
} from "@/lib/i18n/metadata";

export const dynamic = "force-dynamic";

type Props = {
  params: { locale: string };
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return buildPageMetadata(params.locale, "home", "/");
}

async function EventHero({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const announcement = await getEventAnnouncement(apiLocale).catch(() => null);
  const active = announcement && isEventAnnouncement(announcement) && eventLandingPath(announcement.landing_path, announcement.edition_slug) ? announcement : null;
  // Dates and sales state come only from the matching authoritative edition.
  const edition = active ? await getEventEdition(active.edition_slug, apiLocale).catch(() => null) : null;
  const details = isEventLanding(edition) && edition.slug === active?.edition_slug && edition.event_edition_id === active.event_edition_id && "packages" in edition ? edition : null;
  const event = active ? <EventAnnouncementView announcement={active} locale={locale} edition={details} bookingsEnabled={effectiveBookingSettings().policy.event} /> : null;
  return <LuxuryHero featuredEvent={active?.type === "card" ? event : null} eventBanner={active?.type === "banner" ? event : null} />;
}

async function Moments({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const experiences = await getExperiences(apiLocale);
  return <SignatureMoments moments={experiencesToMomentCards(experiences, apiLocale)} />;
}

async function Market({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const [zones, t] = await Promise.all([getZones(apiLocale), getTranslations({ locale, namespace: "home" })]);
  const marketZone = findMarketZone(zones) ?? null;
  const name = (locale === "ar" ? marketZone?.name_ar?.trim() : marketZone?.name_en?.trim()) || t("market.defaultZoneName");
  return <MarketShowcase stalls={[marketZoneCoverCard(marketZone)]} zoneName={name} />;
}

async function Gallery({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const catalog = await loadGalleryCatalog(apiLocale);
  return <GlimpseGallery items={galleryItemsToCatalogCards(filterGalleryItems(catalog.items, "bubbles"), apiLocale)} />;
}

export default function Home({ params }: Props) {
  const { locale } = params;
  setRequestLocale(locale);
  return (
    <main className="lux-page min-h-screen">
      <Suspense fallback={<LuxuryHero />}><EventHero locale={locale} /></Suspense>
      <HeritageStory />
      <Suspense fallback={<div aria-busy="true" style={{ minHeight: "28rem" }} />}><Moments locale={locale} /></Suspense>
      <DayNightExperience />
      <Suspense fallback={<div aria-busy="true" style={{ minHeight: "28rem" }} />}><Market locale={locale} /></Suspense>
      <Suspense fallback={<div aria-busy="true" style={{ minHeight: "28rem" }} />}><Gallery locale={locale} /></Suspense>
      <ZalinaPromise />
      <WeddingShowcase />
      <FinalCTA />
      <LuxuryFooter />
    </main>
  );
}
