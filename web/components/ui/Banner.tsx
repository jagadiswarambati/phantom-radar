interface BannerProps {
  tone?: "info" | "warning" | "error";
  children: React.ReactNode;
}

const TONE_MAP = {
  info: "border-[#2F9CFF] bg-[#E6F2FF] text-[#1B2335]",
  warning: "border-[#D99B00] bg-[#FFF4CC] text-[#1B2335]",
  error: "border-[#C93320] bg-[#FFE7E2] text-[#1B2335]",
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
