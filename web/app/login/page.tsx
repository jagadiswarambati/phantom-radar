"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button, Card, ErrorState } from "@/components/ui";
import { DataSourceError, getDataMode, loginWithPassword } from "@/lib/data";

function formatAuthError(err: unknown): string {
  if (err instanceof DataSourceError) {
    if (err.status === 429) {
      return "Too many sign-in attempts. Please wait a moment before trying again.";
    }
    if (err.status === 423) {
      return "Sign-in is temporarily locked for safety. Try again shortly.";
    }
    if (err.status === 401 || err.status === 403) {
      return "Invalid username or password.";
    }
    return err.message;
  }
  return "Unable to sign in right now. Please try again.";
}

export default function LoginPage() {
  const router = useRouter();
  const isSnapshot = getDataMode() === "snapshot";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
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
      await loginWithPassword(username.trim(), password);
      router.push("/app");
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout isSnapshot={isSnapshot}>
      <Card>
        <h1 className="font-display text-2xl font-extrabold">Log in</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Sign in with your Phantom Radar username and password.
        </p>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-5 space-y-4"
          noValidate={isSnapshot}
        >
          <div>
            <label
              htmlFor="login-username"
              className="block text-sm font-semibold text-[var(--ink)]"
            >
              Username
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              disabled={isSnapshot}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            disabled={isSnapshot}
            value={password}
            onChange={setPassword}
          />

          {error ? <ErrorState title="Sign in failed" message={error} /> : null}

          <Button
            type="submit"
            disabled={isSnapshot || submitting}
            className="w-full"
          >
            {submitting ? "Signing in…" : "Log in"}
          </Button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4 text-xs font-semibold">
          <Link
            href="/signup"
            className="text-[var(--ink)] underline underline-offset-4"
          >
            Have an invite code?
          </Link>
          <Link
            href="/access-request"
            className="text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
          >
            Request access
          </Link>
        </div>
      </Card>
    </AuthSplitLayout>
  );
}
