"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import { AuthSplitLayout } from "@/components/auth/AuthSplitLayout";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Banner, Button, Card, ErrorState, Tabs } from "@/components/ui";
import { getDataMode, signupWithInvite, submitAccessRequest } from "@/lib/data";

export default function SignupPage() {
  const router = useRouter();
  const isSnapshot = getDataMode() === "snapshot";
  const [tab, setTab] = useState<"invite" | "request">("invite");

  // Invite sign-up state
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [createdRole, setCreatedRole] = useState<string | null>(null);

  // Access request state
  const [reqUsername, setReqUsername] = useState("");
  const [reqNote, setReqNote] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  async function handleInviteSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSnapshot || inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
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
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleRequestSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSnapshot || inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await submitAccessRequest(reqUsername.trim(), reqNote.trim());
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
    <AuthSplitLayout
      isSnapshot={isSnapshot}
      sideHeading="Invite-only access with server-bound scope"
      sideCaption="Use a single-use invite code from an admin, or submit a request for approval. The client never sends a role or store ID."
    >
      <Card>
        <h1 className="font-display text-2xl font-extrabold">Get access</h1>
        <Tabs
          ariaLabel="Sign up method"
          idPrefix="signup-method"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError(null);
          }}
          className="mt-3"
          tabs={[
            { id: "invite", label: "Invite code" },
            { id: "request", label: "Request access" },
          ]}
        />

        {tab === "invite" ? (
          <div
            role="tabpanel"
            id="signup-method-panel-invite"
            aria-labelledby="signup-method-tab-invite"
            className="mt-5"
          >
            <p className="text-sm text-[var(--ink-muted)]">
              Access requires a single-use invite code issued by an
              administrator. Your role and store scope are bound to that invite.
            </p>

            {createdRole ? (
              <div className="mt-4">
                <Banner tone="info">
                  Account created ({createdRole}). Redirecting to log in…
                </Banner>
              </div>
            ) : null}

            <form
              onSubmit={(e) => void handleInviteSubmit(e)}
              className="mt-4 space-y-4"
              noValidate={isSnapshot}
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
                  name="invite_code"
                  type="text"
                  autoComplete="one-time-code"
                  minLength={8}
                  required
                  disabled={isSnapshot}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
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

              <PasswordInput
                id="signup-password"
                name="password"
                autoComplete="new-password"
                disabled={isSnapshot}
                value={password}
                onChange={setPassword}
              />

              {error ? (
                <ErrorState title="Registration failed" message={error} />
              ) : null}

              <Button
                type="submit"
                disabled={isSnapshot || submitting}
                className="w-full"
              >
                {submitting ? "Creating account…" : "Create account"}
              </Button>
            </form>
          </div>
        ) : (
          <div
            role="tabpanel"
            id="signup-method-panel-request"
            aria-labelledby="signup-method-tab-request"
            className="mt-5"
          >
            <p className="text-sm text-[var(--ink-muted)]">
              No invite code yet? Request access below. An administrator will
              review and assign your store scope.
            </p>

            <form
              onSubmit={(e) => void handleRequestSubmit(e)}
              className="mt-4 space-y-4"
              noValidate={isSnapshot}
            >
              <div>
                <label
                  htmlFor="request-username"
                  className="block text-sm font-semibold text-[var(--ink)]"
                >
                  Requested username
                </label>
                <input
                  id="request-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  minLength={2}
                  required
                  disabled={isSnapshot}
                  value={reqUsername}
                  onChange={(e) => setReqUsername(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="request-note"
                  className="block text-sm font-semibold text-[var(--ink)]"
                >
                  Note for admin (optional)
                </label>
                <textarea
                  id="request-note"
                  name="note"
                  rows={3}
                  maxLength={500}
                  disabled={isSnapshot}
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="Team or store shift context (no passwords or secrets)."
                  className="mt-1 w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>

              {error ? (
                <ErrorState title="Request failed" message={error} />
              ) : null}

              <Button
                type="submit"
                disabled={isSnapshot || submitting}
                className="w-full"
              >
                {submitting ? "Submitting request…" : "Submit access request"}
              </Button>
            </form>
          </div>
        )}
      </Card>
    </AuthSplitLayout>
  );
}
