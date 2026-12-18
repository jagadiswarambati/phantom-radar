"use client";

import { usePathname } from "next/navigation";
import { ViewTransition, useEffect, useRef, type ReactNode } from "react";

import { Reveal } from "@/components/interact";

let hasNavigatedOnce = false;

/**
 * Wraps route leaf content in React 19.3 `<ViewTransition>` with directional
 * forward/back animations (`default="none"` keeps unrelated transitions quiet).
 * Also moves focus to the page `<h1>` on subsequent client-side navigations.
 */
export function RouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasNavigatedOnce) {
      hasNavigatedOnce = true;
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const h1 = containerRef.current?.querySelector("h1");
      if (h1 instanceof HTMLElement) {
        if (!h1.hasAttribute("tabindex")) {
          h1.setAttribute("tabindex", "-1");
        }
        h1.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pathname]);

  return (
    <ViewTransition
      enter={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      exit={{
        "nav-forward": "nav-forward",
        "nav-back": "nav-back",
        default: "none",
      }}
      default="none"
    >
      <div ref={containerRef} className="space-y-4">
        <Reveal variant="fade" className="space-y-4">
          {children}
        </Reveal>
      </div>
    </ViewTransition>
  );
}
