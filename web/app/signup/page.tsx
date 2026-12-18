"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Banner, Button, Card, ErrorState } from "@/components/ui";
import { signupWithInvite } from "@/lib/data";

export default function SignupPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdRole, setCreatedRole] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const profile = await signupWithInvite(
        username.trim(),
        password,
        inviteCode.trim(),
      );
      setCreatedRole(profile.role);
      setTimeout(() => {
        router.push("/login");
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to register.");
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
            <Link href="/login" className="text-sm font-semibold underline">
              Back to log in
            </Link>
          </div>
        </div>

        <Card>
          <h1 className="font-display text-2xl font-extrabold">
            Sign up with invite
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Access requires a single-use invite code issued by an administrator.
            Your role and store scope are bound to that invite.
          </p>

          {createdRole ? (
            <div className="mt-4">
              <Banner tone="info">
                Account created ({createdRole}). Redirecting to log in...
              </Banner>
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-5 space-y-4"
          >
            <div>
              <label
                htmlFor="signup-invite"
                className="block text-sm font-semibold text-[var(--ink)]"
              >
                Invite code
              </label>
              <input
                id="signup-invite"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="signup-username"
                className="block text-sm font-semibold text-[var(--ink)]"
              >
                Username
              </label>
              <input
                id="signup-username"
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
                htmlFor="signup-password"
                className="block text-sm font-semibold text-[var(--ink)]"
              >
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>

            {error ? (
              <ErrorState title="Registration failed" message={error} />
            ) : null}

            <Button type="submit" disabled={submitting} className="w-full">
              {submitting ? "Creating account..." : "Create account"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
