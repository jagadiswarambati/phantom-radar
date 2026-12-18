"use client";

import { useEffect, useRef, useState } from "react";
import {
  registerRevealTarget,
  useInteractionPolicy,
  useWake,
} from "@/lib/interact";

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
 * Counts smoothly from 0 to `value` once the page is awake and the counter
 * enters view (using the shared reveal observer). Starts at 0 when motion is
 * allowed so there is no flash from final -> 0 -> final. The exact final value
 * is always rendered inside an `sr-only` span for screen readers and no-JS.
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
  const wakeState = useWake();
  const [displayValue, setDisplayValue] = useState<number>(0);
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
    if (
      !el ||
      policy.prefersReducedMotion ||
      wakeState !== "awake" ||
      animatedRef.current
    ) {
      return;
    }

    let rafId: number | null = null;
    const unregister = registerRevealTarget(el, () => {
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
    });

    return () => {
      unregister();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [durationMs, policy.prefersReducedMotion, value, wakeState]);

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
