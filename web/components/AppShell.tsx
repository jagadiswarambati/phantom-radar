"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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

export type AppNavPath =
  | "/app"
  | "/app/analytics"
  | "/app/impact"
  | "/app/about"
  | "/app/sku"
  | "/app/architecture";

interface AppShellProps {
  children: ReactNode;
  activePath?: AppNavPath;
}

function NavIcon({
  kind,
}: {
  kind: "today" | "analytics" | "impact" | "about" | "arch";
}) {
  if (kind === "today") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[18px] w-[18px] shrink-0"
      >
        <rect x="4" y="3" width="12" height="14" rx="2" />
        <path d="M7.5 7.5h5M7.5 10.5h5M7.5 13.5h3.5" />
      </svg>
    );
  }
  if (kind === "analytics") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[18px] w-[18px] shrink-0"
      >
        <path d="M3.5 16.5h13" />
        <rect x="4.5" y="10" width="2.5" height="6.5" rx="0.5" />
        <rect x="8.75" y="6.5" width="2.5" height="10" rx="0.5" />
        <rect x="13" y="4" width="2.5" height="12.5" rx="0.5" />
      </svg>
    );
  }
  if (kind === "impact") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[18px] w-[18px] shrink-0"
      >
        <path d="M5.5 4.5h9M5.5 8h9M10 4.5a3.2 3.2 0 0 1 0 6.4H6.5L13.5 16" />
      </svg>
    );
  }
  if (kind === "about") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[18px] w-[18px] shrink-0"
      >
        <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H16v14H6.5A2.5 2.5 0 0 0 4 18V4.5Z" />
        <path d="M4 15.5A2 2 0 0 1 6 13.5h10" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-[18px] w-[18px] shrink-0"
    >
      <rect x="2.5" y="3" width="5" height="5" rx="1" />
      <rect x="12.5" y="3" width="5" height="5" rx="1" />
      <rect x="7.5" y="12" width="5" height="5" rx="1" />
      <path d="M7.5 5.5h5M5 8v2.5h5V12M15 8v2.5h-5" />
    </svg>
  );
}

const PRIMARY_NAV: ReadonlyArray<{
  href: "/app" | "/app/analytics" | "/app/impact" | "/app/about";
  label: string;
  icon: "today" | "analytics" | "impact" | "about";
}> = [
  { href: "/app", label: "Today's 20", icon: "today" },
  { href: "/app/analytics", label: "Analytics", icon: "analytics" },
  { href: "/app/impact", label: "Impact (₹)", icon: "impact" },
  { href: "/app/about", label: "How it works & Evidence", icon: "about" },
];

const ROUTE_TITLES: Record<AppNavPath, string> = {
  "/app": "Today's 20",
  "/app/analytics": "Analytics",
  "/app/impact": "Impact (₹)",
  "/app/about": "How it works & Evidence",
  "/app/sku": "SKU Detail",
  "/app/architecture": "Architecture",
};

function notifyChartsResize() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("resize"));
  }
}

export function AppShell({ children, activePath = "/app" }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const mode = getDataMode();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(
    mode === "snapshot"
      ? "Demo data: organisers synthetic pack, dev stores"
      : null,
  );
  const [ready, setReady] = useState<boolean>(mode === "snapshot");
  const [authFailure, setAuthFailure] = useState<string | null>(null);

  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [trackedPath, setTrackedPath] = useState<string>(pathname);

  if (pathname !== trackedPath) {
    setTrackedPath(pathname);
    if (mobileOpen) {
      setMobileOpen(false);
    }
  }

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

  useEffect(() => {
    const t = window.setTimeout(notifyChartsResize, 230);
    return () => window.clearTimeout(t);
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  async function handleLogout() {
    await logoutSession();
    router.push("/login");
  }

  const userSummaryText = user
    ? `${user.username} (${user.role}${
        user.store_ids.length > 0
          ? ` · ${user.store_ids.length === 1 ? user.store_ids[0] : `${user.store_ids.length} stores`}`
          : ""
      })`
    : "";

  function renderSidebarContents(
    isCompactRail: boolean,
    isMobileDrawer: boolean,
  ) {
    return (
      <>
        {/* Top Brand + Collapse / Close control */}
        <div
          className={`flex shrink-0 border-b border-[var(--border-subtle)] ${
            isCompactRail
              ? "flex-col items-center gap-2 px-2 py-3"
              : "items-center justify-between gap-2 px-3 py-3"
          }`}
        >
          <Link
            href="/"
            aria-label="Phantom Radar home"
            title="Phantom Radar home"
            onClick={() => setMobileOpen(false)}
            className="min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
          >
            <Logo
              variant={isCompactRail ? "compact" : "full"}
              className={
                isCompactRail
                  ? ""
                  : "[&>span:last-child]:text-[15px] [&>span:last-child]:whitespace-nowrap"
              }
            />
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                className="h-4 w-4"
              >
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-collapse-toggle"
              aria-expanded={!collapsed}
              aria-label={
                collapsed
                  ? "Expand sidebar navigation"
                  : "Collapse sidebar navigation"
              }
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed((prev) => !prev)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] transition-colors hover:bg-[var(--bg-paper-warm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                {collapsed ? (
                  <path d="M7.5 4.5L13 10l-5.5 5.5" />
                ) : (
                  <path d="M12.5 4.5L7 10l5.5 5.5" />
                )}
              </svg>
            </button>
          )}
        </div>

        {/* Scrollable navigation region */}
        <div className="flex-1 overflow-y-auto px-2 py-3">
          <nav aria-label="Primary navigation" className="space-y-1">
            {PRIMARY_NAV.map((item) => {
              const isActive = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={item.label}
                  title={isCompactRail ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center rounded-lg border-l-2 px-2.5 py-2 text-[13px] font-semibold leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                    isCompactRail ? "justify-center" : "gap-2.5"
                  } ${
                    isActive
                      ? "border-[var(--tomato)] bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                      : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
                  }`}
                >
                  <NavIcon kind={item.icon} />
                  {!isCompactRail ? (
                    <span className="min-w-0 truncate">{item.label}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="my-2.5 border-t border-[var(--border-subtle)]" />

          <nav aria-label="Architecture navigation">
            {(() => {
              const isArchActive = activePath === "/app/architecture";
              return (
                <Link
                  href="/app/architecture"
                  aria-current={isArchActive ? "page" : undefined}
                  aria-label="Architecture"
                  title={isCompactRail ? "Architecture" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[38px] items-center rounded-lg border-l-2 px-2.5 py-1.5 text-xs font-semibold leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                    isCompactRail ? "justify-center" : "gap-2.5"
                  } ${
                    isArchActive
                      ? "border-[var(--tomato)] bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                      : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
                  }`}
                >
                  <NavIcon kind="arch" />
                  {!isCompactRail ? (
                    <span className="min-w-0 truncate">Architecture</span>
                  ) : null}
                </Link>
              );
            })()}
          </nav>
        </div>

        {/* Bottom-pinned utility dock */}
        <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] p-2.5">
          <ThemeToggle
            compact={isCompactRail}
            testId={
              isMobileDrawer ? "mobile-drawer-theme-toggle" : "theme-toggle"
            }
            className="w-full"
          />

          {mode === "snapshot" ? (
            <div
              title="Snapshot demo mode"
              className={`flex items-center justify-center rounded-md border border-[var(--teal)] bg-[var(--teal-soft)] px-2 py-1.5 font-mono text-[11px] font-semibold text-[var(--ink)] ${
                isCompactRail ? "text-center" : ""
              }`}
            >
              {isCompactRail ? "SNAP" : "mode: snapshot"}
            </div>
          ) : user ? (
            <div className="space-y-1.5">
              <div
                title={userSummaryText}
                className={`rounded-md border border-[var(--border-subtle)] bg-[var(--bg-paper)] px-2 py-1.5 font-mono text-[11px] text-[var(--ink-muted)] ${
                  isCompactRail
                    ? "text-center font-bold text-[var(--ink)]"
                    : "truncate"
                }`}
              >
                {isCompactRail
                  ? user.username.slice(0, 2).toUpperCase()
                  : userSummaryText}
              </div>
              {isCompactRail ? (
                <button
                  type="button"
                  aria-label="Log out"
                  title="Log out"
                  onClick={() => void handleLogout()}
                  className="inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                  >
                    <path d="M8 4H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 16h3" />
                    <path d="M12.5 6.5L16 10l-3.5 3.5M16 10H8" />
                  </svg>
                </button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => void handleLogout()}
                >
                  Log out
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <div className="min-h-svh flex flex-col bg-[var(--bg-paper)] text-[var(--ink)]">
      {/* Mobile / Tablet slim sticky top bar (< 1024px) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[var(--border-sand)] bg-[var(--bg-surface)] px-4 py-2 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            data-testid="mobile-menu-button"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              className="h-5 w-5"
            >
              <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
            </svg>
          </button>
          <Link href="/" className="shrink-0" aria-label="Phantom Radar home">
            <Logo variant="compact" />
          </Link>
          <span className="truncate font-display text-sm font-bold text-[var(--ink)]">
            {ROUTE_TITLES[activePath]}
          </span>
        </div>

        <ThemeToggle compact testId="mobile-theme-toggle" />
      </header>

      {/* Mobile drawer overlay */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
        >
          <button
            type="button"
            data-testid="mobile-drawer-backdrop"
            aria-label="Close navigation backdrop"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/45"
          />
          <aside className="fixed top-3 bottom-3 left-3 z-10 flex w-[260px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-[var(--border-sand)] bg-[var(--bg-surface)] shadow-md">
            {renderSidebarContents(false, true)}
          </aside>
        </div>
      ) : null}

      {/* Desktop Floating Left Sidebar (>= 1024px) */}
      <aside
        data-testid="desktop-sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        className={`hidden lg:fixed lg:top-4 lg:bottom-4 lg:left-4 lg:z-30 lg:flex lg:flex-col lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[var(--border-sand)] lg:bg-[var(--bg-surface)] lg:shadow-sm lg:transition-[width] lg:duration-200 motion-reduce:transition-none ${
          collapsed ? "lg:w-[68px]" : "lg:w-[232px]"
        }`}
      >
        {renderSidebarContents(collapsed, false)}
      </aside>

      {/* Fit-to-window right-hand workspace */}
      <div
        className={`min-w-0 flex flex-1 flex-col lg:transition-[padding-left] lg:duration-200 motion-reduce:transition-none ${
          collapsed ? "lg:pl-[96px]" : "lg:pl-[260px]"
        }`}
      >
        <main
          data-testid="app-main-workspace"
          className="mx-auto min-w-0 w-full max-w-[1440px] flex-1 space-y-4 px-4 py-4 sm:px-6 lg:px-7 lg:pt-4 lg:pb-6 2xl:max-w-[1600px]"
        >
          {bannerText ? <Banner tone="warning">{bannerText}</Banner> : null}
          {authFailure ? (
            <Banner tone="error">
              {authFailure} — Try <Link href="/login">logging in again</Link>.
            </Banner>
          ) : null}
          {!ready ? <Spinner label="Checking your session..." /> : children}
        </main>

        <footer className="border-t border-[var(--border-sand)] bg-[var(--bg-surface)] py-4 text-xs text-[var(--ink-muted)]">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-7 2xl:max-w-[1600px]">
            <span>Phantom Radar · Daily Store Verification</span>
            <span className="font-mono">Data cutoff: strictly D&minus;1</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
