"use client";

import Link from "next/link";
import { Button, ErrorState } from "@/components/ui";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="space-y-4 py-6">
      <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">
        Workspace error
      </h1>
      <ErrorState
        title="Unable to render this view"
        message={
          error.digest
            ? `Something went wrong while loading this screen. Support reference: ${error.digest}`
            : "Something went wrong while loading this screen. Please try again."
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={reset}>
              Try again
            </Button>
            <Link
              href="/app"
              className="inline-flex min-h-[52px] items-center rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              Back to Today&apos;s 20
            </Link>
          </div>
        }
      />
    </div>
  );
}
