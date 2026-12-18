"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

interface RevealProps {
  children: ReactNode;
  /** Stagger index passed as CSS variable `--i`. */
  index?: number;
  /** IntersectionObserver rootMargin (default 120px before viewport). */
  rootMargin?: string;
  /** Visual variant: flat rise, stamp settle, or subtle fade. */
  variant?: "rise" | "stamp" | "fade";
  className?: string;
}

export function Reveal({
  children,
  index = 0,
  rootMargin = "0px 0px -40px 0px",
  variant = "rise",
  className = "",
}: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) {
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      const raf = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin, threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin, visible]);

  const style = { "--i": index } as CSSProperties;

  return (
    <div
      ref={ref}
      data-reveal={variant}
      data-revealed={visible ? "true" : "false"}
      style={style}
      className={`pr-reveal ${className}`}
    >
      {children}
    </div>
  );
}
