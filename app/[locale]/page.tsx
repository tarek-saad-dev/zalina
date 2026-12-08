import { Suspense } from "react";
import { effectiveBookingSettings } from "@/lib/static-cms/booking-settings";
import type { Metadata } from "next";
import { eventLandingPath, getEventAnnouncement, getEventEdition } from "@/lib/api/events";
import { isEventAnnouncement, isEventLanding } from "@/lib/api/event-runtime";
import { FeaturedEventReveal } from "@/components/events/FeaturedEventReveal";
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
  searchParams?: { [key: string]: string | string[] | undefined };
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return buildPageMetadata(params.locale, "home", "/");
}

// Only public, read-only homepage requests are bounded. A timeout never supplies sales data.
async function bounded<T>(request: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([request.catch(() => fallback), new Promise<T>(resolve => { timer = setTimeout(() => resolve(fallback), 5000); })]);
  } finally { if (timer) clearTimeout(timer); }
}

function SectionStatus({ locale, pending = false }: { locale: string; pending?: boolean }) {
  const message = pending ? (locale === "ar" ? "جارٍ تحميل المحتوى…" : "Loading content…") : (locale === "ar" ? "المحتوى غير متاح حالياً." : "Content is temporarily unavailable.");
  return <div role="status" aria-busy={pending} className="flex min-h-[28rem] items-center justify-center px-6 text-center text-white/70">{message}</div>;
}

async function EventSlot({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const announcement = await bounded(getEventAnnouncement(apiLocale), null);
  const active = announcement && isEventAnnouncement(announcement) && eventLandingPath(announcement.landing_path, announcement.edition_slug) ? announcement : null;
  // Dates and sales state come only from the matching authoritative edition.
  const edition = active ? await bounded(getEventEdition(active.edition_slug, apiLocale), null) : null;
  const details = isEventLanding(edition) && edition.slug === active?.edition_slug && edition.event_edition_id === active.event_edition_id && "packages" in edition ? edition : null;
  const event = active ? <EventAnnouncementView announcement={active} locale={locale} edition={details} bookingsEnabled={effectiveBookingSettings().policy.event} /> : null;
  return active?.type === "card" ? <FeaturedEventReveal>{event}</FeaturedEventReveal> : active?.type === "banner" ? <div className="lux-hero-event-banner">{event}</div> : null;
}

async function Moments({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const experiences = await bounded(getExperiences(apiLocale), null);
  if (!experiences) return <SectionStatus locale={locale} />;
  return <SignatureMoments moments={experiencesToMomentCards(experiences, apiLocale)} />;
}

async function Market({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const [zones, t] = await Promise.all([bounded(getZones(apiLocale), null), getTranslations({ locale, namespace: "home" })]);
  if (!zones) return <SectionStatus locale={locale} />;
  const marketZone = findMarketZone(zones) ?? null;
  const name = (locale === "ar" ? marketZone?.name_ar?.trim() : marketZone?.name_en?.trim()) || t("market.defaultZoneName");
  return <MarketShowcase stalls={[marketZoneCoverCard(marketZone)]} zoneName={name} />;
}

async function Gallery({ locale }: { locale: string }) {
  const apiLocale = localeFromParams(locale);
  const catalog = await bounded(loadGalleryCatalog(apiLocale), null);
  if (!catalog) return <SectionStatus locale={locale} />;
  return <GlimpseGallery items={galleryItemsToCatalogCards(filterGalleryItems(catalog.items, "bubbles"), apiLocale)} />;
}

export default function Home({ params, searchParams }: Props) {
  const { locale } = params;
  const nojs = searchParams?.nojs === "1";
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (key === "nojs" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  query.set("nojs", "1");
  const fallbackUrl = `/${locale}?${query.toString()}`;
  setRequestLocale(locale);
  return (
    <main className="lux-page min-h-screen">
      {/* Streaming Suspense replacement needs JavaScript. Render without boundaries on
          the fallback request so its HTML contains the completed server content. */}
      {!nojs && <noscript><meta httpEquiv="refresh" content={`0;url=${fallbackUrl}`} /><a href={fallbackUrl}>{locale === "ar" ? "عرض الصفحة بدون جافاسكريبت" : "View this page without JavaScript"}</a></noscript>}
      <LuxuryHero eventSlot={nojs ? <EventSlot locale={locale} /> : <Suspense fallback={null}><EventSlot locale={locale} /></Suspense>} />
      <HeritageStory />
      {nojs ? <Moments locale={locale} /> : <Suspense fallback={<SectionStatus locale={locale} pending />}><Moments locale={locale} /></Suspense>}
      <DayNightExperience />
      {nojs ? <Market locale={locale} /> : <Suspense fallback={<SectionStatus locale={locale} pending />}><Market locale={locale} /></Suspense>}
      {nojs ? <Gallery locale={locale} /> : <Suspense fallback={<SectionStatus locale={locale} pending />}><Gallery locale={locale} /></Suspense>}
      <ZalinaPromise />
      <WeddingShowcase />
      <FinalCTA />
      <LuxuryFooter />
    </main>
  );
}
