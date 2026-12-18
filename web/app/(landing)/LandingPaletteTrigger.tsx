"use client";

import dynamic from "next/dynamic";
import { useCallback, useRef, useState } from "react";
import { Button, Icon, Kbd } from "@/components/ui";
import {
  loadOnIntent,
  shouldIdlePreload,
  useIntent,
  useInteractionPolicy,
  useWake,
} from "@/lib/interact";
import { useEffect } from "react";
import { createDataSource } from "@/lib/data";
import type { StoreSummary } from "@/lib/data";

const loadLandingPalette = loadOnIntent(
  () => import("@/components/shell/CommandPalette"),
);
const LandingPaletteDynamic = dynamic(loadLandingPalette, { ssr: false });

/**
 * Landing-header Command Palette trigger.
 * Follows the exact loading policy: does NOT load the palette chunk until
 * Ctrl/Cmd+K, `/`, pointer within 160 px, focus, touchstart, or idle 4 s
 * (skipped on Save-Data or slow connections).
 */
export function LandingPaletteTrigger() {
  const ref = useRef<HTMLButtonElement>(null);
  const policy = useInteractionPolicy();
  const wakeState = useWake();
  const isAwake = wakeState === "awake";
  const [requested, setRequested] = useState(false);
  const [open, setOpen] = useState(false);
  const [stores, setStores] = useState<StoreSummary[]>([]);

  const warm = useCallback(() => {
    void loadLandingPalette();
  }, []);

  const triggerOpen = useCallback(() => {
    warm();
    setRequested(true);
    setOpen(true);
    if (stores.length === 0) {
      createDataSource()
        .getStores()
        .then((res) => setStores(res.stores))
        .catch(() => {});
    }
  }, [stores.length, warm]);

  useIntent(ref, {
    distance: 160,
    once: true,
    enabled: isAwake && !requested,
    onIntent: warm,
  });

  useEffect(() => {
    if (!isAwake || !shouldIdlePreload(policy)) {
      return;
    }
    const t = window.setTimeout(warm, 4000);
    return () => window.clearTimeout(t);
  }, [isAwake, policy, warm]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target;
      const editable =
        target instanceof HTMLElement &&
        ["input", "textarea", "select"].includes(target.tagName.toLowerCase());
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        triggerOpen();
      } else if (e.key === "/" && !editable && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        triggerOpen();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triggerOpen]);

  return (
    <>
      <div className="hidden lg:inline-flex">
        <Button
          ref={ref}
          type="button"
          variant="ghost"
          data-testid="landing-palette-trigger"
          title="Open command palette (Ctrl+K or /)"
          onClick={triggerOpen}
          className="min-h-[44px] items-center gap-2 border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
        >
          <Icon name="search" size={20} />
          <span>Jump…</span>
          <Kbd>Ctrl K</Kbd>
        </Button>
      </div>

      {requested ? (
        <LandingPaletteDynamic
          open={open}
          onClose={() => setOpen(false)}
          stores={stores}
          onExportCsv={null}
          onOpenShortcuts={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
