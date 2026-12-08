"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Reveal once on viewport entry while keeping server-rendered content visible. */
export function FeaturedEventReveal({ children }: { children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"idle" | "revealed">("idle");
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = slot.current;
    if (!element) return;
    let intersecting = false;
    const update = () => {
      const visible = intersecting && document.visibilityState === "visible";
      setInView(visible);
      if (visible) setPhase("revealed");
    };
    const observer = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      intersecting = entry.isIntersecting && entry.intersectionRatio >= 0.1;
      update();
    }, { threshold: [0, 0.1] });
    if (observer) observer.observe(element);
    else { intersecting = true; update(); }
    document.addEventListener("visibilitychange", update);
    return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, []);

  return <div ref={slot} className="lux-hero-event-slot" data-event-card-reveal={phase} data-event-card-in-view={inView ? "true" : "false"}>{children}</div>;
}
