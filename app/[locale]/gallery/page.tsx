import { setRequestLocale } from "next-intl/server";
import { LuxuryFooter } from "@/sections/home";
import { GalleryPageContent } from "@/sections/gallery/GalleryPageContent";
import { loadGalleryCatalog } from "@/lib/media";
import { HeroRevealGate } from "@/components/media/HeroRevealGate";
import {
  buildPageMetadata,
  localeFromParams,
} from "@/lib/i18n/metadata";

export const dynamic = "force-dynamic";

type Props = {
  params: { locale: string };
};

export async function generateMetadata({ params }: Props) {
  return buildPageMetadata(params.locale, "gallery", "/gallery");
}

export default async function GalleryPage({ params }: Props) {
  setRequestLocale(params.locale);
  const locale = localeFromParams(params.locale);
  const catalog = await loadGalleryCatalog(locale);

  return (
    <HeroRevealGate>
      {catalog.degraded && <p role="status" className="px-6 pt-8 text-center">{locale === "ar" ? "بعض الصور غير متاحة مؤقتاً. يرجى تحديث الصفحة للمحاولة مجدداً." : "Some images are temporarily unavailable. Please refresh to try again."}</p>}
      <GalleryPageContent
        items={catalog.items}
        availableFilters={catalog.availableFilters}
      />
      <LuxuryFooter />
    </HeroRevealGate>
  );
}
