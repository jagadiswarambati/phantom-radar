"use client";

import { useEffect, useMemo, useState } from "react";
import { Badge, Banner, Button, Card } from "@/components/ui";
import { getDataMode, recalculateImpact } from "@/lib/data";
import {
  BASE_ASSUMPTIONS,
  BASE_DATA_INPUTS,
  BENCHMARK_IMPACT_COMPARISON,
  CHAIN_MONTE_CARLO_BAND,
  CHAIN_SCALED_BASELINE_SUMMARY,
  DEV_MONTE_CARLO_BAND,
  DEV_STORES_BASELINE_SUMMARY,
  IMPACT_PROVENANCE,
  IMPACT_TAGGED_INPUTS,
  SENSITIVITY_TABLE,
  computeScenarioImpact,
  type ImpactAssumptions,
} from "@/lib/impactData";

function formatInr(val: number): string {
  const rounded = Math.round(val);
  const sign = rounded < 0 ? "-" : "";
  const absFormatted = Math.abs(rounded).toLocaleString("en-IN");
  return `${sign}₹${absFormatted}`;
}

export function ImpactView() {
  const [scope, setScope] = useState<"chain" | "dev">("chain");
  const [assumptions, setAssumptions] =
    useState<ImpactAssumptions>(BASE_ASSUMPTIONS);
  const [apiSyncState, setApiSyncState] = useState<
    "idle" | "syncing" | "synced" | "fallback"
  >("idle");

  // Debounced POST /v1/impact/recalculate in live api mode (aborts stale requests).
  useEffect(() => {
    if (getDataMode() !== "api") {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setApiSyncState("syncing");
      recalculateImpact(
        {
          scope_mode: scope,
          checks_per_store_per_year: assumptions.checksPerStorePerYear,
          minutes_per_check: assumptions.minutesPerCheck,
          wage_per_hour_inr: assumptions.wagePerHourInr,
          substitution_rate: assumptions.substitutionRate,
          recovery_rate: assumptions.recoveryRate,
          store_similarity_scale: assumptions.storeSimilarityScale,
        },
        controller.signal,
      )
        .then(() => {
          if (!controller.signal.aborted) setApiSyncState("synced");
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          if (!controller.signal.aborted) setApiSyncState("fallback");
        });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [assumptions, scope]);

  const isChain = scope === "chain";
  const baselineStatic = isChain
    ? CHAIN_SCALED_BASELINE_SUMMARY
    : DEV_STORES_BASELINE_SUMMARY;
  const mcBand = isChain ? CHAIN_MONTE_CARLO_BAND : DEV_MONTE_CARLO_BAND;

  const liveScenario = useMemo(
    () =>
      computeScenarioImpact(BASE_DATA_INPUTS, assumptions, {
        nStores: isChain
          ? BASE_DATA_INPUTS.totalChainStores
          : BASE_DATA_INPUTS.devLabelledStores,
        applySimilarityScale: isChain,
        scopeLabel: isChain
          ? "25 stores (chain-scaled, ASSUMPTION)"
          : "13 dev stores (measured)",
      }),
    [assumptions, isChain],
  );

  const isModified =
    assumptions.minutesPerCheck !== BASE_ASSUMPTIONS.minutesPerCheck ||
    assumptions.wagePerHourInr !== BASE_ASSUMPTIONS.wagePerHourInr ||
    assumptions.recoveryRate !== BASE_ASSUMPTIONS.recoveryRate ||
    assumptions.substitutionRate !== BASE_ASSUMPTIONS.substitutionRate;

  return (
    <div className="min-w-0 space-y-6">
      {/* (a) Header & Headline KPIs */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="max-w-full break-words rounded-md border border-[var(--teal)] bg-[var(--teal-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink)]">
              Synthetic R1 pack &middot; {IMPACT_PROVENANCE.trackedSkus} tracked
              SKUs &middot; p@20 basis{" "}
              {IMPACT_PROVENANCE.impactPrecisionAt20.toFixed(4)} (5-fold store
              CV)
            </span>
            {apiSyncState === "synced" ? (
              <span className="rounded border border-[var(--grass)] bg-[var(--grass-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink)]">
                API synced
              </span>
            ) : apiSyncState === "syncing" ? (
              <span className="rounded border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                Recalculating…
              </span>
            ) : null}
          </div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Annual Rupee Impact &amp; Arithmetic
          </h1>
          <p className="max-w-3xl text-sm text-[var(--ink-muted)]">
            Every rupee number below separates empirical measurements (
            <code className="font-mono">DATA</code>) from operational parameters
            (<code className="font-mono">ASSUMPTION</code>), charging labour
            cost on every check including false positives and decoys.
          </p>
        </div>

        <div
          role="group"
          aria-label="Store scope toggle"
          className="inline-flex shrink-0 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            data-testid="impact-scope-chain"
            aria-pressed={isChain}
            onClick={() => setScope("chain")}
            className={`min-h-[38px] rounded-md px-3 text-xs font-semibold transition-colors ${
              isChain
                ? "bg-[var(--tomato)] text-[var(--tomato-ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            25-store chain (ASSUMPTION)
          </button>
          <button
            type="button"
            data-testid="impact-scope-dev"
            aria-pressed={!isChain}
            onClick={() => setScope("dev")}
            className={`min-h-[38px] rounded-md px-3 text-xs font-semibold transition-colors ${
              !isChain
                ? "bg-[var(--tomato)] text-[var(--tomato-ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
            }`}
          >
            13 dev stores only
          </button>
        </div>
      </div>

      {/* Honest provenance note regarding CV 0.5064 vs full-dev 0.5872 */}
      <Banner tone="info">
        <strong>Basis transparency:</strong>{" "}
        <code className="font-mono">reports/impact.json</code> uses conservative
        out-of-sample 5-fold store-CV precision@20 (
        <strong className="font-mono tabular-nums">0.5064</strong> across
        held-out stores &ge; 2026-07-26) rather than the full 91-day dev run in{" "}
        <code className="font-mono">reports/r1_dev_score.json</code> (
        <span className="font-mono tabular-nums">0.5872</span>), so projected
        savings never extrapolate an optimistic in-dev score.
      </Banner>

      {/* Headline Base / Low / High KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="font-mono text-xs font-semibold uppercase text-[var(--ink-muted)]">
            Base Net Recovered / yr
          </p>
          <p
            data-testid="impact-headline-net"
            className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--tomato)]"
          >
            {formatInr(liveScenario.netRecoveredInr)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-[var(--ink-muted)]">
            Baseline report: {formatInr(baselineStatic.netRecoveredInr)} (INR{" "}
            {Math.round(baselineStatic.netRecoveredInr).toLocaleString("en-IN")}
            )
          </p>
        </Card>

        <Card>
          <p className="font-mono text-xs font-semibold uppercase text-[var(--ink-muted)]">
            Gross Recovered &minus; Labour Cost
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--ink)]">
            {formatInr(liveScenario.recoveredMarginInr)} &minus;{" "}
            {formatInr(liveScenario.verificationCostInr)}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-[var(--ink-muted)]">
            Gross / Cost ROI: {liveScenario.roiMultiple.toFixed(2)}x
          </p>
        </Card>

        <Card>
          <p className="font-mono text-xs font-semibold uppercase text-[var(--ink-muted)]">
            Monte-Carlo p5 Low (precomputed)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--ink)]">
            {formatInr(mcBand.netP5Inr)}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Precomputed band from reports/impact.json (P(Net &gt; 0):{" "}
            {(mcBand.probPositiveNet * 100).toFixed(1)}%)
          </p>
        </Card>

        <Card>
          <p className="font-mono text-xs font-semibold uppercase text-[var(--ink-muted)]">
            Monte-Carlo p95 High (precomputed)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--teal)]">
            {formatInr(mcBand.netP95Inr)}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            5,000 draws over ASSUMPTION triangular bands (seed {mcBand.seed})
          </p>
        </Card>
      </div>

      {/* (b) Worked Arithmetic Chain */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold">
              Step-by-Step Arithmetic Chain ({liveScenario.nStores} stores)
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Mirrors <code className="font-mono">server/engine/impact.py</code>{" "}
              and <code className="font-mono">docs/IMPACT.md</code> with live
              slider values.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--ink-muted)]">
            {IMPACT_PROVENANCE.annualisationNote}
          </span>
        </div>

        <ol className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <li className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                STEP 01 · TOTAL CHECKS
              </span>
              <Badge kind="misplaced" label="ASSUMPTION" />
            </div>
            <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-[var(--ink)]">
              {assumptions.checksPerStorePerYear.toLocaleString()} &times;{" "}
              {liveScenario.nStores} ={" "}
              {liveScenario.totalChecks.toLocaleString("en-IN")} checks/yr
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {liveScenario.hitFlags.toLocaleString("en-IN")} true hits +{" "}
              {liveScenario.falseOrDecoyChecks.toLocaleString("en-IN")}{" "}
              false/decoy checks.
            </p>
          </li>

          <li className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                STEP 02 · EPISODES CAUGHT
              </span>
              <Badge kind="none" label="DATA" />
            </div>
            <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-[var(--ink)]">
              min(
              {liveScenario.availablePositiveEpisodes.toLocaleString("en-IN")},
              hits / 14.43) ={" "}
              {liveScenario.episodesCaught.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              {(liveScenario.episodeCatchShare * 100).toFixed(1)}% of annual
              positive phantom + misplaced episode starts.
            </p>
          </li>

          <li className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                STEP 03 · DAYS SAVED
              </span>
              <Badge kind="none" label="DATA" />
            </div>
            <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-[var(--ink)]">
              20.51d &minus; 5.62d ={" "}
              {liveScenario.recoverableDaysPerEpisode.toFixed(2)} days/ep
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Mean undetected duration (20.51d) minus mean days to first flag
              (5.62d).
            </p>
          </li>

          <li className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                STEP 04 · DAILY MARGIN AT STAKE
              </span>
              <Badge kind="none" label="DATA" />
            </div>
            <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-[var(--ink)]">
              {liveScenario.dailyUnitsPerEpisode.toFixed(4)}/d &times; INR{" "}
              {liveScenario.unitMarginInr.toFixed(2)} = INR{" "}
              {(
                liveScenario.dailyUnitsPerEpisode * liveScenario.unitMarginInr
              ).toFixed(2)}
              /d
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Rate-weighted covariance-clean margin (not inflated by
              low-velocity high-margin SKUs).
            </p>
          </li>

          <li className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                STEP 05 · GROSS &amp; LABOUR COST
              </span>
              <Badge kind="misplaced" label="ASSUMPTION" />
            </div>
            <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-[var(--ink)]">
              {formatInr(liveScenario.recoveredMarginInr)} &minus;{" "}
              {formatInr(liveScenario.verificationCostInr)}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Gross scales by (1 &minus;{" "}
              {(assumptions.substitutionRate * 100).toFixed(0)}%) &times;{" "}
              {(assumptions.recoveryRate * 100).toFixed(0)}%; cost charges every
              check.
            </p>
          </li>

          <li className="rounded-lg border border-[var(--tomato)] bg-[var(--tomato-soft)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[var(--ink)]">
                STEP 06 · ANNUAL NET
              </span>
              <Badge kind="phantom" label="NET / YR" />
            </div>
            <p className="mt-1.5 font-mono text-lg font-extrabold tabular-nums text-[var(--ink)]">
              {formatInr(liveScenario.netRecoveredInr)}
            </p>
            <p className="mt-1 text-xs text-[var(--ink)]">
              Cost per caught episode: INR{" "}
              {liveScenario.costPerCaughtEpisodeInr.toFixed(2)}
            </p>
          </li>
        </ol>
      </Card>

      {/* (c) Interactive What-If Sliders */}
      <Card data-testid="impact-sliders-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <h2 className="font-display text-lg font-bold">
              What-If Assumption Explorer (React state only)
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Perturbs ONLY documented{" "}
              <code className="font-mono">ASSUMPTION</code> levers over their{" "}
              <code className="font-mono">docs/IMPACT.md</code> bands while
              keeping measured <code className="font-mono">DATA</code> inputs
              locked.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            data-testid="impact-reset-btn"
            disabled={!isModified}
            onClick={() => setAssumptions(BASE_ASSUMPTIONS)}
          >
            Reset to baseline
          </Button>
        </div>

        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <div>
            <div className="flex justify-between text-xs font-semibold">
              <label htmlFor="slider-minutes">
                Minutes per shelf check [ASSUMPTION]
              </label>
              <span className="font-mono tabular-nums text-[var(--tomato)]">
                {assumptions.minutesPerCheck.toFixed(2)} min
              </span>
            </div>
            <input
              id="slider-minutes"
              data-testid="slider-minutes"
              type="range"
              min={1.0}
              max={3.0}
              step={0.1}
              value={assumptions.minutesPerCheck}
              onChange={(e) =>
                setAssumptions((prev) => ({
                  ...prev,
                  minutesPerCheck: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-[var(--tomato)]"
            />
            <div className="flex justify-between font-mono text-[11px] text-[var(--ink-muted)]">
              <span>1.0 min (low band)</span>
              <span>base 1.5</span>
              <span>3.0 min (high band)</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold">
              <label htmlFor="slider-wage">
                Associate hourly wage [ASSUMPTION]
              </label>
              <span className="font-mono tabular-nums text-[var(--tomato)]">
                ₹{assumptions.wagePerHourInr.toFixed(0)} / hr
              </span>
            </div>
            <input
              id="slider-wage"
              data-testid="slider-wage"
              type="range"
              min={120}
              max={260}
              step={10}
              value={assumptions.wagePerHourInr}
              onChange={(e) =>
                setAssumptions((prev) => ({
                  ...prev,
                  wagePerHourInr: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-[var(--tomato)]"
            />
            <div className="flex justify-between font-mono text-[11px] text-[var(--ink-muted)]">
              <span>₹120/hr</span>
              <span>base ₹180</span>
              <span>₹260/hr</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold">
              <label htmlFor="slider-recovery">
                Verified shelf recovery rate [ASSUMPTION]
              </label>
              <span className="font-mono tabular-nums text-[var(--tomato)]">
                {(assumptions.recoveryRate * 100).toFixed(0)}%
              </span>
            </div>
            <input
              id="slider-recovery"
              data-testid="slider-recovery"
              type="range"
              min={0.5}
              max={0.9}
              step={0.05}
              value={assumptions.recoveryRate}
              onChange={(e) =>
                setAssumptions((prev) => ({
                  ...prev,
                  recoveryRate: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-[var(--tomato)]"
            />
            <div className="flex justify-between font-mono text-[11px] text-[var(--ink-muted)]">
              <span>50%</span>
              <span>base 70%</span>
              <span>90%</span>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold">
              <label htmlFor="slider-substitution">
                Customer substitution rate [ASSUMPTION]
              </label>
              <span className="font-mono tabular-nums text-[var(--tomato)]">
                {(assumptions.substitutionRate * 100).toFixed(0)}%
              </span>
            </div>
            <input
              id="slider-substitution"
              data-testid="slider-substitution"
              type="range"
              min={0.1}
              max={0.45}
              step={0.05}
              value={assumptions.substitutionRate}
              onChange={(e) =>
                setAssumptions((prev) => ({
                  ...prev,
                  substitutionRate: Number(e.target.value),
                }))
              }
              className="mt-2 w-full accent-[var(--tomato)]"
            />
            <div className="flex justify-between font-mono text-[11px] text-[var(--ink-muted)]">
              <span>10%</span>
              <span>base 25%</span>
              <span>45%</span>
            </div>
          </div>
        </div>
      </Card>

      {/* (d) Model Variant Comparison & One-at-a-Time Sensitivity Table */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="overflow-x-auto lg:col-span-5">
          <h2 className="font-display text-base font-bold">
            Model Variant Comparison (25-Store Chain)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Fixed ASSUMPTION levers; only measured precision@20 varies.
          </p>
          <table className="mt-3 w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-mono uppercase text-[var(--ink)]">
                <th className="px-2.5 py-2">Variant</th>
                <th className="px-2.5 py-2 text-right">p@20</th>
                <th className="px-2.5 py-2 text-right">Net INR / yr</th>
              </tr>
            </thead>
            <tbody>
              {BENCHMARK_IMPACT_COMPARISON.map((row) => (
                <tr
                  key={row.name}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="px-2.5 py-2 font-semibold text-[var(--ink)]">
                    {row.name}
                    <div className="font-mono text-[11px] font-normal text-[var(--ink-muted)]">
                      {row.source}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                    {row.precisionAt20.toFixed(4)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums text-[var(--tomato)]">
                    {formatInr(row.chainNetRecoveredInr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="overflow-x-auto lg:col-span-7">
          <h2 className="font-display text-base font-bold">
            One-at-a-Time Sensitivity Table (25-Store Chain, Precomputed)
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Exact net INR impact across each parameter&apos;s low..high band.
          </p>
          <table className="mt-3 w-full min-w-[520px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-mono uppercase text-[var(--ink)]">
                <th className="px-2.5 py-2">Assumption</th>
                <th className="px-2.5 py-2">Band</th>
                <th className="px-2.5 py-2 text-right">Net Low</th>
                <th className="px-2.5 py-2 text-right">Net High</th>
                <th className="px-2.5 py-2 text-right">Swing</th>
              </tr>
            </thead>
            <tbody>
              {SENSITIVITY_TABLE.map((row) => (
                <tr
                  key={row.parameter}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="px-2.5 py-2 font-semibold text-[var(--ink)]">
                    {row.label}
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[var(--ink-muted)]">
                    {row.lowValue}..{row.highValue} {row.unit}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatInr(row.netAtLowInr)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatInr(row.netAtHighInr)}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums text-[var(--tomato)]">
                    {formatInr(row.swingInr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      {/* Full Tagged Parameter Table + Honest Scope Note */}
      <Card className="overflow-x-auto">
        <h2 className="font-display text-base font-bold">
          Complete Tagged Input Ledger ({IMPACT_TAGGED_INPUTS.length} inputs)
        </h2>
        <table className="mt-3 w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-mono uppercase text-[var(--ink)]">
              <th className="px-3 py-2">Input Parameter</th>
              <th className="px-3 py-2">Tag</th>
              <th className="px-3 py-2 text-right">Base Value</th>
              <th className="px-3 py-2">Unit</th>
              <th className="px-3 py-2">Source</th>
            </tr>
          </thead>
          <tbody>
            {IMPACT_TAGGED_INPUTS.map((inp) => (
              <tr
                key={inp.name}
                className="border-b border-[var(--border-subtle)] last:border-b-0"
              >
                <td className="px-3 py-2 font-semibold text-[var(--ink)]">
                  {inp.label}
                </td>
                <td className="px-3 py-2">
                  <Badge
                    kind={inp.kind === "DATA" ? "none" : "misplaced"}
                    label={inp.kind}
                  />
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">
                  {inp.value}
                </td>
                <td className="px-3 py-2 font-mono text-[var(--ink-muted)]">
                  {inp.unit}
                </td>
                <td className="px-3 py-2 text-[var(--ink-muted)]">
                  {inp.source}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3.5 text-xs text-[var(--ink-muted)]">
          <strong className="text-[var(--ink)]">
            Scope &amp; Honesty Note:
          </strong>{" "}
          {IMPACT_PROVENANCE.scopeCaveat} Precomputed Monte-Carlo percentiles (
          {mcBand.nSimulations.toLocaleString()} draws, seed {mcBand.seed}) vary{" "}
          <code className="font-mono">ASSUMPTION</code> bands only while holding
          measured <code className="font-mono">DATA</code> values constant; they
          remain static summaries of the baseline case and do not recompute on
          slider drag.
        </div>
      </Card>
    </div>
  );
}
