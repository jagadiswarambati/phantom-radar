"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useWake, wake } from "@/lib/interact";

interface LazyMountProps {
  children: ReactNode;
  /** Reserved minimum height in px to prevent CLS before mount. */
  minHeight: number;
  /** Distance from viewport at which to mount (default 300px per loading policy). */
  rootMargin?: string;
  /** Test ID placed on the outer wrapper. */
  testId?: string;
  /** Kept for backwards API compatibility; invisible spacers never show text pre-reveal. */
  placeholderLabel?: string;
  /** Optional custom placeholder node. */
  fallback?: ReactNode;
  /** Optional DOM id for anchor navigation (#how-it-works etc.). */
  id?: string;
  className?: string;
}

/**
 * Mounts heavy children only when the page is awake AND the placeholder enters
 * `rootMargin` of the viewport. Reserves `minHeight` with an invisible spacer
 * (zero dashed boxes or placeholder text). Also reacts to initial hash and
 * `hashchange` so jump links wake, mount, and scroll to the target cleanly.
 */
export function LazyMount({
  children,
  minHeight,
  rootMargin = "300px 0px",
  testId,
  fallback,
  id,
  className = "",
}: LazyMountProps) {
  const ref = useRef<HTMLDivElement>(null);
  const wakeState = useWake();
  const isAwake = wakeState === "awake";
  const [mounted, setMounted] = useState(false);

  // React to initial hash and subsequent hashchange events for anchor links.
  useEffect(() => {
    if (!id || typeof window === "undefined") {
      return;
    }
    const checkHash = (shouldScroll: boolean) => {
      if (window.location.hash !== `#${id}`) {
        return;
      }
      wake();
      setMounted(true);
      if (shouldScroll) {
        window.requestAnimationFrame(() => {
          ref.current?.scrollIntoView({ behavior: "auto", block: "start" });
        });
      }
    };
    const raf = window.requestAnimationFrame(() => checkHash(false));
    const onHashChange = () => checkHash(true);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [id]);

  // Mount when awake and within `rootMargin` of the viewport.
  useEffect(() => {
    const el = ref.current;
    if (!el || mounted || !isAwake) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      const raf = window.requestAnimationFrame(() => setMounted(true));
      return () => window.cancelAnimationFrame(raf);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin, threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isAwake, mounted, rootMargin]);

  const style: CSSProperties = {
    minHeight: mounted ? undefined : `${minHeight}px`,
    containIntrinsicSize: `auto ${minHeight}px`,
  };

  return (
    <div
      ref={ref}
      id={id}
      data-testid={testId}
      data-lazy-mounted={mounted ? "true" : "false"}
      style={style}
      className={`pr-cv-auto ${className}`}
    >
      {mounted
        ? children
        : (fallback ?? (
            <div aria-hidden="true" style={{ minHeight: `${minHeight}px` }} />
          ))}
    </div>
  );
}
