"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { MockBookingNotice } from "./MockBookingNotice";
import { verifyRestrictionRange, occupiedNightRange, restrictionMessage } from "@/lib/api/booking-restrictions";
import { dayUseProductToSettings } from "@/lib/api";
import { useBookingState, type BookingCatalog } from "./useBookingState";
import { BookingProgress } from "./BookingProgress";
import { BookingSummary } from "./BookingSummary";
import { MobileBookingBar } from "./MobileBookingBar";
import { StepShell } from "./StepShell";
import { useBookingLocale } from "./useBookingLocale";
import { useObservatoryProduct } from "./useObservatoryProduct";
import { useDayUseSettings } from "./useDayUseSettings";
import { useAvailabilityCache } from "./useAvailabilityCache";
import { useBookingCheckout } from "./useBookingCheckout";
import { parseMoney } from "./bookingMedia";
import { isBusyCheckoutPhase } from "./checkoutTypes";
import { useTicketAddOns } from "./useTicketAddOns";
import { readObservatoryMarker, readObservatoryResetSnapshot, clearObservatoryMarkerAfterSupport } from "./observatoryRecovery";
import { productsForTicketChoice } from "./ticketProducts";

interface BookNowPageProps {
  catalog: BookingCatalog;
  observatorySalesEnabled?: boolean;
  policy?: { day_use: boolean; observatory: boolean; bubble_stay: boolean; wedding: boolean };
  mockMode?: boolean;
}

export function BookNowPage({ catalog, observatorySalesEnabled = false, mockMode = false, policy }: BookNowPageProps) {
  const t = useTranslations("bookNow");
  const locale = useBookingLocale();
  const observatoryQuery = useObservatoryProduct(locale);
  const observatory = observatoryQuery.product;
  const observatoryAvailable = (policy?.observatory ?? observatorySalesEnabled) && observatoryQuery.status === "ready" && observatory != null;
  const dayUseQuery = useDayUseSettings({
    enabled: true,
    locale,
  });
  const ticketAddOnQuery = useTicketAddOns(locale, true);

  const {
    state,
    activeSteps,
    currentStep,
    derived,
    accommodationTypes,
    nextStep,
    prevStep,
    goToStep,
    jumpToStepId,
    setTicketChoice,
    setLanternAddOnId,
    setVisitDate,
    setDayUseProductId,
    setDayUseGuests,
    setBubbleStayDates,
    setBubbleStayGuests,
    addBubbleSelection,
    updateBubbleSelection,
    removeBubbleSelection,
    clearBubbleSelections,
    clearStaleBubbleInventory,
    setGuestDetails,
    markBookingCreated,
    canProceed,
  } = useBookingState(catalog, {
    observatoryPricePerGuest: parseMoney(observatory?.price_per_guest),
    observatoryAvailable,
    dayUseProducts: dayUseQuery.products,
    dayUseProductsStatus: dayUseQuery.status,
  });

  const eligibleDayUseProducts = useMemo(
    () => productsForTicketChoice(dayUseQuery.products, state.ticketChoice),
    [dayUseQuery.products, state.ticketChoice]
  );

  const selectedDayUseProduct = useMemo(() => {
    if (state.dayUse.productId == null) return null;
    return (
      eligibleDayUseProducts.find((p) => p.id === state.dayUse.productId) ?? null
    );
  }, [eligibleDayUseProducts, state.dayUse.productId]);

  const dayUseSettings = state.productType === "observatory" && observatory
    ? { price_per_guest: observatory.price_per_guest, currency: observatory.currency, is_active: true, booking_notice: null }
    : selectedDayUseProduct ? dayUseProductToSettings(selectedDayUseProduct) : null;
  const dayUsePrice = parseMoney(selectedDayUseProduct?.price_per_guest);
  const currentTicket = state.ticketChoice === "observatory_experience" ? "observatory_experience" :
    state.ticketChoice === "cabin_stay" ? "cabin_stay" : "day_use";
  const lanternOption = ticketAddOnQuery.items.find((item) =>
    item.supported_tickets.includes(currentTicket) &&
    item.currency === selectedDayUseProduct?.currency
  ) ?? null;
  const lanternSelected = Boolean(lanternOption && state.lanternAddOnId === lanternOption.id);
  const lanternPrice = lanternSelected ? parseMoney(lanternOption?.price_per_guest) ?? 0 : 0;
  const productSelectionValid = state.productType !== "day_use" ||
    state.dayUse.productId == null || selectedDayUseProduct != null;

  const [restrictionNotice,setRestrictionNotice]=useState("");
  const [checkingDates,setCheckingDates]=useState(false);
  const dateFlight=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const operationLocked = useRef(false);
  const checkingObservatory = useRef(false);
  const bookingProtected = useRef(false);

  // Never submit an add-on that has disappeared, changed currency, or is not checkout-ready.
  useEffect(() => {
    if (!operationLocked.current && !bookingProtected.current && state.lanternAddOnId != null && ticketAddOnQuery.status !== "loading" && ticketAddOnQuery.status !== "idle" && !lanternSelected) {
      setLanternAddOnId(null);
    }
  }, [state.lanternAddOnId, ticketAddOnQuery.status, lanternSelected, setLanternAddOnId]);

  const estimatedWithAddOn = derived.estimatedTotal == null ? null :
    derived.estimatedTotal + (state.productType === "day_use" ? lanternPrice * state.dayUse.guests : 0);

  const {
    getEntry,
    fetchAvailability,
    invalidateAll,
  } = useAvailabilityCache(locale);

  const handleBubbleConflict = useCallback(
    (_message: string) => {
      clearStaleBubbleInventory();
      invalidateAll();
      jumpToStepId("bubbles");
      // Re-fetch for current selections
      const { checkIn, checkOut, selections } = state.bubbleStay;
      if (checkIn && checkOut) {
        for (const selection of selections) {
          void fetchAvailability({
            slug: selection.accommodationSlug,
            checkIn,
            checkOut,
            guests: selection.guests,
          });
        }
      }
      if (process.env.NODE_ENV !== "production") {
        // Dev-only: conflict recovery (no guest PII / payment URLs)
        console.info("[booking-checkout] bubble conflict recovered");
      }
    },
    [
      clearStaleBubbleInventory,
      fetchAvailability,
      jumpToStepId,
      invalidateAll,
      state.bubbleStay,
    ]
  );

  const returnToDates = useCallback((message:string)=>{
    setRestrictionNotice(message);
    if(state.productType==="bubble_stay"){
      setBubbleStayDates({checkIn:null,checkOut:null});
      clearBubbleSelections();
      invalidateAll();
      jumpToStepId("dates_guests");
    }else{
      setVisitDate(null);
      jumpToStepId("date_guests");
    }
  },[state.productType,setBubbleStayDates,clearBubbleSelections,invalidateAll,jumpToStepId,setVisitDate]);

  const {
    checkout,
    reserveAndPay,
    retryPayment,
    startNewReservation,
    canSubmit,
    hasActiveHold,
    isBusy,
  } = useBookingCheckout({
    state,
    accommodationTypes,
    dayUsePricePerGuest: state.productType === "observatory" ? parseMoney(observatory?.price_per_guest) : dayUsePrice == null ? null : dayUsePrice + lanternPrice,
    locale,
    onBubbleConflict: handleBubbleConflict,
    onEventRestriction: returnToDates,
  });

  operationLocked.current = isBusy || operationLocked.current && checkingObservatory.current;
  bookingProtected.current = isBusy || hasActiveHold;

  // Sync reference into wizard state for Phase 5 recovery surfaces
  const lastSyncedRef = useRef<string | null>(null);
  useEffect(() => {
    const ref = checkout.booking?.booking_reference ?? null;
    if (ref && ref !== lastSyncedRef.current) {
      lastSyncedRef.current = ref;
      markBookingCreated(ref);
    }
  }, [checkout.booking, markBookingCreated]);

  useEffect(() => {
    invalidateAll();
  }, [state.bubbleStay.checkIn, state.bubbleStay.checkOut, invalidateAll]);

  const isLastStep = state.currentStepIndex === activeSteps.length - 1;
  const proceed = canProceed(state.currentStepIndex);

  const getAvailability = useMemo(
    () => (slug: string, guests: number) => {
      const { checkIn, checkOut } = state.bubbleStay;
      if (!checkIn || !checkOut) {
        return {
          status: "idle" as const,
          data: null,
          error: null,
          bubbles: [],
        };
      }
      return getEntry(slug, checkIn, checkOut, guests);
    },
    [getEntry, state.bubbleStay]
  );

  const scrollToBookingTop = () => {
    if (typeof window === "undefined") return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  // Ticket cards are the action; don't require a second Continue click.
  const handleChooseTicket = (choice: Parameters<typeof setTicketChoice>[0]) => {
    if (hasActiveHold || isBusy || checkingObservatory.current || dateFlight.current) return;
    if (policy && !policy[choice === "cabin_stay" ? "bubble_stay" : choice === "observatory_experience" ? "observatory" : "day_use"]) return;
    setTicketChoice(choice);
    nextStep();
    scrollToBookingTop();
  };

  const handleNext = async () => {
    if (hasActiveHold || isBusy || checkingObservatory.current || !productSelectionValid || (policy && state.productType && !policy[state.productType])) return;
    if (proceed) {
      if (dateFlight.current) return;
      if (["date_guests","dates_guests"].includes(currentStep.id) && !await verifyDates()) return;
      nextStep();
      scrollToBookingTop();
    }
  };

  const handleBack = () => {
    if (isBusyCheckoutPhase(checkout.phase) || checkingObservatory.current || dateFlight.current) return;
    if (hasActiveHold) {
      // Editing after hold requires deliberate restart
      return;
    }
    prevStep();
    scrollToBookingTop();
  };

  const handleReturnToBubbles = () => {
    clearStaleBubbleInventory();
    invalidateAll();
    jumpToStepId("bubbles");
  };


  const [checkingPrice, setCheckingPrice] = useState(false);
  const interactionBusy = isBusy || checkingPrice || checkingDates;
  const latestState = useRef(state);
  latestState.current = state;
  const latestPolicy = useRef(policy);
  latestPolicy.current = policy;
  const verifyDates = async () => {
    if(dateFlight.current) return false;
    const intent=latestState.current;
    const product=intent.productType;
    if(product!=="day_use"&&product!=="observatory"&&product!=="bubble_stay")return false;
    dateFlight.current=true;setCheckingDates(true);setRestrictionNotice("");
    try{
      const range=product==="bubble_stay" ? occupiedNightRange(intent.bubbleStay.checkIn!,intent.bubbleStay.checkOut!) : {from:intent.dayUse.visitDate!,to:intent.dayUse.visitDate!};
      const blocked=await verifyRestrictionRange(product,range.from,range.to,locale);
      if(!mounted.current||latestState.current!==intent)return false;
      if(blocked.length){returnToDates(product==="bubble_stay"?restrictionMessage(locale,true):blocked[0].message||restrictionMessage(locale));return false;}
      return true;
    }catch{
      if(mounted.current&&latestState.current===intent)setRestrictionNotice(locale==="ar"?"تعذر التحقق من التواريخ. حاول مرة أخرى.":"Unable to verify dates. Please try again.");
      return false;
    }finally{dateFlight.current=false;if(mounted.current)setCheckingDates(false);}
  };
  const [quoteChange, setQuoteChange] = useState<{ oldPrice: string; oldCurrency: string; newPrice: string; newCurrency: string } | null>(null);
  const [supportConfirmed, setSupportConfirmed] = useState(false);
  const supportSnapshot = useRef<string | null>(null);
  const resolvingSupport = useRef(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [knownMarker, setKnownMarker] = useState<ReturnType<typeof readObservatoryMarker>>(null);
  useEffect(() => { if (state.productType === "observatory") setKnownMarker(readObservatoryMarker()); }, [state.productType, checkout.error]);
  const resolvePending = async () => {
    if (!supportConfirmed || interactionBusy || resolvingSupport.current) return;
    resolvingSupport.current = true;
    try {
      const cleared = await clearObservatoryMarkerAfterSupport(supportSnapshot.current);
      setKnownMarker(readObservatoryMarker());
      setRecoveryMessage(cleared
        ? (locale === "ar" ? "تم إلغاء الحظر. تحقق من تفاصيل الحجز قبل المتابعة." : "The block has been cleared. Check your booking details before continuing.")
        : (locale === "ar" ? "تعذر إلغاء الحظر. يرجى التواصل مع الدعم." : "The block could not be cleared. Please contact support."));
    } finally {
      resolvingSupport.current = false;
      supportSnapshot.current = null;
      setSupportConfirmed(false);
    }
  };
  const handleCheckoutCta = async () => {
    if (checkingObservatory.current || isBusy || dateFlight.current || (!checkout.booking && checkout.error?.kind === "network" && state.productType !== "observatory")) return;
    if (!checkout.booking && policy && state.productType && !policy[state.productType]) return;
    if (!checkout.booking && state.productType === "observatory" && !observatoryAvailable) return;
    if (checkout.booking && checkout.phase === "error") {
      void retryPayment();
      return;
    }
    if (!productSelectionValid || (state.lanternAddOnId != null && !lanternSelected)) return;
    if (!checkout.booking && state.productType !== "observatory") {
      if (!await verifyDates()) return;
      if (state.productType && latestPolicy.current && !latestPolicy.current[state.productType]) return;
    }
    if (!checkout.booking && state.productType === "observatory") {
      if (checkingObservatory.current) return;
      checkingObservatory.current = true;
      operationLocked.current = true;
      setCheckingPrice(true);
      const intent = state;
      try {
        const fresh = await observatoryQuery.reload();
        if (!mounted.current || latestState.current !== intent || !fresh || !observatory || fresh.id !== observatory.id) return;
        if (fresh.price_per_guest !== observatory.price_per_guest || fresh.currency !== observatory.currency) {
          setQuoteChange({ oldPrice: observatory.price_per_guest, oldCurrency: observatory.currency, newPrice: fresh.price_per_guest, newCurrency: fresh.currency });
          return;
        }
        if (quoteChange || !await verifyDates() || latestState.current !== intent || (latestPolicy.current && !latestPolicy.current.observatory)) return;
        await reserveAndPay();
      } finally { checkingObservatory.current = false; operationLocked.current = false; setCheckingPrice(false); }
      return;
    }
    void reserveAndPay();
  };

  const summaryCTALabel = interactionBusy
    ? checkout.phase === "creating"
      ? t("cta.securing")
      : checkout.phase === "initiating_payment" ||
          checkout.phase === "redirecting"
        ? t("cta.preparingPayment")
        : t("cta.processing")
    : checkout.booking
      ? t("cta.proceedToPayment")
      : isLastStep
        ? t("cta.reserveContinueToPayment")
        : t("cta.continue");

  const lastStepCanProceed =
    isLastStep &&
    canSubmit && !interactionBusy && !(!checkout.booking && checkout.error?.kind === "network" && state.productType !== "observatory") &&
    (state.productType !== "observatory" || observatoryAvailable || checkout.booking != null) &&
    (checkout.booking != null || (productSelectionValid && (state.lanternAddOnId == null || lanternSelected))) &&
    (checkout.booking != null || !policy || !state.productType || policy[state.productType]) &&
    checkout.phase !== "expired" &&
    checkout.phase !== "already_paid";

  return (
    <main
      style={{
        minHeight: "100vh",
        // This page no longer has a tall hero, so reserve space for the fixed navbar.
        paddingTop: "calc(var(--zalina-nav-height, 80px) + env(safe-area-inset-top, 0px))",
      }}
      className="page-atmosphere"
    >
      {mockMode && <MockBookingNotice locale={locale} />}
      {currentStep.id !== "product" && (
        <BookingProgress
          steps={activeSteps}
          currentStepIndex={state.currentStepIndex}
          onStepClick={(index) => {
            if (hasActiveHold || interactionBusy || checkingObservatory.current) return;
            goToStep(index);
            scrollToBookingTop();
          }}
        />
      )}

      <section
        style={{
          background: "transparent",
          minHeight: "60vh",
          paddingBottom: "140px",
        }}
      >
        <div
          className="mx-auto"
          style={{
            maxWidth: currentStep.id === "product" ? "1360px" : "1280px",
            padding: currentStep.id === "product" ? "clamp(32px, 5vw, 72px) clamp(18px, 3.5vw, 36px) 0" : "48px 24px 0",
          }}
        >
          <div className="flex flex-col lg:flex-row gap-8 lg:gap-12 items-start">
            <div className="flex-1 min-w-0">
              <div
                style={{
                  background: currentStep.id === "product" ? "transparent" : "rgba(255,255,255,0.022)",
                  border: currentStep.id === "product" ? "none" : "1px solid rgba(255,255,255,0.06)",
                  borderRadius: "18px",
                  padding: currentStep.id === "product" ? 0 : "clamp(24px, 4vw, 40px)",
                }}
              >
                {hasActiveHold && currentStep.id !== "review" && (
                  <p
                    style={{
                      marginBottom: "16px",
                      fontSize: "13px",
                      color: "rgba(220,160,100,0.95)",
                      lineHeight: 1.6,
                    }}
                    role="status"
                  >
                    {t("holdBanner")}
                  </p>
                )}
                {state.productType === "observatory" && quoteChange && (
                  <div role="alert">
                    <p>{locale === "ar" ? "تغير سعر الفرد:" : "The price per guest changed:"} {quoteChange.oldPrice} {quoteChange.oldCurrency} → {quoteChange.newPrice} {quoteChange.newCurrency}</p>
                    <button type="button" disabled={interactionBusy} onClick={() => setQuoteChange(null)}>{locale === "ar" ? "أوافق على السعر الجديد" : "I accept the new price"}</button>
                  </div>
                )}
                {state.productType === "observatory" && (checkout.error || knownMarker) && (
                  <div>
                    {knownMarker && <p>{locale === "ar" ? "مرجع الحجز ورمزه:" : "Booking reference and code:"} {knownMarker.reference} / {knownMarker.code} {" "}<a href={`/${locale}/booking/${encodeURIComponent(knownMarker.reference)}`}>{locale === "ar" ? "تحقق من حالة الحجز" : "Check booking status"}</a></p>}
                    {checkout.booking && <p>{locale === "ar" ? "مرجع الحجز ورمزه:" : "Booking reference and code:"} {checkout.booking.booking_reference} / {checkout.booking.booking_code}</p>}
                    <label><input type="checkbox" checked={supportConfirmed} disabled={interactionBusy} onChange={(e) => { supportSnapshot.current = e.target.checked ? readObservatoryResetSnapshot() : null; setSupportConfirmed(e.target.checked && supportSnapshot.current !== null); }} /> {locale === "ar" ? "تواصلت مع الدعم وأكد لي أن إنشاء حجز جديد آمن بعد التحقق من المحاولة السابقة." : "I contacted support and they confirmed it is safe to make a new booking after checking the previous attempt."}</label>
                    <button type="button" disabled={!supportConfirmed || interactionBusy} onClick={() => void resolvePending()}>{locale === "ar" ? "إلغاء الحظر بعد تأكيد الدعم" : "Clear block after support confirmation"}</button>
                    <p role="status">{recoveryMessage}</p>
                  </div>
                )}
                <fieldset disabled={interactionBusy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
                {restrictionNotice && <p role="alert" className="mb-4 text-sm text-[#e7c990]">{restrictionNotice}</p>}
                <StepShell
                  state={state}
                  currentStep={currentStep}
                  activeSteps={activeSteps}
                  accommodationTypes={accommodationTypes}
                  locale={locale}
                  allocatedGuests={derived.allocatedGuests}
                  remainingGuests={derived.remainingGuests}
                  estimatedTotal={estimatedWithAddOn}
                  dayUseProducts={eligibleDayUseProducts}
                  allDayUseProducts={dayUseQuery.products}
                  observatory={observatory}
                  observatoryAvailable={observatoryAvailable}
                  cabinStayTestEnabled={(policy?.bubble_stay ?? mockMode) && accommodationTypes.length>0}
                  dayUseEnabled={policy?.day_use ?? true}
                  observatoryStatus={observatoryQuery.status}
                  onReloadObservatory={() => void observatoryQuery.reload()}
                  lanternOption={lanternOption}
                  lanternStatus={ticketAddOnQuery.status}
                  onToggleLantern={() => setLanternAddOnId(lanternSelected ? null : lanternOption?.id ?? null)}
                  dayUseSettings={dayUseSettings}
                  dayUseSettingsStatus={state.productType === "observatory" ? observatoryQuery.status : dayUseQuery.status}
                  dayUseSettingsError={dayUseQuery.error}
                  onReloadDayUseSettings={() => void (state.productType === "observatory" ? observatoryQuery.reload() : dayUseQuery.reload())}
                  onSelectDayUseProduct={setDayUseProductId}
                  getAvailability={getAvailability}
                  fetchAvailability={(input) => fetchAvailability(input)}
                  onNext={handleNext}
                  onBack={handleBack}
                  canProceed={proceed && productSelectionValid && (state.lanternAddOnId == null || lanternSelected) && !interactionBusy && !hasActiveHold}
                  onSetTicketChoice={handleChooseTicket}
                  onSetVisitDate={setVisitDate}
                  onSetDayUseGuests={setDayUseGuests}
                  onSetBubbleStayDates={setBubbleStayDates}
                  onSetBubbleStayGuests={setBubbleStayGuests}
                  onAddBubbleSelection={addBubbleSelection}
                  onUpdateBubbleSelection={updateBubbleSelection}
                  onRemoveBubbleSelection={removeBubbleSelection}
                  onClearBubbleSelections={clearBubbleSelections}
                  onSetGuestDetails={setGuestDetails}
                  checkout={checkout}
                  onReserveAndPay={handleCheckoutCta}
                  onRetryPayment={() => void retryPayment()}
                  onStartNewReservation={startNewReservation}
                  onReturnToBubbles={handleReturnToBubbles}
                />
                </fieldset>
              </div>
            </div>

            {currentStep.id !== "product" && <div
              className="hidden lg:block"
              style={{
                width: "340px",
                flexShrink: 0,
                position: "sticky",
                top: "104px",
                alignSelf: "flex-start",
              }}
            >
              <BookingSummary
                state={state}
                accommodationTypes={accommodationTypes}
                locale={locale}
                estimatedTotal={estimatedWithAddOn}
                allocatedGuests={derived.allocatedGuests}
                remainingGuests={derived.remainingGuests}
                dayUseSettings={dayUseSettings}
                checkout={checkout}
                onContinue={
                  isLastStep ? handleCheckoutCta : () => handleNext()
                }
                isLastStep={isLastStep}
                canProceed={
                  isLastStep
                    ? lastStepCanProceed
                    : proceed && productSelectionValid && (state.lanternAddOnId == null || lanternSelected) && !interactionBusy && !hasActiveHold
                }
                ctaLabel={summaryCTALabel}
              />
            </div>}
          </div>
        </div>
      </section>

      {currentStep.id !== "product" && <MobileBookingBar
        state={state}
        estimatedTotal={estimatedWithAddOn}
        allocatedGuests={derived.allocatedGuests}
        dayUseCurrency={dayUseSettings?.currency}
        checkout={checkout}
        onContinue={isLastStep ? handleCheckoutCta : handleNext}
        canProceed={
          isLastStep
            ? lastStepCanProceed
            : proceed && productSelectionValid && (state.lanternAddOnId == null || lanternSelected) && !interactionBusy && !hasActiveHold
        }
        ctaLabel={
          isLastStep
            ? checkout.booking
              ? t("cta.payNow")
              : t("cta.reserve")
            : t("cta.continue")
        }
      />}
    </main>
  );
}
