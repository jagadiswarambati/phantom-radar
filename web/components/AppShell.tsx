"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Banner, Button, Spinner } from "@/components/ui";
import {
  createDataSource,
  fetchCurrentUser,
  getDataMode,
  logoutSession,
  type UserProfile,
} from "@/lib/data";

interface AppShellProps {
  children: ReactNode;
  activePath?: "/app" | "/app/about" | "/app/sku";
}

export function AppShell({ children, activePath = "/app" }: AppShellProps) {
  const router = useRouter();
  const mode = getDataMode();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(
    mode === "snapshot"
      ? "Demo data: organisers synthetic pack, dev stores"
      : null,
  );
  const [ready, setReady] = useState<boolean>(mode === "snapshot");
  const [authFailure, setAuthFailure] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function checkAccess() {
      if (mode === "snapshot") {
        try {
          const ds = createDataSource("snapshot");
          const text = await ds.getBannerText();
          if (active && text) {
            setBannerText(text);
          }
        } catch {
          // Keep default demo banner if snapshot hasn't loaded yet; page component handles error.
        }
        return;
      }

      try {
        const profile = await fetchCurrentUser();
        if (!active) {
          return;
        }
        if (profile === null) {
          router.replace("/login");
          return;
        }
        setUser(profile);
        setReady(true);
      } catch (err) {
        if (!active) {
          return;
        }
        setAuthFailure(
          err instanceof Error ? err.message : "Authentication check failed.",
        );
        setReady(true);
      }
    }
    void checkAccess();
    return () => {
      active = false;
    };
  }, [mode, router]);

  async function handleLogout() {
    await logoutSession();
    router.push("/login");
  }

  return (
    <div className="min-h-screen bg-[#FFF7E8] text-[#1B2335]">
      <header className="border-b border-[#E2D2B5] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="font-display text-lg font-extrabold tracking-tight text-[#1B2335]"
            >
              Phantom Radar
            </Link>
            <nav aria-label="Workspace navigation" className="flex gap-2">
              <Link
                href="/app"
                className={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold ${
                  activePath === "/app"
                    ? "bg-[#FFF0D6] text-[#1B2335]"
                    : "text-[#4A5568] hover:bg-[#FFF7E8]"
                }`}
              >
                Today&apos;s 20
              </Link>
              <Link
                href="/app/about"
                className={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold ${
                  activePath === "/app/about"
                    ? "bg-[#FFF0D6] text-[#1B2335]"
                    : "text-[#4A5568] hover:bg-[#FFF7E8]"
                }`}
              >
                How it works &amp; Evidence
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3 text-sm">
            {mode === "snapshot" ? (
              <span className="rounded-md border border-[#12B5AB] bg-[#E0F7F5] px-2.5 py-1 font-mono text-xs font-semibold text-[#1B2335]">
                mode: snapshot
              </span>
            ) : user ? (
              <>
                <span className="font-mono text-xs text-[#4A5568]">
                  {user.username} ({user.role}
                  {user.store_ids.length > 0
                    ? ` · ${user.store_ids.length === 1 ? user.store_ids[0] : `${user.store_ids.length} stores`}`
                    : ""}
                  )
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleLogout()}
                >
                  Log out
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        {bannerText ? <Banner tone="warning">{bannerText}</Banner> : null}
        {authFailure ? (
          <Banner tone="error">
            {authFailure} — Try <Link href="/login">logging in again</Link>.
          </Banner>
        ) : null}
        {!ready ? <Spinner label="Checking your session..." /> : children}
      </main>
    </div>
  );
}
