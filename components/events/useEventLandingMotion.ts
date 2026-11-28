"use client";

import { useEffect, type RefObject } from "react";

/** Progressive enhancement: content remains visible without JS; animate once per
 * viewport exposure, never delay interactive checkout or create API requests. */
export function useEventLandingMotion(root: RefObject<HTMLElement>, slug: string) {
  useEffect(() => {
    const element = root.current;
    if (!element || typeof window === "undefined") return;
    let disposed = false;
    let observer: IntersectionObserver | undefined;
    let mutation: MutationObserver | undefined;
    let summaryObserver: IntersectionObserver | undefined;
    let heroStarted = false;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const begin = () => {
      if (disposed || heroStarted || document.querySelector("[data-zalina-loading-overlay]")) return;
      heroStarted = true;
      element.dataset.eventHeroReady = "true";
    };
    if (typeof MutationObserver !== "undefined") {
      mutation = new MutationObserver(begin);
      mutation.observe(document.body, { childList: true, subtree: true });
    }
    begin();
    const safety = window.setTimeout(() => {
      if (!disposed && !heroStarted) { heroStarted = true; element.dataset.eventHeroReady = "true"; }
    }, 6500);
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.eventSeen = "true";
          observer?.unobserve(entry.target);
        }
      }, { threshold: 0.08 });
      element.querySelectorAll("[data-event-reveal]").forEach(node => observer?.observe(node));
      summaryObserver = new IntersectionObserver(entries => {
        element.dataset.eventSummaryVisible = entries.some(entry => entry.isIntersecting) ? "true" : "false";
      }, { threshold: 0.05 });
      const syncSummary = () => {
        const panel = element.querySelector("#event-order-summary");
        if (panel) summaryObserver?.observe(panel);
      };
      syncSummary();
      // The summary is mounted only after authoritative availability is loaded.
      const watch = new MutationObserver(syncSummary);
      watch.observe(element, { childList: true, subtree: true });
      const syncMotion = () => { element.dataset.eventMotion = media.matches ? "reduced" : "full"; };
      syncMotion();
      media.addEventListener("change", syncMotion);
      return () => { disposed = true; window.clearTimeout(safety); observer?.disconnect(); mutation?.disconnect(); summaryObserver?.disconnect(); watch.disconnect(); media.removeEventListener("change", syncMotion); };
    }
    return () => { disposed = true; window.clearTimeout(safety); mutation?.disconnect(); };
  }, [root, slug]);
}
