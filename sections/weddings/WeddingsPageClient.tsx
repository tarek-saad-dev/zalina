"use client";

import { useState } from "react";
import type { WeddingPackage } from "@/lib/api";
import { MockBookingNotice } from "@/components/book-now/MockBookingNotice";
import { useBookingLocale } from "@/components/book-now/useBookingLocale";
import { WeddingHero } from "./WeddingHero";
import { WeddingExperience } from "./WeddingExperience";
import { WeddingPackageCards } from "./WeddingPackageCards";
import { WeddingPackageComparison } from "./WeddingPackageComparison";
import { SignatureSpotlight } from "./SignatureSpotlight";
import { WeddingVisualStory } from "./WeddingVisualStory";
import { WeddingUpgrades } from "./WeddingUpgrades";
import { WeddingFinalCTA } from "./WeddingFinalCTA";
import { WeddingBookingModal } from "./WeddingBookingModal";

interface WeddingsPageClientProps {
  packages: WeddingPackage[];
  bookingsEnabled?: boolean;
  mockMode?: boolean;
}

export function WeddingsPageClient({ packages, bookingsEnabled = true, mockMode = false }: WeddingsPageClientProps) {
  const locale = useBookingLocale();
  const [selectedPackageId, setSelectedPackageId] = useState<number | null>(
    null
  );
  const [bookingOpen, setBookingOpen] = useState(false);

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <WeddingHero />
      <WeddingExperience />

      <div
        className="relative"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.01) 42%, transparent 100%)",
        }}
      >
        {mockMode && bookingsEnabled && <MockBookingNotice locale={locale} />}
        {!bookingsEnabled && <p role="status" className="text-center pt-8 text-[#D9B96C]">{locale === "ar" ? "الحجز عبر الموقع قريبًا" : "Online booking coming soon"}</p>}
        <WeddingPackageCards
          packages={packages}
          selectedId={selectedPackageId}
          onSelect={bookingsEnabled ? (pkg) => {
            setSelectedPackageId(pkg.id);
            setBookingOpen(true);
          } : undefined}
        />
      </div>

      <WeddingPackageComparison
        packages={packages}
        selectedPackageId={selectedPackageId}
      />
      <SignatureSpotlight />
      <WeddingVisualStory />
      <WeddingUpgrades />
      <WeddingFinalCTA />

      <WeddingBookingModal
        open={bookingsEnabled && bookingOpen}
        onClose={() => setBookingOpen(false)}
        packages={packages}
        selectedPackageId={selectedPackageId}
      />
    </div>
  );
}
