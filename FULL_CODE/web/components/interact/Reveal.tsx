"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { clampStaggerIndex, registerRevealTarget } from "@/lib/interact";

type RevealTag = "div" | "section" | "header" | "footer" | "article" | "aside";

interface RevealProps {
  children: ReactNode;
  /** Stagger index passed as CSS variable `--i` (capped at 6 steps of 60ms). */
  index?: number;
  /** Visual variant: flat rise, stamp settle, or opacity-only fade (use fade for sticky/fixed). */
  variant?: "rise" | "stamp" | "fade";
  /** Optional HTML wrapper tag (defaults to `div`). */
  as?: RevealTag;
  className?: string;
}

export function Reveal({
  children,
  index = 0,
  variant = "rise",
  as = "div",
  className = "",
}: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) {
      return;
    }
    return registerRevealTarget(el, () => {
      setVisible(true);
    });
  }, [visible]);

  const style = { "--i": clampStaggerIndex(index) } as CSSProperties;
  const props = {
    ref: ref as never,
    "data-reveal": variant,
    "data-revealed": visible ? "true" : "false",
    style,
    className: `pr-reveal ${className}`,
  };

  switch (as) {
    case "section":
      return <section {...props}>{children}</section>;
    case "header":
      return <header {...props}>{children}</header>;
    case "footer":
      return <footer {...props}>{children}</footer>;
    case "article":
      return <article {...props}>{children}</article>;
    case "aside":
      return <aside {...props}>{children}</aside>;
    default:
      return <div {...props}>{children}</div>;
  }
}
