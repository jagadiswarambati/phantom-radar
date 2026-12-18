"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Banner, Button, Card, ErrorState } from "@/components/ui";
import { confirmPasswordReset, getDataMode } from "@/lib/data";

/**
 * Password reset confirmation.
 * Reads the one-time token strictly from the URL fragment (`#token=...` or `#...`),
 * stores it in React memory only, and immediately strips the fragment using
 * `history.replaceState` so it never sits in URLs, query strings, logs, or storage.
 */
export default function ResetPasswordPage() {
  const isSnapshot = getDataMode() === "snapshot";
  const [token, setToken] = useState<string>("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const rawHash = window.location.hash.replace(/^#/, "").trim();
    if (!rawHash) {
      return;
    }
    const params = new URLSearchParams(rawHash);
    const extracted = params.get("token") ?? rawHash;
    if (extracted) {
      const raf = window.requestAnimationFrame(() => setToken(extracted));
      window.history.replaceState(null, "", window.location.pathname);
      return () => window.cancelAnimationFrame(raf);
    }
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSnapshot || inFlightRef.current) {
      return;
    }
    if (!token || token.length < 8) {
      setError(
        "Missing or invalid reset token. Open the link issued by your admin.",
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await confirmPasswordReset(token, newPassword);
      setToken("");
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to reset password.",
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <AuthSplitLayout isSnapshot={isSnapshot}>
      <Card>
        <h1 className="font-display text-2xl font-extrabold">Reset password</h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          One-time reset tokens arrive in the URL fragment, are read once into
          memory, and are immediately cleared from your address bar.
        </p>

        {done ? (
          <div className="mt-5 space-y-4">
            <Banner tone="info">
              Password updated and previous sessions revoked.
            </Banner>
            <Link
              href="/login"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[var(--tomato)] px-4 text-sm font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
            >
              Log in with new password
            </Link>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="mt-5 space-y-4"
            noValidate={isSnapshot}
          >
            {!isSnapshot && !token ? (
              <Banner tone="warning">
                No reset token was detected in the link fragment. Paste a valid
                link issued by your administrator.
              </Banner>
            ) : null}

            <PasswordInput
              id="reset-new-password"
              name="new_password"
              label="New password"
              autoComplete="new-password"
              disabled={isSnapshot}
              value={newPassword}
              onChange={setNewPassword}
            />

            <PasswordInput
              id="reset-confirm-password"
              name="confirm_password"
              label="Confirm new password"
              autoComplete="new-password"
              disabled={isSnapshot}
              value={confirmPassword}
              onChange={setConfirmPassword}
            />

            {error ? <ErrorState title="Reset failed" message={error} /> : null}

            <Button
              type="submit"
              disabled={isSnapshot || submitting}
              className="w-full"
            >
              {submitting ? "Updating password…" : "Set new password"}
            </Button>
          </form>
        )}
      </Card>
    </AuthSplitLayout>
  );
}
