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
    setLenis(null);
    if (!enabled) return;
    let cancelled = false;
    let instance: Lenis | null = null;
    let observer: ResizeObserver | null = null;
    let frame: number | null = null;
    let tickerAttached = false;
    let listenerAttached = false;
    let tornDown = false;
    let initializationStarted = false;
    const root = document.documentElement;
    const classNames = ["lenis", "lenis-smooth", "zalina-smooth-scroll"];
    const originalClasses = new Set(classNames.filter((name) => root.classList.contains(name)));
    const safely = (release: () => void) => { try { release(); } catch { /* Continue releasing the remaining resources. */ } };
    const teardown = () => {
      if (tornDown) return;
      tornDown = true;
      if (observer) safely(() => observer?.disconnect());
      if (frame !== null) safely(() => cancelAnimationFrame(frame!));
      if (tickerAttached) safely(() => gsap.ticker.remove(tick));
      if (listenerAttached) safely(() => document.removeEventListener("visibilitychange", visibility));
      if (instance) safely(() => instance?.destroy());
      observer = null; frame = null; instance = null; tickerAttached = false; listenerAttached = false;
      if (initializationStarted) for (const name of classNames) safely(() => {
        if (originalClasses.has(name)) root.classList.add(name);
        else root.classList.remove(name);
      });
    };
    const tick = (time: number) => { if (!tornDown && !cancelled) instance?.raf(time * 1000); };
    const visibility = () => {
      if (tornDown || cancelled || !instance) return;
      if (document.hidden && tickerAttached) { gsap.ticker.remove(tick); tickerAttached = false; }
      else if (!document.hidden && !tickerAttached && instance) { tickerAttached = true; gsap.ticker.add(tick); }
    };
    const scheduleRefresh = () => {
      if (tornDown || cancelled || !instance || frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (tornDown || cancelled || !instance) return;
        instance.resize(); ScrollTrigger.refresh();
      });
    };
    void import("lenis").then(({ default: LenisClass }) => {
      if (cancelled) return;
      initializationStarted = true;
      instance = new LenisClass({ autoRaf: false, lerp: 0.085, smoothWheel: true, syncTouch: false, touchMultiplier: 1.2 });
      instance.on("scroll", ScrollTrigger.update);
      document.documentElement.classList.add("lenis", "lenis-smooth", "zalina-smooth-scroll");
      listenerAttached = true;
      document.addEventListener("visibilitychange", visibility);
      visibility();
      if (typeof ResizeObserver !== "undefined") { observer = new ResizeObserver(scheduleRefresh); observer.observe(document.body); }
      scheduleRefresh();
      setLenis(instance);
    }).catch(() => {
      teardown();
      if (!cancelled) setLenis(null);
    });
    return () => {
      cancelled = true;
      teardown();
    };
  }, [enabled]);
  const value = useMemo(() => ({ lenis, enabled: enabled && lenis !== null }), [lenis, enabled]);
  return <SmoothScrollContext.Provider value={value}>{children}</SmoothScrollContext.Provider>;
}
