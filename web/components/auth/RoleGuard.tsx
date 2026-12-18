"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Card, Stamp, Spinner } from "@/components/ui";
import { fetchCurrentUser, getDataMode, type UserProfile } from "@/lib/data";
import { canAccessRoles, type AppRole } from "@/lib/roles";

/**
 * Client-side RBAC view guard reading `/v1/auth/me` in `api` mode.
 * UI hiding is for UX only; the backend server enforces real authorization.
 */
export function RoleGuard({
  allowedRoles,
  children,
  title = "Access restricted",
}: {
  allowedRoles: ReadonlyArray<AppRole>;
  children: ReactNode;
  title?: string;
}) {
  const isSnapshot = getDataMode() === "snapshot";
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checked, setChecked] = useState(isSnapshot);

  useEffect(() => {
    if (isSnapshot) {
      return;
    }
    let active = true;
    fetchCurrentUser()
      .then((profile) => {
        if (active) {
          setUser(profile);
          setChecked(true);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setChecked(true);
        }
      });
    return () => {
      active = false;
    };
  }, [isSnapshot]);

  if (!checked) {
    return <Spinner label="Checking role permissions…" />;
  }

  if (!canAccessRoles(user?.role, allowedRoles, isSnapshot)) {
    return (
      <Card className="my-6 max-w-xl space-y-3 border-2 border-[var(--tomato)] bg-[var(--tomato-soft)]">
        <Stamp tone="tomato">No access</Stamp>
        <h1 className="font-display text-2xl font-extrabold text-[var(--ink)]">
          {title}
        </h1>
        <p className="text-sm text-[var(--ink)]">
          Your current role ({user?.role ?? "signed out"}) cannot open this
          screen. Required role: {allowedRoles.join(" or ")}. The server
          enforces this boundary on every API call.
        </p>
        <Link
          href="/app"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
        >
          Back to Today&apos;s 20
        </Link>
      </Card>
    );
  }

  return <>{children}</>;
}
