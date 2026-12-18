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
        className={`pr-popover pr-anchored-panel z-50 rounded-xl border border-[var(--ink)] bg-[var(--bg-surface)] p-3 text-[var(--ink)] shadow-md ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Accessible hover/focus/tap tooltip using the native Popover API so it renders
 * in the top layer (never clipped by `overflow-x-auto` tables) and works on touch.
 */
export function Tooltip({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const autoId = useId().replace(/:/g, "");
  const id = `tip-${autoId}`;
  const anchorName = `--tip-anchor-${autoId}`;

  return (
    <span className={`inline-flex items-center ${className}`}>
      <button
        type="button"
        popoverTarget={id}
        aria-describedby={id}
        style={{ anchorName } as CSSProperties}
        className="inline-flex min-h-[44px] items-center rounded-md px-1 underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
      >
        {children}
      </button>
      <span
        id={id}
        role="tooltip"
        popover="auto"
        style={{ positionAnchor: anchorName } as CSSProperties}
        className="pr-popover pr-tooltip-panel z-50 max-w-xs rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs font-semibold normal-case text-[var(--ink)] shadow-md"
      >
        {label}
      </span>
    </span>
  );
}
