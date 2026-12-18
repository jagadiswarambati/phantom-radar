import type { ReactNode } from "react";

/** Shelf-edge row styled like a flat retail price tag using container queries. */
export function PriceTag({
  rank,
  children,
  meta,
  className = "",
}: {
  rank?: ReactNode;
  children: ReactNode;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`pr-cq-host pr-hover-lift rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 py-3 ${className}`}
    >
      <div className="pr-cq-price-tag">
        {rank !== undefined ? (
          <div className="flex h-9 w-11 shrink-0 items-center justify-center rounded border-2 border-[var(--ink)] bg-[var(--sunflower)] font-mono text-sm font-bold text-[var(--accent-ink)]">
            {rank}
          </div>
        ) : null}
        <div className="min-w-0">{children}</div>
        {meta !== undefined ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-xs text-[var(--ink-muted)]">
            {meta}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Stamped type label evoking a stockroom rubber stamp. */
export function Stamp({
  tone = "ink",
  children,
  className = "",
}: {
  tone?: "ink" | "tomato" | "sunflower" | "teal" | "delisted";
  children: ReactNode;
  className?: string;
}) {
  const styles: Record<typeof tone, string> = {
    ink: "border-[var(--ink)] text-[var(--ink)] bg-[var(--bg-surface)]",
    tomato: "border-[var(--tomato)] text-[var(--ink)] bg-[var(--tomato-soft)]",
    sunflower:
      "border-[var(--sunflower-border)] text-[var(--accent-ink)] bg-[var(--sunflower)]",
    teal: "border-[var(--teal)] text-[var(--ink)] bg-[var(--teal-soft)]",
    delisted:
      "border-[var(--delisted)] text-[var(--ink)] bg-[var(--delisted-soft)]",
  };
  return (
    <span
      className={`inline-flex items-center rounded-sm border-2 border-dashed px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** Flat die-cut sticker badge with subtle peel lift on fine hover pointers. */
export function Sticker({
  tone = "sunflower",
  children,
  className = "",
}: {
  tone?: "sunflower" | "tomato" | "teal" | "sky" | "grass" | "paper";
  children: ReactNode;
  className?: string;
}) {
  const styles: Record<typeof tone, string> = {
    sunflower:
      "border-[var(--sunflower-border)] bg-[var(--sunflower)] text-[var(--accent-ink)]",
    tomato:
      "border-[var(--tomato)] bg-[var(--tomato)] text-[var(--tomato-ink)]",
    teal: "border-[var(--ink)] bg-[var(--teal)] text-[var(--accent-ink)]",
    sky: "border-[var(--ink)] bg-[var(--sky)] text-[var(--accent-ink)]",
    grass: "border-[var(--ink)] bg-[var(--grass)] text-[var(--accent-ink)]",
    paper: "border-[var(--ink)] bg-[var(--bg-paper-warm)] text-[var(--ink)]",
  };
  return (
    <span
      className={`pr-sticker-peel inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** Masking-tape strip accent that wiggles gently on pointer hover. */
export function Tape({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`pr-tape-wiggle inline-flex items-center border border-[var(--sunflower-border)] bg-[var(--sunflower-soft)] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink)] ${className}`}
    >
      {children}
    </span>
  );
}

/** Decorative barcode divider stripe pattern using CSS repeating-linear-gradient. */
export function BarcodeDivider({
  label,
  className = "",
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden={label ? undefined : true}
      className={`flex items-center gap-3 ${className}`}
    >
      <div className="pr-barcode h-2.5 flex-1 opacity-70" />
      {label ? (
        <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--ink-muted)]">
          {label}
        </span>
      ) : null}
      <div className="pr-barcode h-2.5 flex-1 opacity-70" />
    </div>
  );
}

/** Keyboard shortcut keycap badge. */
export function Kbd({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={`inline-flex min-w-[22px] items-center justify-center rounded border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[var(--ink)] ${className}`}
    >
      {children}
    </kbd>
  );
}
