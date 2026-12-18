import type { ReactNode } from "react";
import { Card } from "./Card";

export function Spinner({ label = "Loading data..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--ink)]"
    >
      <span
        aria-hidden="true"
        className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--tomato)] border-t-transparent"
      />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <Card className="border-dashed bg-[var(--bg-surface-hover)] text-center">
      <h3 className="font-display text-base font-bold text-[var(--ink)]">
        {title}
      </h3>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">{description}</p>
    </Card>
  );
}

export function ErrorState({
  title = "Something went wrong",
  message,
  action,
}: {
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-[var(--tomato)] bg-[var(--tomato-soft)] p-5 text-[var(--ink)]"
    >
      <h3 className="font-display text-base font-bold text-[var(--ink)]">
        {title}
      </h3>
      <p className="mt-1 text-sm text-[var(--ink)]">{message}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
