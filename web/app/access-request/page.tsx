"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { Button, Card, ErrorState } from "@/components/ui";
import { getDataMode, submitAccessRequest } from "@/lib/data";

export default function AccessRequestPage() {
  const router = useRouter();
  const isSnapshot = getDataMode() === "snapshot";
  const [username, setUsername] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSnapshot || inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await submitAccessRequest(username.trim(), note.trim());
      router.push("/pending");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to submit request.",
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout isSnapshot={isSnapshot}>
      <Card>
        <h1 className="font-display text-2xl font-extrabold">Request access</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Requests grant zero permissions until an administrator approves them
          and assigns your role and store scope.
        </p>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-5 space-y-4"
          noValidate={isSnapshot}
        >
          <div>
            <label
              htmlFor="ar-username"
              className="block text-sm font-semibold text-[var(--ink)]"
            >
              Username
            </label>
            <input
              id="ar-username"
              name="username"
              type="text"
              autoComplete="username"
              minLength={2}
              required
              disabled={isSnapshot}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="ar-note"
              className="block text-sm font-semibold text-[var(--ink)]"
            >
              Note (optional)
            </label>
            <textarea
              id="ar-note"
              name="note"
              rows={3}
              maxLength={500}
              disabled={isSnapshot}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          {error ? <ErrorState title="Request failed" message={error} /> : null}

          <Button
            type="submit"
            disabled={isSnapshot || submitting}
            className="w-full"
          >
            {submitting ? "Submitting…" : "Submit access request"}
          </Button>
        </form>
      </Card>
    </AuthSplitLayout>
  );
}
