"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useInteractionPolicy } from "@/lib/interact";

interface PointerFieldProps {
  children: ReactNode;
  className?: string;
  /** Maximum tilt in degrees when `tilt` is enabled (default 3.5). */
  maxTiltDeg?: number;
  /** Apply flat 2D/perspective tilt transform on hover. */
  tilt?: boolean;
  /** Test ID for testing. */
  testId?: string;
}

/**
 * Sets CSS custom properties `--px` and `--py` (0..1) and `--rx`/`--ry` (-1..1)
 * via rAF while hovering. Strictly disabled on touch (`!canHover`) and reduced motion.
 * Flat effects only — no radial-gradient glow or blur halo.
 */
export function PointerField({
  children,
  className = "",
  maxTiltDeg = 3.5,
  tilt = false,
  testId,
}: PointerFieldProps) {
  const ref = useRef<HTMLDivElement>(null);
  const policy = useInteractionPolicy();
  const active = policy.canHover && !policy.prefersReducedMotion;

  useEffect(() => {
    const el = ref.current;
    if (!el || !active) {
      if (el) {
        el.style.setProperty("--px", "0.5");
        el.style.setProperty("--py", "0.5");
        el.style.setProperty("--rx", "0");
        el.style.setProperty("--ry", "0");
        el.removeAttribute("data-pointer-active");
      }
      return;
    }

    let rafId: number | null = null;
    let nextX = 0.5;
    let nextY = 0.5;

    const flush = () => {
      rafId = null;
      el.style.setProperty("--px", nextX.toFixed(3));
      el.style.setProperty("--py", nextY.toFixed(3));
      el.style.setProperty("--rx", ((nextX - 0.5) * 2).toFixed(3));
      el.style.setProperty("--ry", ((nextY - 0.5) * 2).toFixed(3));
    };

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      nextX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      nextY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      el.setAttribute("data-pointer-active", "true");
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const onLeave = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      el.style.setProperty("--px", "0.5");
      el.style.setProperty("--py", "0.5");
      el.style.setProperty("--rx", "0");
      el.style.setProperty("--ry", "0");
      el.removeAttribute("data-pointer-active");
    };

    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave, { passive: true });

    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [active]);

  const style = {
    "--px": "0.5",
    "--py": "0.5",
    "--rx": "0",
    "--ry": "0",
    "--tilt-max": `${maxTiltDeg}deg`,
  } as CSSProperties;

  return (
    <div
      ref={ref}
      data-testid={testId}
      data-pointer-tilt={tilt && active ? "true" : "false"}
      style={style}
      className={`pr-pointer-field ${tilt ? "pr-pointer-tilt" : ""} ${className}`}
    >
      {children}
    </div>
  );
}
