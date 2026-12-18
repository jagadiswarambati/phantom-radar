import type { IconName } from "@/components/ui/Icons";
import { ADMIN_ROLES, ALL_APP_ROLES, HQ_ROLES, type AppRole } from "./roles";

export type NavRole = AppRole;
export type NavSection = "primary" | "hq" | "reference" | "detail";

export interface NavItem {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly href:
    | "/app"
    | "/app/floor"
    | "/app/verify"
    | "/app/hq"
    | "/app/blind-spots"
    | "/app/health"
    | "/app/analytics"
    | "/app/impact"
    | "/app/lab"
    | "/app/admin"
    | "/app/about"
    | "/app/architecture"
    | "/app/sku";
  readonly icon: IconName;
  readonly roles: ReadonlyArray<NavRole>;
  readonly section: NavSection;
  readonly keywords: ReadonlyArray<string>;
  /** Two-key go-to shortcut after pressing `g` (e.g. `t` -> `g t`). */
  readonly shortcut?: string;
  readonly showInSidebar: boolean;
  readonly showInBottomBar: boolean;
}

export const ALL_NAV_ROLES: ReadonlyArray<NavRole> = ALL_APP_ROLES;

/**
 * Single source of truth for workspace navigation routes.
 * Store managers never see HQ or admin; analysts see HQ views; admins see all.
 */
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  {
    id: "today",
    label: "Today's 20",
    shortLabel: "Today",
    href: "/app",
    icon: "today",
    roles: ALL_APP_ROLES,
    section: "primary",
    keywords: [
      "checklist",
      "list",
      "morning",
      "daily",
      "ranked",
      "top 20",
      "phantom",
    ],
    shortcut: "t",
    showInSidebar: true,
    showInBottomBar: true,
  },
  {
    id: "floor",
    label: "Store Floor",
    shortLabel: "Floor",
    href: "/app/floor",
    icon: "floor",
    roles: ALL_APP_ROLES,
    section: "primary",
    keywords: ["aisle", "shelf", "wall", "grid", "map", "category", "tiles"],
    shortcut: "f",
    showInSidebar: true,
    showInBottomBar: true,
  },
  {
    id: "verify",
    label: "Verify Mode",
    shortLabel: "Verify",
    href: "/app/verify",
    icon: "verify",
    roles: ALL_APP_ROLES,
    section: "primary",
    keywords: ["swipe", "audit", "check", "verdict", "offline", "mobile"],
    shortcut: "v",
    showInSidebar: true,
    showInBottomBar: true,
  },
  {
    id: "analytics",
    label: "Analytics",
    shortLabel: "Analytics",
    href: "/app/analytics",
    icon: "analytics",
    roles: ALL_APP_ROLES,
    section: "primary",
    keywords: ["stores", "comparison", "chain", "trends", "drilldown", "chart"],
    shortcut: "a",
    showInSidebar: true,
    showInBottomBar: true,
  },
  {
    id: "health",
    label: "Store Health",
    shortLabel: "Health",
    href: "/app/health",
    icon: "health",
    roles: ALL_APP_ROLES,
    section: "primary",
    keywords: ["weekly", "digest", "rate", "trend", "cause", "uncertainty"],
    shortcut: "s",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "impact",
    label: "Impact (₹)",
    shortLabel: "Impact",
    href: "/app/impact",
    icon: "impact",
    roles: ALL_APP_ROLES,
    section: "primary",
    keywords: [
      "rupee",
      "inr",
      "roi",
      "margin",
      "money",
      "sensitivity",
      "monte carlo",
    ],
    shortcut: "i",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "hq",
    label: "HQ Queue",
    shortLabel: "HQ",
    href: "/app/hq",
    icon: "hq",
    roles: HQ_ROLES,
    section: "hq",
    keywords: ["systemic", "chain", "outage", "supply", "escalation"],
    shortcut: "h",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "blind-spots",
    label: "Blind Spots",
    shortLabel: "Blind Spots",
    href: "/app/blind-spots",
    icon: "blindSpots",
    roles: HQ_ROLES,
    section: "hq",
    keywords: ["coverage", "heatmap", "cycle count", "cadence", "slow"],
    shortcut: "b",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "lab",
    label: "Model Lab",
    shortLabel: "Lab",
    href: "/app/lab",
    icon: "lab",
    roles: HQ_ROLES,
    section: "hq",
    keywords: ["backtest", "baseline", "ablation", "ci", "calibration"],
    shortcut: "l",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "admin",
    label: "Admin Console",
    shortLabel: "Admin",
    href: "/app/admin",
    icon: "admin",
    roles: ADMIN_ROLES,
    section: "hq",
    keywords: ["users", "invites", "datasets", "audit", "config", "jobs"],
    shortcut: "d",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "about",
    label: "How it works & Evidence",
    shortLabel: "Evidence",
    href: "/app/about",
    icon: "about",
    roles: ALL_APP_ROLES,
    section: "reference",
    keywords: [
      "methodology",
      "scores",
      "precision",
      "recall",
      "limits",
      "audit",
    ],
    shortcut: "e",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "architecture",
    label: "Architecture",
    shortLabel: "Arch",
    href: "/app/architecture",
    icon: "arch",
    roles: ALL_APP_ROLES,
    section: "reference",
    keywords: ["pipeline", "workflow", "hmm", "lightgbm", "security", "repo"],
    shortcut: "r",
    showInSidebar: true,
    showInBottomBar: false,
  },
  {
    id: "sku",
    label: "SKU Detail",
    shortLabel: "SKU",
    href: "/app/sku",
    icon: "sku",
    roles: ALL_APP_ROLES,
    section: "detail",
    keywords: ["item", "product", "series", "chart", "60-day", "reason"],
    showInSidebar: false,
    showInBottomBar: false,
  },
];

export const SIDEBAR_COLLAPSED_COOKIE = "pr_sidebar_collapsed";

export function parseSidebarCollapsedCookie(raw?: string | null): boolean {
  return raw === "1" || raw === "true";
}

export function resolveActiveNavItem(pathname: string): NavItem {
  const ordered = [...NAV_ITEMS].sort((a, b) => b.href.length - a.href.length);
  for (const item of ordered) {
    if (item.href === "/app") {
      if (pathname === "/app") return item;
    } else if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      return item;
    }
  }
  return NAV_ITEMS.find((i) => i.id === "today")!;
}

export function filterNavForRole(
  role: string | null | undefined,
): ReadonlyArray<NavItem> {
  if (!role) {
    return NAV_ITEMS;
  }
  const normalized = role.trim().toLowerCase() as NavRole;
  if (!ALL_APP_ROLES.includes(normalized)) {
    return [];
  }
  return NAV_ITEMS.filter((item) => item.roles.includes(normalized));
}

export function matchNavShortcut(key: string): NavItem | null {
  const k = key.toLowerCase();
  return NAV_ITEMS.find((item) => item.shortcut === k) ?? null;
}

/** Simple case-insensitive fuzzy subsequence/substring scorer for palette search. */
export function fuzzyMatchScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  if (!q) {
    return 1;
  }
  const t = target.toLowerCase();
  const idx = t.indexOf(q);
  if (idx >= 0) {
    return idx === 0 ? 100 : 60 - Math.min(idx, 30);
  }
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      streak++;
      score += 5 + streak * 2;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : 0;
}
