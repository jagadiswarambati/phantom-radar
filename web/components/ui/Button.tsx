import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#C93320] text-white border-[#C93320] hover:bg-[#AA2818] focus-visible:outline-[#1B2335]",
  secondary:
    "bg-white text-[#1B2335] border-[#1B2335] hover:bg-[#FFF0D6] focus-visible:outline-[#1B2335]",
  ghost:
    "bg-transparent text-[#1B2335] border-transparent hover:bg-[#FFF0D6] focus-visible:outline-[#1B2335]",
};

export function Button({
  variant = "primary",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
