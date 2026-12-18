"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  buildThemeCookieString,
  dataThemeAttributeValue,
  type ThemePreference,
} from "@/lib/theme";
import type { ResolvedTheme } from "@/lib/tokens";

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  cyclePreference: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: "system",
  resolvedTheme: "light",
  setPreference: () => {},
  cyclePreference: () => {},
});

function subscribeMediaPrefersDark(callback: () => void): () => void {
  if (typeof window === "undefined" || !window.matchMedia) {
    return () => {};
  }
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getMediaPrefersDarkSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyDocumentTheme(mode: ThemePreference): void {
  if (typeof document === "undefined") {
    return;
  }
  const attr = dataThemeAttributeValue(mode);
  if (attr) {
    document.documentElement.setAttribute("data-theme", attr);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

export function ThemeProvider({
  initialPreference = "system",
  children,
}: {
  initialPreference?: ThemePreference;
  children: ReactNode;
}) {
  const [preference, setPreferenceState] =
    useState<ThemePreference>(initialPreference);
  const systemDark = useSyncExternalStore(
    subscribeMediaPrefersDark,
    getMediaPrefersDarkSnapshot,
    () => false,
  );

  const resolvedTheme: ResolvedTheme =
    preference === "dark"
      ? "dark"
      : preference === "light"
        ? "light"
        : systemDark
          ? "dark"
          : "light";

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    if (typeof document !== "undefined") {
      document.cookie = buildThemeCookieString(next);
      applyDocumentTheme(next);
    }
  }, []);

  const cyclePreference = useCallback(() => {
    let next: ThemePreference;
    if (preference === "system") {
      next = systemDark ? "light" : "dark";
    } else if (preference === "dark") {
      next = "light";
    } else {
      next = "system";
    }
    setPreference(next);
  }, [preference, setPreference, systemDark]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      setPreference,
      cyclePreference,
    }),
    [preference, resolvedTheme, setPreference, cyclePreference],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

export function ThemeToggle({
  className = "",
  compact = false,
  testId = "theme-toggle",
}: {
  className?: string;
  compact?: boolean;
  testId?: string;
}) {
  const { preference, resolvedTheme, cyclePreference } = useTheme();

  const nextLabel =
    preference === "system"
      ? resolvedTheme === "dark"
        ? "light"
        : "dark"
      : preference === "dark"
        ? "light"
        : "system";

  const displayLabel =
    preference === "system"
      ? "System"
      : preference === "dark"
        ? "Dark"
        : "Light";

  const ariaLabel = `Color theme: ${preference} (currently ${resolvedTheme}). Switch to ${nextLabel} mode.`;

  return (
    <button
      type="button"
      data-testid={testId}
      data-theme-mode={preference}
      data-resolved-theme={resolvedTheme}
      onClick={cyclePreference}
      title={ariaLabel}
      aria-label={ariaLabel}
      className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--bg-paper-warm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
        compact ? "px-2.5" : "px-3"
      } ${className}`}
    >
      {resolvedTheme === "dark" ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="h-4 w-4 shrink-0 text-[var(--sunflower)]"
          fill="currentColor"
        >
          <path d="M10 2a1 1 0 0 1 1 1v1.2a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1Zm0 12.8a1 1 0 0 1 1 1V17a1 1 0 1 1-2 0v-1.2a1 1 0 0 1 1-1ZM4.22 4.22a1 1 0 0 1 1.42 0l.85.85a1 1 0 1 1-1.42 1.42l-.85-.85a1 1 0 0 1 0-1.42Zm9.29 9.29a1 1 0 0 1 1.42 0l.85.85a1 1 0 1 1-1.42 1.42l-.85-.85a1 1 0 0 1 0-1.42ZM2 10a1 1 0 0 1 1-1h1.2a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1Zm12.8 0a1 1 0 0 1 1-1H17a1 1 0 1 1 0 2h-1.2a1 1 0 0 1-1-1ZM5.07 13.51a1 1 0 0 1 1.42 1.42l-.85.85a1 1 0 1 1-1.42-1.42l.85-.85Zm8.44-8.44a1 1 0 0 1 1.42-1.42l.85.85a1 1 0 1 1-1.42 1.42l-.85-.85ZM10 6.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />
        </svg>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="h-4 w-4 shrink-0 text-[var(--ink)]"
          fill="currentColor"
        >
          <path d="M15.86 12.92A6.5 6.5 0 0 1 7.08 4.14a.75.75 0 0 0-.96-.96A8 8 0 1 0 16.82 13.88a.75.75 0 0 0-.96-.96Z" />
        </svg>
      )}
      {!compact ? <span>{displayLabel}</span> : null}
    </button>
  );
}
