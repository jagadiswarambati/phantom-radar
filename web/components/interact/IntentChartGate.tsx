"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIntent } from "@/lib/interact";

interface IntentChartGateProps {
  /** Reserved height in px so zero CLS happens when the chart chunk mounts. */
  height: number;
  /** Label shown inside the static placeholder before load. */
  label: string;
  /** Optional callback to start preloading the dynamic chart chunk. */
  onPreload?: () => void;
  /** Content rendered once intent or viewport entry triggers. */
  children: ReactNode;
  testId?: string;
}

/**
 * Loads heavy chart chunks (ECharts) on the FIRST of:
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
  const [armed, setArmed] = useState(false);

  const arm = () => {
    onPreload?.();
    setArmed(true);
  };

  useIntent(ref, {
    distance: 160,
    once: true,
    enabled: !armed,
    onIntent: arm,
  });

  useEffect(() => {
    const el = ref.current;
    if (!el || armed) {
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
  }, [armed, onPreload]);

  return (
    <div
      ref={ref}
      data-testid={testId}
      data-chart-armed={armed ? "true" : "false"}
      style={{ minHeight: `${height}px` }}
      className="w-full"
    >
      {armed ? (
        children
      ) : (
        <div
          style={{ height: `${height}px` }}
          className="flex w-full items-center justify-center rounded-lg border border-dashed border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 text-center font-mono text-xs text-[var(--ink-muted)]"
        >
          {label}
        </div>
      )}
    </div>
  );
}
