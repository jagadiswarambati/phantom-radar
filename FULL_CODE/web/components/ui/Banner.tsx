interface BannerProps {
  tone?: "info" | "warning" | "error";
  children: React.ReactNode;
}

const TONE_MAP = {
  info: "border-[var(--sky)] bg-[var(--sky-soft)] text-[var(--ink)]",
  warning:
    "border-[var(--sunflower-border)] bg-[var(--sunflower-soft)] text-[var(--ink)]",
  error: "border-[var(--tomato)] bg-[var(--tomato-soft)] text-[var(--ink)]",
} as const;

export function Banner({ tone = "info", children }: BannerProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm font-medium ${TONE_MAP[tone]}`}
    >
      {children}
    </div>
  );
}
