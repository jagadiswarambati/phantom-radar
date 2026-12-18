import type { ReactNode } from "react";
import { Card } from "./Card";

export function Spinner({ label = "Loading data..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 rounded-lg border border-[#E2D2B5] bg-white px-4 py-3 text-sm text-[#1B2335]"
    >
      <span
        aria-hidden="true"
        className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#C93320] border-t-transparent"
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
    <Card className="border-dashed bg-[#FFFDF8] text-center">
      <h3 className="font-display text-base font-bold text-[#1B2335]">
        {title}
      </h3>
      <p className="mt-1 text-sm text-[#4A5568]">{description}</p>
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
      className="rounded-xl border border-[#C93320] bg-[#FFE7E2] p-5 text-[#1B2335]"
    >
      <h3 className="font-display text-base font-bold text-[#1B2335]">
        {title}
      </h3>
      <p className="mt-1 text-sm text-[#1B2335]">{message}</p>
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
