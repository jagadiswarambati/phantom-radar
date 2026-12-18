"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useInteractionPolicy } from "@/lib/interact";

interface MagneticProps {
  children: ReactNode;
  /** Max pull offset in px (default 5). */
  strength?: number;
  className?: string;
}

/** Flat magnetic nudge on fine hover pointers; completely inert on touch and reduced motion. */
export function Magnetic({
  children,
  strength = 5,
  className = "",
}: MagneticProps) {
  const ref = useRef<HTMLDivElement>(null);
  const policy = useInteractionPolicy();
  const active = policy.canHover && !policy.prefersReducedMotion;

  useEffect(() => {
    const el = ref.current;
    if (!el || !active) {
      if (el) {
        el.style.transform = "";
      }
      return;
    }
    let rafId: number | null = null;
    let tx = 0;
    let ty = 0;

    const flush = () => {
      rafId = null;
      el.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
    };

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      tx = Math.max(-1, Math.min(1, dx)) * strength;
      ty = Math.max(-1, Math.min(1, dy)) * strength;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flush);
      }
    };

    const onLeave = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      el.style.transform = "";
    };

    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave, { passive: true });
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      el.style.transform = "";
    };
  }, [active, strength]);

  return (
    <div
      ref={ref}
      className={`inline-flex transition-transform duration-150 ease-out motion-reduce:transform-none motion-reduce:transition-none ${className}`}
    >
      {children}
    </div>
  );
}
