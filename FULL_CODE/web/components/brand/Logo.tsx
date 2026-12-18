interface LogoProps {
  variant?: "full" | "compact";
  className?: string;
}

export function Logo({ variant = "full", className = "" }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        aria-hidden="true"
        viewBox="0 0 36 36"
        className="h-10 w-10 shrink-0 text-[var(--ink)]"
        fill="none"
      >
        {/* Solid left & right stock crates */}
        <rect
          x="3"
          y="14"
          width="8"
          height="13"
          rx="1.5"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <rect
          x="25"
          y="12"
          width="8"
          height="15"
          rx="1.5"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        {/* Phantom missing slot in center */}
        <rect
          x="14"
          y="11"
          width="8"
          height="16"
          rx="1.5"
          fill="var(--tomato-soft)"
          stroke="var(--tomato)"
          strokeWidth="1.75"
          strokeDasharray="2.5 2"
        />
        {/* Radar detection arc over empty slot */}
        <path
          d="M11 8.5C13.2 5.9 15.6 4.75 18 4.75C20.4 4.75 22.8 5.9 25 8.5"
          stroke="var(--teal)"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <circle cx="18" cy="8.5" r="1.75" fill="var(--tomato)" />
        {/* Shelf beam */}
        <line
          x1="2"
          y1="29.5"
          x2="34"
          y2="29.5"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      {variant === "full" ? (
        <span className="font-display text-xl font-extrabold tracking-tight text-[var(--ink)]">
          Phantom Radar
        </span>
      ) : null}
    </span>
  );
}
