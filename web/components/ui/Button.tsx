import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--tomato)] text-[var(--tomato-ink)] border-[var(--tomato)] hover:bg-[var(--tomato-hover)] focus-visible:outline-[var(--ink)]",
  secondary:
    "bg-[var(--bg-surface)] text-[var(--ink)] border-[var(--ink)] hover:bg-[var(--bg-paper-warm)] focus-visible:outline-[var(--ink)]",
  ghost:
    "bg-transparent text-[var(--ink)] border-transparent hover:bg-[var(--bg-paper-warm)] focus-visible:outline-[var(--ink)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "min-h-[44px] px-4 py-2 text-xs",
  md: "min-h-[52px] px-5 py-2.5 text-sm",
  lg: "min-h-[60px] px-7 py-3 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center rounded-lg border font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
