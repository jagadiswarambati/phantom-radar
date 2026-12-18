"use client";

import { useEffect, useRef, useState } from "react";
import { useInteractionPolicy } from "@/lib/interact";

interface CountUpProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
  locale?: string;
}

/**
 * Counts smoothly from 0 to `value` when scrolled into view.
 * Final formatted value is always rendered in SSR and in an `sr-only` span so
 * screen readers, no-JS visitors, and reduced-motion users always get the exact figure.
 */
export function CountUp({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  durationMs = 700,
  className = "",
  locale,
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const policy = useInteractionPolicy();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const animatedRef = useRef(false);

  const format = (num: number) =>
    locale
      ? num.toLocaleString(locale, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : num.toFixed(decimals);

  const finalText = `${prefix}${format(value)}${suffix}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || policy.prefersReducedMotion || animatedRef.current) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      return;
    }

    let rafId: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) {
          return;
        }
        observer.disconnect();
        animatedRef.current = true;
        const start = performance.now();
        const tick = (now: number) => {
          const progress = Math.min(1, (now - start) / durationMs);
          const eased = 1 - Math.pow(1 - progress, 3);
          setDisplayValue(value * eased);
          if (progress < 1) {
            rafId = window.requestAnimationFrame(tick);
          } else {
            setDisplayValue(value);
          }
        };
        rafId = window.requestAnimationFrame(tick);
      },
      { threshold: 0.2 },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [durationMs, policy.prefersReducedMotion, value]);

  const activeText = policy.prefersReducedMotion
    ? finalText
    : `${prefix}${format(displayValue)}${suffix}`;

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      <span className="sr-only">{finalText}</span>
      <span aria-hidden="true">{activeText}</span>
    </span>
  );
}
