interface BadgeProps {
  kind: string;
  label?: string;
}

export function Badge({ kind, label }: BadgeProps) {
  const normalized = kind.trim().toLowerCase();
  let styleClass = "border-[#12B5AB] bg-[#E0F7F5] text-[#1B2335]";
  let text = label ?? (normalized || "unclassified");

  if (normalized === "phantom") {
    styleClass = "border-[#C93320] bg-[#C93320] text-white";
    text = label ?? "phantom";
  } else if (normalized === "misplaced") {
    styleClass = "border-[#D99B00] bg-[#FFC21F] text-[#1B2335]";
    text = label ?? "misplaced (hypothesis)";
  } else if (normalized === "delisted") {
    styleClass = "border-[#505A6E] bg-[#505A6E] text-white";
    text = label ?? "delisted";
  } else if (normalized === "negative" || normalized === "none") {
    styleClass = "border-[#25B26B] bg-[#25B26B] text-[#1B2335]";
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
