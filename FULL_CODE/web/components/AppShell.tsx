"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/ThemeProvider";
import {
  Banner,
  Button,
  Icon,
  Kbd,
  Popover,
  Sheet,
  Spinner,
  ToastProvider,
} from "@/components/ui";
import {
  createDataSource,
  fetchCurrentUser,
  getDataMode,
  logoutSession,
  type StoreSummary,
  type UserProfile,
} from "@/lib/data";
import {
  loadOnIntent,
  shouldIdlePreload,
  useIntent,
  useInteractionPolicy,
  useWake,
} from "@/lib/interact";
import {
  NAV_ITEMS,
  SIDEBAR_COLLAPSED_COOKIE,
  filterNavForRole,
  matchNavShortcut,
  resolveActiveNavItem,
} from "@/lib/nav";
import { ShortcutsDialog } from "./shell/ShortcutsDialog";
import { ShellProvider, useShellContext } from "./shell/ShellContext";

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
  initialCollapsed?: boolean;
}

const loadCommandPalette = loadOnIntent(() => import("./shell/CommandPalette"));
const CommandPaletteDynamic = dynamic(loadCommandPalette, { ssr: false });

function notifyChartsResize() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("resize"));
  }
}

function writeCollapsedCookie(collapsed: boolean) {
  if (typeof document !== "undefined") {
    document.cookie = `${SIDEBAR_COLLAPSED_COOKIE}=${collapsed ? "1" : "0"}; SameSite=Lax; path=/; max-age=31536000`;
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

function AppShellInner({
  children,
  activePath,
  initialCollapsed = false,
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const mode = getDataMode();
  const policy = useInteractionPolicy();
  const wakeState = useWake();
  const isAwake = wakeState === "awake";
  const shellCtx = useShellContext();

  const resolvedNav = activePath
    ? (NAV_ITEMS.find((i) => i.href === activePath) ??
      resolveActiveNavItem(pathname))
    : resolveActiveNavItem(pathname);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [bannerText, setBannerText] = useState<string | null>(
    mode === "snapshot"
      ? "Demo data: organisers synthetic pack, dev stores"
      : null,
  );
  const [ready, setReady] = useState<boolean>(mode === "snapshot");
  const [authFailure, setAuthFailure] = useState<string | null>(null);
  const [fallbackStores, setFallbackStores] = useState<StoreSummary[]>([]);

  const [collapsed, setCollapsed] = useState<boolean>(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState<boolean>(false);
  const [paletteRequested, setPaletteRequested] = useState<boolean>(false);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);
  const [storeSearch, setStoreSearch] = useState<string>("");

  const paletteTriggerRef = useRef<HTMLButtonElement>(null);
  const goPendingRef = useRef<number | null>(null);

  const [trackedPath, setTrackedPath] = useState<string>(pathname);
  if (pathname !== trackedPath) {
    setTrackedPath(pathname);
    if (mobileOpen) {
      setMobileOpen(false);
    }
    if (moreSheetOpen) {
      setMoreSheetOpen(false);
    }
  }

  const warmPalette = useCallback(() => {
    void loadCommandPalette();
  }, []);

  const openPalette = useCallback(() => {
    warmPalette();
    setPaletteRequested(true);
    setPaletteOpen(true);
  }, [warmPalette]);

  useEffect(() => {
    shellCtx.setPaletteOpener(openPalette);
  }, [openPalette, shellCtx]);

  // Intent: pointer within 160 px, focus, or touchstart on palette trigger (after wake).
  useIntent(paletteTriggerRef, {
    distance: 160,
    once: true,
    enabled: isAwake && !paletteRequested,
    onIntent: () => {
      warmPalette();
    },
  });

  // Idle preload after 4 s once awake (skipped when Save-Data or slow connection 2g/3g).
  useEffect(() => {
    if (!isAwake || !shouldIdlePreload(policy)) {
      return;
    }
    const timer = window.setTimeout(() => {
      warmPalette();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [isAwake, policy, warmPalette]);

  // Session & banner check (Activity-safe cleanup).
  useEffect(() => {
    let active = true;
    async function checkAccess() {
      if (mode === "snapshot") {
        try {
          const ds = createDataSource("snapshot");
          const [text, storesRes] = await Promise.all([
            ds.getBannerText(),
            ds.getStores().catch(() => null),
          ]);
          if (active && text) {
            setBannerText(text);
          }
          if (active && storesRes) {
            setFallbackStores(storesRes.stores);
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

  // Global keyboard shortcuts (Ctrl/Cmd+K, /, ?, g+t/a/i/e/r).
  useEffect(() => {
    function clearPending() {
      if (goPendingRef.current !== null) {
        window.clearTimeout(goPendingRef.current);
        goPendingRef.current = null;
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (mobileOpen) {
          setMobileOpen(false);
        }
        clearPending();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openPalette();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) {
        return;
      }

      if (goPendingRef.current !== null) {
        const match = matchNavShortcut(e.key);
        clearPending();
        if (match) {
          e.preventDefault();
          router.push(match.href, { transitionTypes: ["nav-forward"] });
          return;
        }
      }

      if (e.key === "/") {
        e.preventDefault();
        openPalette();
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key.toLowerCase() === "g") {
        clearPending();
        goPendingRef.current = window.setTimeout(() => {
          goPendingRef.current = null;
        }, 1200);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      clearPending();
    };
  }, [mobileOpen, openPalette, router]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsedCookie(next);
      return next;
    });
  }

  async function handleLogout() {
    await logoutSession();
    router.push("/login");
  }

  const visibleNav = useMemo(() => filterNavForRole(user?.role), [user?.role]);
  const primaryNav = useMemo(
    () => visibleNav.filter((i) => i.showInSidebar && i.section === "primary"),
    [visibleNav],
  );
  const hqNav = useMemo(
    () => visibleNav.filter((i) => i.showInSidebar && i.section === "hq"),
    [visibleNav],
  );
  const referenceNav = useMemo(
    () =>
      visibleNav.filter((i) => i.showInSidebar && i.section === "reference"),
    [visibleNav],
  );
  const bottomBarItems = useMemo(
    () => visibleNav.filter((i) => i.showInBottomBar).slice(0, 4),
    [visibleNav],
  );
  const moreSheetItems = useMemo(() => {
    const inBottom = new Set(bottomBarItems.map((i) => i.id));
    return visibleNav.filter((i) => i.showInSidebar && !inBottom.has(i.id));
  }, [bottomBarItems, visibleNav]);

  const storesList =
    shellCtx.stores.length > 0 ? shellCtx.stores : fallbackStores;
  const filteredStores = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) {
      return storesList;
    }
    return storesList.filter((s) =>
      `${s.store_id} ${s.name} ${s.store_format} ${s.city ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [storeSearch, storesList]);

  const userSummaryText = user
    ? `${user.username} (${user.role}${
        user.store_ids.length > 0
          ? ` · ${user.store_ids.length === 1 ? user.store_ids[0] : `${user.store_ids.length} stores`}`
          : ""
      })`
    : "";

  const dateIdx = shellCtx.dates.indexOf(shellCtx.selectedDate);
  const hasDateStepper = shellCtx.dates.length > 1 && shellCtx.onSelectDate;

  function stepDate(delta: number) {
    if (!shellCtx.onSelectDate || shellCtx.dates.length === 0) {
      return;
    }
    const nextIdx = dateIdx + delta;
    if (nextIdx >= 0 && nextIdx < shellCtx.dates.length) {
      shellCtx.onSelectDate(shellCtx.dates[nextIdx]!);
    }
  }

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
                  : "[&>span:last-child]:text-base [&>span:last-child]:whitespace-nowrap"
              }
            />
          </Link>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              <Icon name="close" size={20} />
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
              onClick={toggleCollapsed}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] transition-colors hover:bg-[var(--bg-paper-warm)]"
            >
              <Icon
                name={collapsed ? "chevronRight" : "chevronLeft"}
                size={20}
              />
            </button>
          )}
        </div>

        {/* Scrollable navigation region */}
        <div className="flex-1 overflow-y-auto px-2 py-3">
          <nav aria-label="Primary navigation" className="space-y-1">
            {primaryNav.map((item) => {
              const isActive = resolvedNav.id === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  transitionTypes={[isActive ? "nav-back" : "nav-forward"]}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={item.label}
                  title={isCompactRail ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`relative flex min-h-[52px] items-center rounded-lg px-3 py-2 text-sm font-semibold leading-snug transition-colors ${
                    isCompactRail ? "justify-center" : "gap-2.5"
                  } ${
                    isActive
                      ? "bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
                  }`}
                >
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      style={{ viewTransitionName: "nav-active-pill" }}
                      className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r bg-[var(--tomato)]"
                    />
                  ) : null}
                  <Icon name={item.icon} />
                  {!isCompactRail ? (
                    <span className="min-w-0 truncate">{item.label}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="my-2.5 border-t border-[var(--border-subtle)]" />

          {hqNav.length > 0 ? (
            <>
              <nav aria-label="HQ and admin navigation" className="space-y-1">
                {!isCompactRail ? (
                  <p className="px-2.5 pt-0.5 pb-1 font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    HQ &amp; Lab
                  </p>
                ) : null}
                {hqNav.map((item) => {
                  const isActive = resolvedNav.id === item.id;
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      transitionTypes={["nav-forward"]}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={item.label}
                      title={isCompactRail ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`relative flex min-h-[52px] items-center rounded-lg px-3 py-2 text-sm font-semibold leading-snug transition-colors ${
                        isCompactRail ? "justify-center" : "gap-2.5"
                      } ${
                        isActive
                          ? "bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                          : "text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
                      }`}
                    >
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          style={{ viewTransitionName: "nav-active-pill" }}
                          className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r bg-[var(--tomato)]"
                        />
                      ) : null}
                      <Icon name={item.icon} size={20} />
                      {!isCompactRail ? (
                        <span className="min-w-0 truncate">{item.label}</span>
                      ) : null}
                    </Link>
                  );
                })}
              </nav>
              <div className="my-2.5 border-t border-[var(--border-subtle)]" />
            </>
          ) : null}

          <nav aria-label="Architecture navigation" className="space-y-1">
            {referenceNav.map((item) => {
              const isActive = resolvedNav.id === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  transitionTypes={["nav-forward"]}
                  aria-current={isActive ? "page" : undefined}
                  aria-label={item.label}
                  title={isCompactRail ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`relative flex min-h-[52px] items-center rounded-lg px-3 py-2 text-xs font-semibold leading-snug transition-colors ${
                    isCompactRail ? "justify-center" : "gap-2.5"
                  } ${
                    isActive
                      ? "bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
                  }`}
                >
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      style={{ viewTransitionName: "nav-active-pill" }}
                      className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r bg-[var(--tomato)]"
                    />
                  ) : null}
                  <Icon name={item.icon} size={20} />
                  {!isCompactRail ? (
                    <span className="min-w-0 truncate">{item.label}</span>
                  ) : null}
                </Link>
              );
            })}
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
              className="flex items-center justify-center rounded-md border border-[var(--teal)] bg-[var(--teal-soft)] px-2 py-1.5 font-mono text-xs font-semibold text-[var(--ink)]"
            >
              {isCompactRail ? "SNAP" : "mode: snapshot"}
            </div>
          ) : user ? (
            <div className="space-y-1.5">
              <div
                title={userSummaryText}
                className={`rounded-md border border-[var(--border-subtle)] bg-[var(--bg-paper)] px-2 py-1.5 font-mono text-xs text-[var(--ink-muted)] ${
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
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                >
                  <Icon name="logout" size={20} />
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
      {/* Skip-to-content link */}
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:border-2 focus:border-[var(--ink)] focus:bg-[var(--sunflower)] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--accent-ink)]"
      >
        Skip to main content
      </a>

      {/* Mobile / Tablet slim sticky top bar (< 1024px) */}
      <header
        style={{ viewTransitionName: "site-header" }}
        className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 lg:hidden"
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            data-testid="mobile-menu-button"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
          >
            <Icon name="menu" size={20} />
          </button>
          <Link href="/" className="shrink-0" aria-label="Phantom Radar home">
            <Logo variant="compact" />
          </Link>
          <span className="truncate font-display text-sm font-bold text-[var(--ink)]">
            {resolvedNav.shortLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Open command palette"
            onClick={openPalette}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
          >
            <Icon name="search" size={18} />
          </button>
          <ThemeToggle compact testId="mobile-theme-toggle" />
        </div>
      </header>

      {/* Mobile drawer overlay (kept for drawer nav + Escape/backdrop close) */}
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
        style={{ viewTransitionName: "app-sidebar" }}
        className={`hidden lg:fixed lg:top-4 lg:bottom-4 lg:left-4 lg:z-30 lg:flex lg:flex-col lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[var(--border-sand)] lg:bg-[var(--bg-surface)] lg:shadow-sm lg:transition-[width] lg:duration-200 motion-reduce:transition-none ${
          collapsed
            ? "lg:w-[var(--sidebar-w-collapsed)]"
            : "lg:w-[var(--sidebar-w)]"
        }`}
      >
        {renderSidebarContents(collapsed, false)}
      </aside>

      {/* Fit-to-window right-hand workspace */}
      <div
        className={`min-w-0 flex flex-1 flex-col lg:transition-[padding-left] lg:duration-200 motion-reduce:transition-none ${
          collapsed
            ? "lg:pl-[calc(var(--sidebar-w-collapsed)+var(--sidebar-inset)+var(--sidebar-gap))]"
            : "lg:pl-[calc(var(--sidebar-w)+var(--sidebar-inset)+var(--sidebar-gap))]"
        }`}
      >
        {/* Desktop sticky top bar: breadcrumbs, store switcher, date stepper, palette trigger */}
        <header className="pr-sticky-shrink sticky top-0 z-20 hidden items-center justify-between gap-3 border-b border-[var(--border-sand)] bg-[var(--bg-paper)] px-6 py-2.5 lg:flex">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center gap-2 font-mono text-xs text-[var(--ink-muted)]"
          >
            <Link
              href="/app"
              className="hover:text-[var(--ink)] hover:underline"
            >
              Workspace
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate font-semibold text-[var(--ink)]">
              {resolvedNav.label}
            </span>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {/* Store switcher popover (only shown when active page registered onSelectStore — D20) */}
            {storesList.length > 0 && shellCtx.onSelectStore ? (
              <Popover
                triggerClassName="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                panelClassName="w-96 max-w-[calc(100vw-2rem)]"
                trigger={
                  <>
                    <Icon name="store" size={20} />
                    <span className="sr-only">Switch store </span>
                    <span className="font-mono">
                      {shellCtx.selectedStore || storesList[0]?.store_id}
                    </span>
                    <Icon name="chevronDown" size={20} />
                  </>
                }
              >
                <div className="space-y-2 p-1">
                  <input
                    type="search"
                    aria-label="Filter stores"
                    placeholder="Search store id or name…"
                    value={storeSearch}
                    onChange={(e) => setStoreSearch(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-sand)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
                  />
                  <ul className="max-h-56 overflow-y-auto">
                    {filteredStores.slice(0, 20).map((s) => (
                      <li key={s.store_id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (shellCtx.onSelectStore) {
                              shellCtx.onSelectStore(s.store_id);
                            } else {
                              router.push(
                                `/app/analytics/${encodeURIComponent(s.store_id)}`,
                              );
                            }
                            const pop = document.activeElement?.closest(
                              "[popover]",
                            ) as HTMLElement | null;
                            pop?.hidePopover?.();
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-paper-warm)]"
                        >
                          <span className="min-w-0 truncate font-semibold text-[var(--ink)]">
                            {s.store_id} — {s.name}
                          </span>
                          <span className="shrink-0 font-mono text-xs text-[var(--ink-muted)]">
                            {s.store_format}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </Popover>
            ) : null}

            {/* Date stepper (prev/next day, arrow keys) */}
            {hasDateStepper ? (
              <div
                role="group"
                aria-label="Date stepper"
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    stepDate(-1);
                  } else if (e.key === "ArrowRight") {
                    e.preventDefault();
                    stepDate(1);
                  }
                }}
                className="inline-flex items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)]"
              >
                <button
                  type="button"
                  aria-label="Previous day"
                  disabled={dateIdx <= 0}
                  onClick={() => stepDate(-1)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-l-lg text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] disabled:opacity-35"
                >
                  <Icon name="chevronLeft" size={20} />
                </button>
                <span className="px-2 font-mono text-xs font-semibold text-[var(--ink)]">
                  {shellCtx.selectedDate}
                </span>
                <button
                  type="button"
                  aria-label="Next day"
                  disabled={dateIdx < 0 || dateIdx >= shellCtx.dates.length - 1}
                  onClick={() => stepDate(1)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-r-lg text-[var(--ink)] hover:bg-[var(--bg-paper-warm)] disabled:opacity-35"
                >
                  <Icon name="chevronRight" size={20} />
                </button>
              </div>
            ) : null}

            <button
              ref={paletteTriggerRef}
              type="button"
              data-testid="command-palette-trigger"
              title="Open command palette (Ctrl+K)"
              onClick={openPalette}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <Icon name="search" size={20} />
              <span>Search…</span>
              <span className="sr-only"> command palette</span>
              <Kbd>Ctrl K</Kbd>
            </button>

            <button
              type="button"
              aria-label="Keyboard shortcuts help"
              onClick={() => setShortcutsOpen(true)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
            >
              <Kbd>?</Kbd>
            </button>
          </div>
        </header>

        <main
          id="workspace-main"
          data-testid="app-main-workspace"
          tabIndex={-1}
          className="min-w-0 w-full max-w-none flex-1 space-y-4 px-4 pt-4 pb-24 sm:px-5 lg:px-6 lg:pt-4 lg:pb-6"
        >
          {bannerText ? <Banner tone="warning">{bannerText}</Banner> : null}
          {authFailure ? (
            <Banner tone="error">
              {authFailure} — Try <Link href="/login">logging in again</Link>.
            </Banner>
          ) : null}
          {!ready ? <Spinner label="Checking your session..." /> : children}
        </main>

        <footer className="hidden border-t border-[var(--border-sand)] bg-[var(--bg-surface)] py-4 text-xs text-[var(--ink-muted)] lg:block">
          <div className="flex w-full max-w-none flex-wrap items-center justify-between gap-2 px-6">
            <span>Phantom Radar · Daily Store Verification</span>
            <span className="font-mono">Data cutoff: strictly D&minus;1</span>
          </div>
        </footer>
      </div>

      {/* Mobile bottom tab bar (< 1024px): 4 primary items + More sheet */}
      <nav
        aria-label="Mobile bottom navigation"
        data-testid="mobile-bottom-tabs"
        className="fixed right-0 bottom-0 left-0 z-30 flex items-stretch justify-around border-t border-[var(--border-sand)] bg-[var(--bg-surface)] px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {bottomBarItems.map((item) => {
          const isActive = resolvedNav.id === item.id;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-[68px] min-w-[44px] flex-1 flex-col items-center justify-center gap-1 border-t-2 px-1 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? "border-[var(--tomato)] text-[var(--ink)]"
                  : "border-transparent text-[var(--ink-muted)]"
              }`}
            >
              <Icon name={item.icon} size={20} />
              <span className="truncate">{item.shortLabel}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-label="More workspace options"
          onClick={() => setMoreSheetOpen(true)}
          className="flex min-h-[68px] min-w-[44px] flex-1 flex-col items-center justify-center gap-1 border-t-2 border-transparent px-1 py-2 text-xs font-semibold text-[var(--ink-muted)]"
        >
          <Icon name="more" size={20} />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" native Sheet */}
      <Sheet
        open={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="More"
        side="bottom"
        testId="mobile-more-sheet"
      >
        <div className="space-y-2.5">
          {moreSheetItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => setMoreSheetOpen(false)}
              className="flex min-h-[52px] items-center gap-3 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] px-4 text-sm font-semibold text-[var(--ink)]"
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              openPalette();
            }}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--ink)]"
          >
            <Icon name="search" size={18} />
            <span>Search &amp; jump…</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMoreSheetOpen(false);
              setShortcutsOpen(true);
            }}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--ink)]"
          >
            <Icon name="keyboard" size={18} />
            <span>Keyboard shortcuts</span>
          </button>
          {user ? (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => void handleLogout()}
            >
              Log out ({user.username})
            </Button>
          ) : null}
        </div>
      </Sheet>

      {paletteRequested ? (
        <CommandPaletteDynamic
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          role={user?.role}
          stores={storesList}
          onSelectStore={shellCtx.onSelectStore}
          onExportCsv={shellCtx.onExportCsv}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      ) : null}

      <ShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}

export function AppShell(props: AppShellProps) {
  return (
    <ToastProvider>
      <ShellProvider>
        <AppShellInner {...props} />
      </ShellProvider>
    </ToastProvider>
  );
}
