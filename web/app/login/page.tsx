"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Banner, Button, Card, ErrorState } from "@/components/ui";
import { getDataMode, loginWithPassword } from "@/lib/data";

export default function LoginPage() {
  const router = useRouter();
  const isSnapshot = getDataMode() === "snapshot";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await loginWithPassword(username.trim(), password);
      router.push("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-svh bg-[var(--bg-paper)] px-4 py-12 text-[var(--ink)]">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/">
            <Logo variant="full" />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/signup" className="text-sm font-semibold underline">
              Sign up with invite
            </Link>
          </div>
        </div>

        {isSnapshot ? (
          <Banner tone="info">
            Snapshot demo mode is active.{" "}
            <Link href="/app" className="font-bold underline">
              Open Today&apos;s 20 directly &rarr;
            </Link>
          </Banner>
        ) : null}

        <Card>
          <h1 className="font-display text-2xl font-extrabold">Log in</h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Sign in with your Phantom Radar username and password. Sessions use
            HttpOnly cookies scoped to your assigned stores.
          </p>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-5 space-y-4"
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
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-[var(--ink)]"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            {error ? (
              <ErrorState title="Sign in failed" message={error} />
            ) : null}

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Signing in..." : "Log in"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
