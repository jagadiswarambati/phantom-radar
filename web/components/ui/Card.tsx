import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <section
      className={`min-w-0 rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)] p-5 shadow-xs ${className}`}
    >
      {children}
    </section>
  );
}
