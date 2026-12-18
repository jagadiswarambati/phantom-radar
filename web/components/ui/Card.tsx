import type { HTMLAttributes, ReactNode } from "react";

interface CardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "", ...rest }: CardProps) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)] p-5 shadow-xs ${className}`}
      {...rest}
    >
      {children}
    </section>
  );
}
