"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Banner, Button, Spinner } from "@/components/ui";
import {
  createDataSource,
  fetchCurrentUser,
  getDataMode,
  logoutSession,
  type UserProfile,
} from "@/lib/data";

export type AppNavPath = "/app" | "/app/analytics" | "/app/about" | "/app/sku";

interface AppShellProps {
  children: ReactNode;
  activePath?: AppNavPath;
}

const NAV_LINKS: ReadonlyArray<{ href: AppNavPath; label: string }> = [
  { href: "/app", label: "Today's 20" },
  { href: "/app/analytics", label: "Analytics" },
  { href: "/app/about", label: "How it works & Evidence" },
];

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
          // Keep default demo banner; page body renders any load errors.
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
    <div className="min-h-svh flex flex-col bg-[var(--bg-paper)] text-[var(--ink)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-sand)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href="/"
              aria-label="Phantom Radar home"
              className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
            >
              <span className="sm:hidden">
                <Logo variant="compact" />
              </span>
              <span className="hidden sm:inline-flex">
                <Logo variant="full" />
              </span>
            </Link>

            <nav
              aria-label="Workspace navigation"
              className="hidden items-center gap-1.5 md:flex"
            >
              {NAV_LINKS.map((item) => {
                const isActive = activePath === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                      isActive
                        ? "bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                        : "text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-sm">
            <ThemeToggle />
            {mode === "snapshot" ? (
              <span className="hidden rounded-md border border-[var(--teal)] bg-[var(--teal-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink)] sm:inline-flex">
                mode: snapshot
              </span>
            ) : user ? (
              <>
                <span className="hidden font-mono text-xs text-[var(--ink-muted)] lg:inline">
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

        {/* Scrollable single-row mobile nav for viewports < 768px */}
        <nav
          aria-label="Mobile workspace navigation"
          className="flex gap-1.5 overflow-x-auto border-t border-[var(--border-subtle)] px-4 py-1.5 md:hidden"
        >
          {NAV_LINKS.map((item) => {
            const isActive = activePath === item.href;
            return (
              <Link
                key={`mob-${item.href}`}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-3 text-xs font-semibold whitespace-nowrap ${
                  isActive
                    ? "bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                    : "text-[var(--ink-muted)] hover:bg-[var(--bg-paper)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-6">
        {bannerText ? <Banner tone="warning">{bannerText}</Banner> : null}
        {authFailure ? (
          <Banner tone="error">
            {authFailure} — Try <Link href="/login">logging in again</Link>.
          </Banner>
        ) : null}
        {!ready ? <Spinner label="Checking your session..." /> : children}
      </main>

      <footer className="border-t border-[var(--border-sand)] bg-[var(--bg-surface)] py-4 text-xs text-[var(--ink-muted)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4">
          <span>Phantom Radar · Daily Store Verification</span>
          <span className="font-mono">Data cutoff: strictly D&minus;1</span>
        </div>
      </footer>
    </div>
  );
}
