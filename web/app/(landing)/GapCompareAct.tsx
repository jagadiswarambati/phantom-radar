"use client";

import { useState } from "react";
import { Stamp } from "@/components/ui";
import { LandingChartPreview } from "./LandingChartPreview";

/** Act 1: Before / After compare slider using a native keyboard-accessible range input. */
export function GapCompareAct() {
  const [split, setSplit] = useState<number>(50);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--tomato)]">
            ACT 01 · THE GAP
          </p>
          <h2 className="mt-1 font-display text-2xl font-extrabold sm:text-3xl">
            When recorded stock freezes above zero, replenishment goes blind
          </h2>
        </div>
        <Stamp tone="sunflower">ILLUSTRATIVE</Stamp>
      </div>

      {/* Mobile (< md): stacked cards highlighted by slider — zero mid-line text slicing */}
      <div className="grid gap-3 md:hidden">
        <div
          className={`space-y-2 rounded-2xl border-2 p-5 transition-opacity ${
            split >= 35
              ? "border-[var(--ink)] bg-[var(--bg-paper-warm)] opacity-100"
              : "border-[var(--border-sand)] bg-[var(--bg-paper-warm)] opacity-60"
          }`}
        >
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Back-office ERP balance
          </p>
          <p className="font-display text-2xl font-extrabold text-[var(--ink)]">
            System says: 7 units
          </p>
          <ul className="space-y-1 font-mono text-xs text-[var(--ink-muted)]">
            <li>on_hand_eod = 7 (frozen 7 days)</li>
            <li>Online storefront: &ldquo;In stock&rdquo;</li>
            <li>Purchase order queue: 0 triggered</li>
          </ul>
        </div>
        <div
          className={`space-y-2 rounded-2xl border-2 p-5 transition-opacity ${
            split <= 65
              ? "border-[var(--tomato)] bg-[var(--tomato-soft)] opacity-100"
              : "border-[var(--border-sand)] bg-[var(--tomato-soft)] opacity-60"
          }`}
        >
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--tomato)]">
            Physical store aisle
          </p>
          <p className="font-display text-2xl font-extrabold text-[var(--ink)]">
            Shelf shows: 0
          </p>
          <ul className="space-y-1 font-mono text-xs text-[var(--ink)]">
            <li>0 units scanned at POS for 7 straight days</li>
            <li>Customer walks away empty-handed</li>
            <li>Units damaged, stolen, or in wrong bay</li>
          </ul>
        </div>
      </div>

      {/* Desktop (md+): grid-stacked layers so container height equals max of both */}
      <div className="relative hidden overflow-hidden rounded-2xl border-2 border-[var(--ink)] bg-[var(--bg-surface)] md:grid">
        <div
          style={{ gridArea: "1 / 1" }}
          className="grid gap-4 bg-[var(--tomato-soft)] p-8 md:min-h-[240px] md:grid-cols-2 md:items-center"
        >
          <div className="space-y-2 md:col-start-2">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--tomato)]">
              Physical store aisle
            </p>
            <p className="font-display text-3xl font-extrabold text-[var(--ink)]">
              Shelf shows: 0
            </p>
            <ul className="space-y-1 font-mono text-xs text-[var(--ink)]">
              <li>0 units scanned at POS for 7 straight days</li>
              <li>Customer walks away empty-handed</li>
              <li>Units damaged, stolen, or in wrong bay</li>
            </ul>
          </div>
        </div>

        <div
          style={{
            gridArea: "1 / 1",
            clipPath: `inset(0 ${100 - split}% 0 0)`,
          }}
          className="grid gap-4 bg-[var(--bg-paper-warm)] p-8 md:min-h-[240px] md:grid-cols-2 md:items-center"
        >
          <div className="space-y-2">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Back-office ERP balance
            </p>
            <p className="font-display text-3xl font-extrabold text-[var(--ink)]">
              System says: 7 units
            </p>
            <ul className="space-y-1 font-mono text-xs text-[var(--ink-muted)]">
              <li>on_hand_eod = 7 (frozen 7 days)</li>
              <li>Online storefront: &ldquo;In stock&rdquo;</li>
              <li>Purchase order queue: 0 triggered</li>
            </ul>
          </div>
        </div>

        <div
          aria-hidden="true"
          style={{ left: `${split}%` }}
          className="pointer-events-none absolute top-0 bottom-0 w-[3px] -translate-x-1/2 bg-[var(--ink)]"
        />
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-semibold text-[var(--ink-muted)]">
          <span>ERP view ({split}%)</span>
          <span>Slide or use ← / → keys</span>
          <span>Shelf reality ({100 - split}%)</span>
        </div>
        <label htmlFor="gap-compare-slider" className="sr-only">
          Compare back-office ERP stock against physical shelf reality
        </label>
        <input
          id="gap-compare-slider"
          type="range"
          min={5}
          max={95}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          className="pr-compare-slider"
        />
      </div>

      <LandingChartPreview />
    </div>
  );
}
