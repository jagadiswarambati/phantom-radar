import type { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = "" }: CardProps) {
  return (
    <section
      className={`rounded-xl border border-[#E2D2B5] bg-white p-5 shadow-xs ${className}`}
    >
      {children}
    </section>
  );
}
