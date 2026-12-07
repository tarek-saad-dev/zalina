"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { registerGSAP } from "@/lib/motion/gsap";
import { defaultCapability, getDeviceCapability, type DeviceCapability } from "@/lib/motion/deviceCapability";
import { SmoothScrollProvider } from "./SmoothScrollProvider";

type MotionContextValue = { ready: boolean; reducedMotion: boolean; capability: DeviceCapability };
const MotionContext = createContext<MotionContextValue>({ ready: false, reducedMotion: false, capability: defaultCapability });
export function useMotion() { return useContext(MotionContext); }

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<MotionContextValue>({ ready: false, reducedMotion: false, capability: defaultCapability });
  useEffect(() => {
    registerGSAP();
    if (typeof window.matchMedia !== "function") {
      setState({ ready: true, reducedMotion: false, capability: getDeviceCapability() });
      return;
    }
    const queries = ["(max-width: 767px)", "(min-width: 1024px)", "(hover: hover) and (pointer: fine)", "(pointer: coarse)", "(prefers-reduced-motion: reduce)"].map(query => window.matchMedia(query));
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection;
    const update = () => {
      const reducedMotion = queries[4].matches;
      document.documentElement.dataset.reducedMotion = String(reducedMotion);
      setState({ ready: true, reducedMotion, capability: getDeviceCapability() });
    };
    update();
    queries.forEach(query => query.addEventListener?.("change", update));
    connection?.addEventListener("change", update);
    return () => {
      queries.forEach(query => query.removeEventListener?.("change", update));
      connection?.removeEventListener("change", update);
    };
  }, []);
  const value = useMemo(() => state, [state]);
  return <MotionContext.Provider value={value}><SmoothScrollProvider enabled={state.ready && state.capability.prefersSmoothScroll}>{children}</SmoothScrollProvider></MotionContext.Provider>;
}
