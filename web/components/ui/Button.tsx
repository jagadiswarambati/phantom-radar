import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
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
