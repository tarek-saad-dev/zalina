import { useEffect } from "react";
import type Lenis from "lenis";

/** Own the page scroll lock for the entire booking-open interval. */
export function useBookingScrollLock(open: boolean, lenis: Lenis | null, isLiveInstance: (candidate: Lenis) => boolean) {
  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [open]);

  useEffect(() => {
    if (!open || !lenis || !isLiveInstance(lenis) || lenis.isStopped) return;
    lenis.stop();
    return () => { if (isLiveInstance(lenis)) lenis.start(); };
  }, [open, lenis, isLiveInstance]);
}
