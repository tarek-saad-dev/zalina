"use client";

import { StepProduct } from "./StepProduct";
import { createInitialBookingState } from "./bookingStateFactory";

/** The paused route never mounts the checkout wizard or loads booking inventory. */
export function BookingComingSoon() {
  return (
    <main className="page-atmosphere min-h-screen" style={{paddingTop:"calc(var(--zalina-nav-height, 80px) + env(safe-area-inset-top, 0px))"}}>
      <section className="mx-auto max-w-[1360px] px-5 pb-24 pt-12 sm:px-8 md:pt-16">
        <StepProduct state={createInitialBookingState()} dayUseProducts={[]} onSetTicketChoice={()=>{}} observatoryAvailable={false} observatory={null} observatoryStatus="ready" onReloadObservatory={()=>{}} allComingSoon />
      </section>
    </main>
  );
}
