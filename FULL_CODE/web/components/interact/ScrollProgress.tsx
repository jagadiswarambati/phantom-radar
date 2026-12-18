"use client";

import { useEffect, useRef } from "react";

interface ScrollProgressProps {
  className?: string;
}

/**
 * Top hairline scroll progress bar. Uses pure CSS `animation-timeline: scroll()`
 * where supported, and falls back to a passive scroll listener updating scaleX via rAF.
 */
export function ScrollProgress({ className = "" }: ScrollProgressProps) {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof window === "undefined") {
      return;
    }
    const supportsScrollTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "scroll()");
    if (supportsScrollTimeline) {
      return;
    }

    let rafId: number | null = null;
    const update = () => {
      rafId = null;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio =
        max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
      el.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed top-0 right-0 left-0 z-50 h-[3px] bg-transparent ${className}`}
    >
      <div
        ref={barRef}
        className="pr-scroll-progress h-full w-full origin-left bg-[var(--tomato)]"
      />
    </div>
  );
}
