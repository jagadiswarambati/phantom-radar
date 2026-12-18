"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { loadOnIntent, useIntent, useWake } from "@/lib/interact";
import type { SeriesPoint } from "@/lib/data";

const loadSkuChartInner = loadOnIntent(
  () => import("@/components/SkuChartInner"),
);
const PreviewChartDynamic = dynamic(loadSkuChartInner, {
  ssr: false,
  loading: () => (
    <div className="flex h-64 items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] font-mono text-xs text-[var(--ink-muted)]">
      Loading signal chart…
    </div>
  ),
});

const ILLUSTRATIVE_SERIES: SeriesPoint[] = [
  { date: "Day 1", units_sold: 3, on_hand_eod: 19, on_promo: false },
  { date: "Day 2", units_sold: 4, on_hand_eod: 15, on_promo: false },
  { date: "Day 3", units_sold: 2, on_hand_eod: 13, on_promo: false },
  { date: "Day 4", units_sold: 3, on_hand_eod: 10, on_promo: true },
  { date: "Day 5", units_sold: 3, on_hand_eod: 7, on_promo: false },
  { date: "Day 6", units_sold: 0, on_hand_eod: 7, on_promo: false },
  { date: "Day 7", units_sold: 0, on_hand_eod: 7, on_promo: false },
  { date: "Day 8", units_sold: 0, on_hand_eod: 7, on_promo: false },
  { date: "Day 9", units_sold: 0, on_hand_eod: 7, on_promo: false },
  { date: "Day 10", units_sold: 0, on_hand_eod: 7, on_promo: false },
  { date: "Day 11", units_sold: 0, on_hand_eod: 7, on_promo: false },
  { date: "Day 12", units_sold: 0, on_hand_eod: 7, on_promo: false },
];

/**
 * Intent-loaded ECharts signal preview on the landing page.
 * Does NOT download ECharts until pointer moves within 160 px of the trigger,
 * keyboard focus, touchstart, or explicit click.
 */
export function LandingChartPreview() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wakeState = useWake();
  const [open, setOpen] = useState(false);

  useIntent(triggerRef, {
    distance: 160,
    once: true,
    enabled: wakeState === "awake" && !open,
    onIntent: () => {
      void loadSkuChartInner();
    },
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs font-semibold text-[var(--ink-muted)]">
          ILLUSTRATIVE signal shape · ECharts loads only on intent
        </p>
        <Button
          ref={triggerRef}
          type="button"
          variant="secondary"
          data-testid="landing-chart-trigger"
          onClick={() => {
            void loadSkuChartInner();
            setOpen((prev) => !prev);
          }}
        >
          <Icon name="analytics" size={20} className="mr-2" />
          {open ? "Hide signal chart" : "Inspect signal chart"}
        </Button>
      </div>

      {open ? (
        <div className="rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)] p-4">
          <PreviewChartDynamic
            rows={ILLUSTRATIVE_SERIES}
            usualRate28d={3.0}
            silentRunDays={7}
          />
        </div>
      ) : null}
    </div>
  );
}
