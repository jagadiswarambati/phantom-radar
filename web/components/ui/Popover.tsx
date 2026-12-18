"use client";

import { useId, type CSSProperties, type ReactNode } from "react";

interface PopoverProps {
  trigger: ReactNode;
  children: ReactNode;
  triggerLabel?: string;
  triggerClassName?: string;
  panelClassName?: string;
  panelId?: string;
}

/** Native Popover API trigger + anchored panel with CSS anchor positioning fallback. */
export function Popover({
  trigger,
  children,
  triggerLabel,
  triggerClassName = "",
  panelClassName = "",
  panelId,
}: PopoverProps) {
  const autoId = useId().replace(/:/g, "");
  const id = panelId ?? `pr-pop-${autoId}`;
  const anchorName = `--anchor-${autoId}`;

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        popoverTarget={id}
        aria-label={triggerLabel}
        style={{ anchorName } as CSSProperties}
        className={triggerClassName}
      >
        {trigger}
      </button>
      <div
        id={id}
        popover="auto"
        style={{ positionAnchor: anchorName } as CSSProperties}
        className={`pr-popover pr-anchored-panel z-50 rounded-xl border border-[var(--ink)] bg-[var(--bg-surface)] p-2 text-[var(--ink)] shadow-md ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

/** Accessible hover/focus tooltip backed by CSS anchor positioning fallback. */
export function Tooltip({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  return (
    <span className={`group/tip relative inline-flex ${className}`}>
      <span aria-describedby={`tip-${id}`} className="inline-flex">
        {children}
      </span>
      <span
        id={`tip-${id}`}
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-[var(--ink)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[11px] font-semibold text-[var(--ink)] opacity-0 transition-opacity duration-150 group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}
