"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIntent, useWake } from "@/lib/interact";

interface IntentChartGateProps {
  /** Reserved height in px so zero CLS happens when the chart chunk mounts. */
  height: number;
  /** Accessible label for the placeholder container before load. */
  label: string;
  /** Optional callback to start preloading the dynamic chart chunk. */
  onPreload?: () => void;
  /** Content rendered once awake + intent or viewport entry triggers. */
  children: ReactNode;
  testId?: string;
}

/**
 * Loads heavy chart chunks (ECharts) only after the page is awake, on the
 * FIRST of:
 * 1) pointer within 160 px of the chart placeholder
 * 2) keyboard focus
 * 3) touchstart
 * 4) placeholder entering the viewport (IntersectionObserver)
 */
export function IntentChartGate({
  height,
  label,
  onPreload,
  children,
  testId,
}: IntentChartGateProps) {
  const ref = useRef<HTMLDivElement>(null);
  const wakeState = useWake();
  const isAwake = wakeState === "awake";
  const [armed, setArmed] = useState(false);

  const arm = () => {
    onPreload?.();
    setArmed(true);
  };

  useIntent(ref, {
    distance: 160,
    once: true,
    enabled: isAwake && !armed,
    onIntent: arm,
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || armed || !isAwake) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      const raf = window.requestAnimationFrame(() => {
        onPreload?.();
        setArmed(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onPreload?.();
          setArmed(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px", threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [armed, isAwake, onPreload]);

  return (
    <div
      ref={ref}
      data-testid={testId}
      data-chart-armed={armed ? "true" : "false"}
      aria-label={armed ? undefined : label}
      style={{ minHeight: `${height}px` }}
      className="w-full"
    >
      {armed ? (
        children
      ) : (
        <div aria-hidden="true" style={{ height: `${height}px` }} />
      )}
    </div>
  );
}
