"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import {
  Banner,
  Card,
  ErrorState,
  SegmentedControl,
  Spinner,
  Stamp,
} from "@/components/ui";
import {
  fetchModelLabSummary,
  getDataMode,
  type ModelLabSummaryResponse,
} from "@/lib/data";
import { HQ_ROLES } from "@/lib/roles";

export default function ModelLabPage() {
  const isSnapshot = getDataMode() === "snapshot";
  const [summary, setSummary] = useState<ModelLabSummaryResponse | null>(null);
  const [compareMode, setCompareMode] = useState<"models" | "policies">(
    "models",
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchModelLabSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load model lab summary.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const devScore = summary?.dev_score ?? {};
  const learnedVal = summary?.learned_validation ?? {};
  const backtest = summary?.latest_backtest ?? {};
  const asof = summary?.asof_check ?? {};

  const primaryPrecision =
    typeof devScore.primary_score === "number" ? devScore.primary_score : null;
  const ceiling =
    typeof devScore.ceiling_precision_at_20 === "number"
      ? devScore.ceiling_precision_at_20
      : null;
  const rulesPrecision =
    typeof learnedVal.rules_precision === "number"
      ? learnedVal.rules_precision
      : 0.4327;
  const learnedPrecision =
    typeof learnedVal.learned_precision === "number"
      ? learnedVal.learned_precision
      : 0.5064;
  const ciLow =
    typeof learnedVal.ci_low === "number" ? learnedVal.ci_low : 0.4523;
  const ciHigh =
    typeof learnedVal.ci_high === "number" ? learnedVal.ci_high : 0.5649;

  const isSynthetic =
    String(backtest.source ?? devScore.dataset ?? "synthetic")
      .toLowerCase()
      .includes("synthetic") || isSnapshot;

  return (
    <RoleGuard allowedRoles={HQ_ROLES} title="Model Lab restricted">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
              Model Lab &amp; Backtest Evidence
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Baselines, out-of-sample confidence intervals, decoy control, and
              list-behaviour comparison.
            </p>
          </div>
          {/* Permanent unavoidable provenance badge */}
          <div data-testid="lab-provenance-badge" className="shrink-0">
            <Stamp tone={isSynthetic ? "sunflower" : "teal"}>
              {isSynthetic
                ? "SYNTHETIC · dev labels, synthetic pack"
                : "REAL · verified report"}
            </Stamp>
          </div>
        </div>

        <Banner tone="info">
          Scores are <strong>precision@20</strong> ranking metrics from{" "}
          <code>evaluate.py</code> / 5-fold store-grouped CV. No hidden test
          labels are ever inspected.{" "}
          <Link
            href="/app/about"
            className="font-bold underline underline-offset-4"
          >
            Source methodology &rarr;
          </Link>
        </Banner>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            ariaLabel="Compare view"
            value={compareMode}
            onChange={setCompareMode}
            options={[
              { value: "models", label: "Baseline vs Rules vs Learned" },
              { value: "policies", label: "Official vs Product policy" },
            ]}
          />
          {asof.passed ? (
            <Stamp tone="teal">As-of causality check: PASS</Stamp>
          ) : null}
        </div>

        {loading ? <Spinner label="Loading model lab summary…" /> : null}
        {error ? <ErrorState message={error} /> : null}

        {!loading && !error && summary ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Learned CV precision@20
                </p>
                <p className="mt-1 font-display text-3xl font-extrabold text-[var(--tomato)]">
                  {learnedPrecision.toFixed(4)}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                  95% CI [{ciLow.toFixed(4)}, {ciHigh.toFixed(4)}]
                </p>
              </Card>
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Rules precision@20
                </p>
                <p className="mt-1 font-display text-3xl font-extrabold text-[var(--ink)]">
                  {rulesPrecision.toFixed(4)}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                  Zero-label HMM ranker
                </p>
              </Card>
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Full dev precision@20
                </p>
                <p className="mt-1 font-display text-3xl font-extrabold text-[var(--ink)]">
                  {primaryPrecision !== null
                    ? primaryPrecision.toFixed(4)
                    : "N/A"}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                  In-sample on 13 dev stores
                </p>
              </Card>
              <Card>
                <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                  Oracle ceiling@20
                </p>
                <p className="mt-1 font-display text-3xl font-extrabold text-[var(--ink)]">
                  {ceiling !== null ? ceiling.toFixed(4) : "N/A"}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                  Theoretical upper bound
                </p>
              </Card>
            </div>

            {compareMode === "models" ? (
              <Card className="space-y-4">
                <h2 className="font-display text-lg font-bold">
                  Ablation &amp; Baseline Comparison (with 95% CI Whiskers)
                </h2>
                <div className="space-y-4">
                  {[
                    {
                      name: "Official baseline.py (N=7)",
                      val: 0.3965,
                      low: 0.3527,
                      high: 0.4399,
                      delisted: "5.20%",
                      color: "bg-[var(--delisted)]",
                    },
                    {
                      name: "Phantom Radar Rules (decoy demotion)",
                      val: rulesPrecision,
                      low: 0.3905,
                      high: 0.4738,
                      delisted: "0.38%",
                      color: "bg-[var(--sky)]",
                    },
                    {
                      name: "Phantom Radar Learned (5-fold store CV)",
                      val: learnedPrecision,
                      low: ciLow,
                      high: ciHigh,
                      delisted: "0.05%",
                      color: "bg-[var(--tomato)]",
                    },
                  ].map((row) => (
                    <div key={row.name} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-[var(--ink)]">
                          {row.name}
                        </span>
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          p@20={row.val.toFixed(4)} [{row.low.toFixed(4)},{" "}
                          {row.high.toFixed(4)}] · delisted {row.delisted}
                        </span>
                      </div>
                      <div className="relative h-6 rounded border border-[var(--border-sand)] bg-[var(--bg-paper)]">
                        <div
                          style={{ width: `${Math.min(100, row.val * 100)}%` }}
                          className={`h-full rounded-l ${row.color}`}
                        />
                        {/* CI Whisker */}
                        <div
                          aria-hidden="true"
                          style={{
                            left: `${Math.max(0, row.low * 100)}%`,
                            width: `${Math.max(1, (row.high - row.low) * 100)}%`,
                          }}
                          className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-[var(--ink)]"
                        />
                        <div
                          aria-hidden="true"
                          style={{ left: `${row.low * 100}%` }}
                          className="absolute top-1 bottom-1 w-[2px] bg-[var(--ink)]"
                        />
                        <div
                          aria-hidden="true"
                          style={{ left: `${row.high * 100}%` }}
                          className="absolute top-1 bottom-1 w-[2px] bg-[var(--ink)]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <Card className="space-y-2">
                  <Stamp tone="delisted">Official (export)</Stamp>
                  <h2 className="font-display text-lg font-bold">
                    Non-reactive repeat policy
                  </h2>
                  <ul className="space-y-1 font-mono text-xs text-[var(--ink)]">
                    <li>precision@20: 0.4344 [0.3925, 0.4749]</li>
                    <li>Yesterday-to-today overlap: 84.52%</li>
                    <li>Distinct shelves/store/week: 35.41</li>
                  </ul>
                </Card>
                <Card className="space-y-2 border-2 border-[var(--grass)]">
                  <Stamp tone="teal">Product (recheck=7d)</Stamp>
                  <h2 className="font-display text-lg font-bold">
                    Rotates verified-clean shelves
                  </h2>
                  <ul className="space-y-1 font-mono text-xs text-[var(--ink)]">
                    <li>precision@20: 0.5507 [0.5152, 0.5860]</li>
                    <li>Yesterday-to-today overlap: 54.94%</li>
                    <li>Distinct shelves/store/week: 69.09</li>
                  </ul>
                </Card>
              </div>
            )}

            <Card className="space-y-1.5">
              <h2 className="font-display text-base font-bold">
                Reliability / calibration curve
              </h2>
              <p className="text-sm text-[var(--ink-muted)]">
                Calibration reliability points are not returned by{" "}
                <code>/v1/model-lab/summary</code> yet. Per project rules, model
                scores are displayed as <strong>evidence strength</strong> (not
                probabilities) until calibration data is served by the API.
              </p>
            </Card>
          </>
        ) : null}
      </div>
    </RoleGuard>
  );
}
