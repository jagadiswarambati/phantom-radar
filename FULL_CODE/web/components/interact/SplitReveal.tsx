import type { CSSProperties, ReactNode } from "react";

interface SplitRevealProps {
  /** Text split into words purely at render time (no JS text-splitting library). */
  text: string;
  /** Optional class applied to the outer span. */
  className?: string;
  /** Optional prefix / suffix nodes rendered inline. */
  children?: ReactNode;
  /** Starting stagger index. */
  startIndex?: number;
}

/** CSS-only staggered word reveal using `--i` custom property; complete without JS. */
export function SplitReveal({
  text,
  className = "",
  startIndex = 0,
}: SplitRevealProps) {
  const words = text.trim().split(/\s+/);
  return (
    <span className={`pr-split-reveal ${className}`}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`}>
          <span
            className="pr-split-word"
            style={{ "--i": startIndex + idx } as CSSProperties}
          >
            {word}
          </span>
          {idx < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
