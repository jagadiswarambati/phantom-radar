/** Server-aligned RBAC role helpers (UI gating only; server enforces real authz). */

export type AppRole =
  "store_manager" | "regional_analyst" | "hq_planner" | "admin";

export const ALL_APP_ROLES: ReadonlyArray<AppRole> = [
  "store_manager",
  "regional_analyst",
  "hq_planner",
  "admin",
];

export const HQ_ROLES: ReadonlyArray<AppRole> = [
  "regional_analyst",
  "hq_planner",
  "admin",
];

export const ADMIN_ROLES: ReadonlyArray<AppRole> = ["admin"];

export function normalizeAppRole(raw?: string | null): AppRole | null {
  if (!raw) {
    return null;
  }
  const clean = raw.trim().toLowerCase() as AppRole;
  return ALL_APP_ROLES.includes(clean) ? clean : null;
}

export function canAccessRoles(
  userRole: string | null | undefined,
  allowedRoles: ReadonlyArray<AppRole>,
  isSnapshot = false,
): boolean {
  // In snapshot demo mode all read-only views are browsable with synthetic data.
  if (isSnapshot) {
    return true;
  }
  const norm = normalizeAppRole(userRole);
  if (!norm) {
    return false;
  }
  return allowedRoles.includes(norm);
}
