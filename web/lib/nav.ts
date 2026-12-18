import type { IconName } from "@/components/ui/Icons";

export type NavRole =
  "store_manager" | "hq_planner" | "analyst" | "admin" | "viewer";

export type NavSection = "primary" | "reference" | "detail";

export interface NavItem {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly href:
    | "/app"
    | "/app/analytics"
    | "/app/impact"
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

export const ALL_NAV_ROLES: ReadonlyArray<NavRole> = [
  "store_manager",
  "hq_planner",
  "analyst",
  "admin",
  "viewer",
];

/**
 * Single source of truth for workspace navigation routes.
 * Lists ONLY routes that exist today in `web/app/app/`.
 * Prompt F2 appends its routes here.
 */
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  {
    id: "today",
    label: "Today's 20",
    shortLabel: "Today",
    href: "/app",
    icon: "today",
    roles: ALL_NAV_ROLES,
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
    id: "analytics",
    label: "Analytics",
    shortLabel: "Analytics",
    href: "/app/analytics",
    icon: "analytics",
    roles: ALL_NAV_ROLES,
    section: "primary",
    keywords: ["stores", "comparison", "chain", "trends", "drilldown", "chart"],
    shortcut: "a",
    showInSidebar: true,
    showInBottomBar: true,
  },
  {
    id: "impact",
    label: "Impact (₹)",
    shortLabel: "Impact",
    href: "/app/impact",
    icon: "impact",
    roles: ALL_NAV_ROLES,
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
    showInBottomBar: true,
  },
  {
    id: "about",
    label: "How it works & Evidence",
    shortLabel: "Evidence",
    href: "/app/about",
    icon: "about",
    roles: ALL_NAV_ROLES,
    section: "primary",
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
    showInBottomBar: true,
  },
  {
    id: "architecture",
    label: "Architecture",
    shortLabel: "Arch",
    href: "/app/architecture",
    icon: "arch",
    roles: ALL_NAV_ROLES,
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
    roles: ALL_NAV_ROLES,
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
  if (pathname.startsWith("/app/analytics")) {
    return NAV_ITEMS.find((i) => i.id === "analytics")!;
  }
  if (pathname.startsWith("/app/impact")) {
    return NAV_ITEMS.find((i) => i.id === "impact")!;
  }
  if (pathname.startsWith("/app/about")) {
    return NAV_ITEMS.find((i) => i.id === "about")!;
  }
  if (pathname.startsWith("/app/architecture")) {
    return NAV_ITEMS.find((i) => i.id === "architecture")!;
  }
  if (pathname.startsWith("/app/sku")) {
    return NAV_ITEMS.find((i) => i.id === "sku")!;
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
  if (!ALL_NAV_ROLES.includes(normalized)) {
    return NAV_ITEMS;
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
