/** Theme cookie parsing and persistence helpers (no inline script required). */

import type { ResolvedTheme } from "./tokens";

export type ThemePreference = "light" | "dark" | "system";

export const THEME_COOKIE_NAME = "theme";
export const THEME_COOKIE_MAX_AGE = 31536000; // 1 year in seconds

export function normalizeThemePreference(
  raw: string | null | undefined,
): ThemePreference {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "light" || clean === "dark" || clean === "system") {
    return clean;
  }
  return "system";
}

export function parseThemeFromCookieString(
  cookieHeader: string,
): ThemePreference {
  if (!cookieHeader) {
    return "system";
  }
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx < 0) {
      continue;
    }
    const key = part.slice(0, eqIdx).trim();
    if (key === THEME_COOKIE_NAME) {
      const value = part.slice(eqIdx + 1).trim();
      return normalizeThemePreference(decodeURIComponent(value));
    }
  }
  return "system";
}

export function buildThemeCookieString(mode: ThemePreference): string {
  return `${THEME_COOKIE_NAME}=${mode}; SameSite=Lax; path=/; max-age=${THEME_COOKIE_MAX_AGE}`;
}

export function dataThemeAttributeValue(
  mode: ThemePreference,
): ResolvedTheme | undefined {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  return undefined;
}
