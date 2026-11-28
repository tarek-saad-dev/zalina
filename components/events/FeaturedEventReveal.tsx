"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Start the entrance once, after the homepage loaders and first viewport exposure.
 * Keep the card in normal document flow and pause decorative loops off-screen.
 */
export function FeaturedEventReveal({ children }: { children: ReactNode }) {
  const slot = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"idle" | "waiting" | "revealed">("idle");
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = slot.current;
    if (!element) return;
    let entered = false;
    let visible = false;
    let disposed = false;
    let mutation: MutationObserver | undefined;
    let intersection: IntersectionObserver | undefined;
    const attempt = () => {
      if (disposed || entered || !visible || document.querySelector("[data-zalina-loading-overlay]")) return;
      entered = true;
      setPhase("revealed");
      mutation?.disconnect();
    };
    const updateVisibility = (next: boolean) => {
      if (disposed) return;
      visible = next;
      setInView(next);
      attempt();
    };
    setPhase("waiting");
    if (typeof MutationObserver !== "undefined") {
      mutation = new MutationObserver(attempt);
      mutation.observe(document.body, { childList: true, subtree: true });
    }
    if (typeof IntersectionObserver !== "undefined") {
      intersection = new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        updateVisibility(entry.isIntersecting && entry.intersectionRatio >= 0.1);
      }, { threshold: [0, 0.1] });
      intersection.observe(element);
    } else {
      updateVisibility(true);
    }
    // Fail open if a loader is unexpectedly retained; never leave content invisible.
    const safety = window.setTimeout(() => {
      if (!entered && !disposed && !document.querySelector("[data-zalina-loading-overlay]")) {
        if (typeof MutationObserver === "undefined") { entered = true; setPhase("revealed"); }
        else attempt();
      } else if (!entered && !disposed && visible) {
        entered = true; setPhase("revealed"); mutation?.disconnect();
      }
    }, 7000);
    return () => {
      disposed = true;
      mutation?.disconnect();
      intersection?.disconnect();
      window.clearTimeout(safety);
    };
  }, []);

  return <div ref={slot} className="lux-hero-event-slot" data-event-card-reveal={phase} data-event-card-in-view={inView ? "true" : "false"}>{children}</div>;
}
