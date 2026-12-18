import Link from "next/link";
import { Card, Stamp } from "@/components/ui";

export default function AppNotFound() {
  return (
    <Card className="my-8 max-w-xl space-y-3">
      <Stamp tone="tomato">404 · Not found</Stamp>
      <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">
        That shelf bay does not exist
      </h1>
      <p className="text-sm text-[var(--ink-muted)]">
        The workspace route you asked for is missing or has moved. Jump back to
        Today&apos;s 20 or use the command palette (<kbd>Ctrl+K</kbd>).
      </p>
      <div className="pt-1">
        <Link
          href="/app"
          className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--tomato)] px-4 text-sm font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
        >
          Back to Today&apos;s 20
        </Link>
      </div>
    </Card>
  );
}
