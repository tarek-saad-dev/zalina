"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import type { ComponentType } from "react";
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
import type { WeddingBookingModalProps } from "./WeddingBookingModal";
import { modalLoadReducer } from "./modal-load-state";
import { useSmoothScroll } from "@/components/motion/SmoothScrollProvider";
import { useBookingScrollLock } from "./useBookingScrollLock";

interface WeddingsPageClientProps {
  packages: WeddingPackage[];
  bookingsEnabled?: boolean;
  mockMode?: boolean;
}

export function WeddingsPageClient({ packages, bookingsEnabled = true, mockMode = false }: WeddingsPageClientProps) {
  const locale = useBookingLocale();
  const { lenis, isLiveInstance } = useSmoothScroll();
  const [selectedPackageId, setSelectedPackageId] = useState<number | null>(
    null
  );
  const [bookingOpen, setBookingOpen] = useState(false);
  const [load, dispatch] = useReducer(modalLoadReducer, { status: "idle", request: 0 });
  const [Modal, setModal] = useState<ComponentType<WeddingBookingModalProps> | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const loadingDialogRef = useRef<HTMLDivElement>(null);
  useBookingScrollLock(bookingOpen && bookingsEnabled, lenis, isLiveInstance);

  useEffect(() => {
    if (load.status !== "loading") return;
    let active = true;
    const request = load.request;
    import("./WeddingBookingModal").then(({ WeddingBookingModal }) => {
      if (!active) return;
      setModal(() => WeddingBookingModal);
      dispatch({ type: "success", request });
    }).catch(() => {
      if (active) dispatch({ type: "failure", request });
    });
    return () => { active = false; };
  }, [load.status, load.request]);

  const closeBooking = () => {
    setBookingOpen(false);
    dispatch({ type: "cancel" });
    opener.current?.focus();
  };

  useEffect(() => {
    if (!bookingOpen || load.status === "ready") return;
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeBooking();
      if (event.key === "Tab") {
        const buttons = loadingDialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        if (!buttons?.length) return;
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bookingOpen, load.status]);

  useEffect(() => {
    if (!bookingsEnabled && bookingOpen) closeBooking();
  }, [bookingsEnabled, bookingOpen]);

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
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setSelectedPackageId(pkg.id);
            setBookingOpen(true);
            dispatch({ type: "open" });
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

      {bookingOpen && bookingsEnabled && load.status !== "ready" && (
        <div className="fixed inset-0 z-[10000] flex touch-none overscroll-contain items-center justify-center bg-black/80 p-6">
          <div ref={loadingDialogRef} role="dialog" aria-modal="true" aria-labelledby="wedding-loading-title" className="w-full max-w-md rounded-xl border border-[#D4AF37]/30 bg-[#0c0a07] p-6 text-[#F8F2E7]">
            <h2 id="wedding-loading-title" className="text-xl">{locale === "ar" ? "حجز حفل الزفاف" : "Wedding booking"}</h2>
            <p role={load.status === "error" ? "alert" : "status"} className="my-4">
              {load.status === "error"
                ? (locale === "ar" ? "تعذر تحميل نموذج الحجز. يرجى المحاولة مرة أخرى." : "Could not load the booking form. Please try again.")
                : (locale === "ar" ? "جارٍ تحميل نموذج الحجز…" : "Loading booking form…")}
            </p>
            {load.status === "error" && <button type="button" className="me-4 underline" onClick={() => dispatch({ type: "open" })}>{locale === "ar" ? "إعادة المحاولة" : "Try again"}</button>}
            <button ref={cancelRef} type="button" className="underline" onClick={closeBooking}>{locale === "ar" ? "إلغاء" : "Cancel"}</button>
          </div>
        </div>
      )}
      {Modal && <Modal
        open={bookingsEnabled && bookingOpen && load.status === "ready"}
        onClose={closeBooking}
        packages={packages}
        selectedPackageId={selectedPackageId}
      />}
    </div>
  );
}
