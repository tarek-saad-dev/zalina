"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import type Lenis from "lenis";
import { gsap, ScrollTrigger } from "@/lib/motion/gsap";

type SmoothScrollContextValue = { lenis: Lenis | null; enabled: boolean };
const SmoothScrollContext = createContext<SmoothScrollContextValue>({ lenis: null, enabled: false });
export function useSmoothScroll() { return useContext(SmoothScrollContext); }

export function SmoothScrollProvider({ children, enabled = false }: { children: React.ReactNode; enabled?: boolean }) {
  const [lenis, setLenis] = useState<Lenis | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let instance: Lenis | null = null;
    let observer: ResizeObserver | null = null;
    let frame: number | null = null;
    let tickerAttached = false;
    const tick = (time: number) => instance?.raf(time * 1000);
    const visibility = () => {
      if (document.hidden && tickerAttached) { gsap.ticker.remove(tick); tickerAttached = false; }
      else if (!document.hidden && !tickerAttached && instance) { gsap.ticker.add(tick); tickerAttached = true; }
    };
    const scheduleRefresh = () => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => { frame = null; instance?.resize(); ScrollTrigger.refresh(); });
    };
    void import("lenis").then(({ default: LenisClass }) => {
      if (cancelled) return;
      instance = new LenisClass({ autoRaf: false, lerp: 0.085, smoothWheel: true, syncTouch: false, touchMultiplier: 1.2 });
      instance.on("scroll", ScrollTrigger.update);
      document.documentElement.classList.add("lenis", "lenis-smooth", "zalina-smooth-scroll");
      document.addEventListener("visibilitychange", visibility);
      visibility();
      if (typeof ResizeObserver !== "undefined") { observer = new ResizeObserver(scheduleRefresh); observer.observe(document.body); }
      setLenis(instance);
      scheduleRefresh();
    }).catch(() => { /* Native scrolling remains available if the enhancement cannot load. */ });
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", visibility);
      if (tickerAttached) gsap.ticker.remove(tick);
      if (frame !== null) cancelAnimationFrame(frame);
      observer?.disconnect();
      instance?.destroy();
      document.documentElement.classList.remove("lenis", "lenis-smooth", "zalina-smooth-scroll");
      setLenis(null);
    };
  }, [enabled]);
  const value = useMemo(() => ({ lenis, enabled: enabled && lenis !== null }), [lenis, enabled]);
  return <SmoothScrollContext.Provider value={value}>{children}</SmoothScrollContext.Provider>;
}
