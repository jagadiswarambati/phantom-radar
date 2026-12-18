interface BadgeProps {
  kind: string;
  label?: string;
}

export function Badge({ kind, label }: BadgeProps) {
  const normalized = kind.trim().toLowerCase();
  let styleClass =
    "border-[var(--teal)] bg-[var(--teal-soft)] text-[var(--ink)]";
  let text = label ?? (normalized || "unclassified");

  if (normalized === "phantom") {
    styleClass =
      "border-[var(--tomato)] bg-[var(--tomato)] text-[var(--tomato-ink)]";
    text = label ?? "phantom";
  } else if (normalized === "misplaced") {
    styleClass =
      "border-[var(--sunflower-border)] bg-[var(--sunflower)] text-[var(--accent-ink)]";
    text = label ?? "misplaced (hypothesis)";
  } else if (normalized === "delisted") {
    styleClass =
      "border-[var(--delisted)] bg-[var(--delisted)] text-[var(--delisted-ink)]";
    text = label ?? "delisted";
  } else if (normalized === "negative" || normalized === "none") {
    styleClass =
      "border-[var(--grass)] bg-[var(--grass)] text-[var(--accent-ink)]";
    text = label ?? "negative (no phantom in truth)";
  }

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold tracking-tight ${styleClass}`}
    >
      {text}
    </span>
  );
}
