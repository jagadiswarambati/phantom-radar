import Link from "next/link";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { Card, Stamp } from "@/components/ui";
import { getDataMode } from "@/lib/data";

export default function PendingAccessPage() {
  const isSnapshot = getDataMode() === "snapshot";

  return (
    <AuthSplitLayout isSnapshot={isSnapshot}>
      <Card className="space-y-4">
        <Stamp tone="sunflower">Pending admin review</Stamp>
        <h1 className="font-display text-2xl font-extrabold">
          Your request is in the queue
        </h1>
        <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
          No account permissions are active yet. An administrator will review
          your request, assign your store scope, and issue a one-time link to
          set your password.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
          >
            Back to log in
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
          >
            Return home
          </Link>
        </div>
      </Card>
    </AuthSplitLayout>
  );
}
