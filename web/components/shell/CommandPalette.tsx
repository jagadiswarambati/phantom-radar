"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "@/components/ThemeProvider";
import { Dialog, Icon, Kbd, type IconName } from "@/components/ui";
import type { StoreSummary } from "@/lib/data";
import { filterNavForRole, fuzzyMatchScore } from "@/lib/nav";

interface PaletteItem {
  id: string;
  group: "Routes" | "Stores" | "Actions";
  label: string;
  hint?: string;
  icon: IconName;
  shortcut?: string;
  searchText: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  role?: string | null;
  stores: ReadonlyArray<StoreSummary>;
  onSelectStore?: (storeId: string) => void;
  onExportCsv?: (() => void) | null;
  onOpenShortcuts: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  role,
  stores,
  onSelectStore,
  onExportCsv,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const router = useRouter();
  const { cyclePreference, resolvedTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setQuery("");
      setActiveIndex(0);
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const routes: PaletteItem[] = filterNavForRole(role)
      .filter((item) => item.showInSidebar)
      .map((item) => ({
        id: `route-${item.id}`,
        group: "Routes",
        label: item.label,
        hint: item.href,
        icon: item.icon,
        shortcut: item.shortcut ? `g ${item.shortcut}` : undefined,
        searchText: `${item.label} ${item.href} ${item.keywords.join(" ")}`,
        onSelect: () => {
          router.push(item.href, { transitionTypes: ["nav-forward"] });
          onClose();
        },
      }));

    const storeItems: PaletteItem[] = stores.slice(0, 25).map((s) => ({
      id: `store-${s.store_id}`,
      group: "Stores",
      label: `${s.store_id} — ${s.name}`,
      hint: `${s.store_format}${s.city ? ` · ${s.city}` : ""}`,
      icon: "store",
      searchText: `${s.store_id} ${s.name} ${s.store_format} ${s.region ?? ""} ${s.city ?? ""}`,
      onSelect: () => {
        if (onSelectStore) {
          onSelectStore(s.store_id);
        } else {
          router.push(`/app/analytics/${encodeURIComponent(s.store_id)}`, {
            transitionTypes: ["nav-forward"],
          });
        }
        onClose();
      },
    }));

    const actions: PaletteItem[] = [
      {
        id: "action-theme",
        group: "Actions",
        label: `Toggle color theme (currently ${resolvedTheme})`,
        hint: "Light / Dark / System",
        icon: resolvedTheme === "dark" ? "sun" : "moon",
        searchText: "theme dark light system mode appearance color",
        onSelect: () => {
          cyclePreference();
          onClose();
        },
      },
      {
        id: "action-shortcuts",
        group: "Actions",
        label: "Keyboard shortcuts help",
        hint: "View all keybindings",
        icon: "keyboard",
        shortcut: "?",
        searchText: "keyboard shortcuts help keys hotkeys",
        onSelect: () => {
          onClose();
          onOpenShortcuts();
        },
      },
      {
        id: "action-home",
        group: "Actions",
        label: "Go to landing page",
        hint: "/",
        icon: "arrowLeft",
        searchText: "landing home marketing story",
        onSelect: () => {
          router.push("/");
          onClose();
        },
      },
    ];

    if (onExportCsv) {
      actions.unshift({
        id: "action-export-csv",
        group: "Actions",
        label: "Export current list as CSV",
        hint: "Formula-safe CSV download",
        icon: "download",
        searchText: "export csv download table spreadsheet",
        onSelect: () => {
          onExportCsv();
          onClose();
        },
      });
    }

    const all = [...routes, ...actions, ...storeItems];
    if (!query.trim()) {
      return all;
    }
    return all
      .map((item) => ({
        item,
        score: fuzzyMatchScore(query, item.searchText),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  }, [
    cyclePreference,
    onClose,
    onExportCsv,
    onOpenShortcuts,
    onSelectStore,
    query,
    resolvedTheme,
    role,
    router,
    stores,
  ]);

  const clampedIndex =
    items.length === 0 ? -1 : Math.min(activeIndex, items.length - 1);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev + 1) % items.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length > 0) {
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      }
    } else if (e.key === "Enter" && clampedIndex >= 0) {
      e.preventDefault();
      items[clampedIndex]?.onSelect();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Command palette"
      hideHeader
      testId="command-palette"
      className="max-w-xl overflow-hidden"
    >
      <div className="flex flex-col" onKeyDown={handleKeyDown}>
        <div className="flex items-center gap-2.5 border-b border-[var(--border-sand)] px-4 py-3">
          <Icon name="search" size={18} className="text-[var(--ink-muted)]" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={
              clampedIndex >= 0
                ? `cmd-opt-${items[clampedIndex]?.id}`
                : undefined
            }
            aria-label="Search routes, stores, and actions"
            placeholder="Jump to a route, store, or action…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
          />
          <Kbd>Esc</Kbd>
        </div>

        <ul
          id="command-palette-listbox"
          role="listbox"
          aria-label="Commands"
          className="max-h-[340px] overflow-y-auto p-2"
        >
          {items.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-[var(--ink-muted)]">
              No matching routes, stores, or actions.
            </li>
          ) : (
            items.map((item, idx) => {
              const active = idx === clampedIndex;
              return (
                <li
                  key={item.id}
                  id={`cmd-opt-${item.id}`}
                  role="option"
                  aria-selected={active}
                >
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                      active
                        ? "bg-[var(--bg-paper-warm)] text-[var(--ink)] border border-[var(--ink)]"
                        : "border border-transparent text-[var(--ink)] hover:bg-[var(--bg-paper)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon name={item.icon} size={20} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          {item.label}
                        </span>
                        {item.hint ? (
                          <span className="block truncate font-mono text-xs text-[var(--ink-muted)]">
                            {item.hint}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="hidden font-mono text-xs uppercase text-[var(--ink-muted)] sm:inline">
                        {item.group}
                      </span>
                      {item.shortcut ? <Kbd>{item.shortcut}</Kbd> : null}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-paper)] px-4 py-2 font-mono text-xs text-[var(--ink-muted)]">
          <span>↑↓ navigate · Enter select · Esc close</span>
          <span>Ctrl/Cmd+K or /</span>
        </div>
      </div>
    </Dialog>
  );
}
