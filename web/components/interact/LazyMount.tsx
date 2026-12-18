"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

interface LazyMountProps {
  children: ReactNode;
  /** Reserved minimum height in px to prevent CLS before mount. */
  minHeight: number;
  /** Distance from viewport at which to mount (default 300px per loading policy). */
  rootMargin?: string;
  /** Test ID placed on the outer wrapper. */
  testId?: string;
  /** Label shown in the placeholder before mount (screen readers & no-JS note). */
  placeholderLabel?: string;
  /** Optional custom placeholder node. */
  fallback?: ReactNode;
  /** Optional DOM id for anchor navigation (#how-it-works etc.). */
  id?: string;
  className?: string;
}

/**
 * Mounts heavy children once the placeholder enters `rootMargin` of the viewport.
 * Reserves `minHeight` so zero layout shift occurs when content replaces placeholder.
 */
export function LazyMount({
  children,
  minHeight,
  rootMargin = "300px 0px",
  testId,
  placeholderLabel = "Loading section…",
  fallback,
  id,
  className = "",
}: LazyMountProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || mounted) {
      return;
    }
    // If user jumped to this anchor hash directly, mount immediately.
    if (
      id &&
      typeof window !== "undefined" &&
      window.location.hash === `#${id}`
    ) {
      const raf = window.requestAnimationFrame(() => setMounted(true));
      return () => window.cancelAnimationFrame(raf);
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
  }, [id, mounted, rootMargin]);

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
            <div
              aria-hidden="true"
              style={{ minHeight: `${minHeight}px` }}
              className="flex items-center justify-center rounded-xl border border-dashed border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-6 text-center font-mono text-xs text-[var(--ink-muted)]"
            >
              <span>{placeholderLabel}</span>
            </div>
          ))}
    </div>
  );
}
