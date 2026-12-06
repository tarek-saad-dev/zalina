"use client";

import React from "react";

// Kept as a compatibility boundary for the public pages that report image readiness.
// Rendering and interaction never depend on an image or client-side hydration.
export function useHeroReveal() {
  return null;
}

export function useMarkHeroReady() {
  return () => {};
}

export function HeroRevealGate({ children }: { children: React.ReactNode; safetyTimeoutMs?: number }) {
  return <>{children}</>;
}
