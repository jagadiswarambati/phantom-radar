"use client";

import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { createDataSource, type EvidenceResponse } from "@/lib/data";

const SIX_STEPS = [
  {
    step: "01",
    title: "Causal History Up To D-1",
    detail:
      "Reads daily units sold, end-of-day stock, promos, and store closures strictly prior to day D, forward-filling stock across feed outages.",
  },
  {
    step: "02",
    title: "Hierarchical Expected Demand",
    detail:
      "Shrinks thin store-SKU history toward peer stores in the same format with weekday factors, promo lift, and Negative Binomial dispersion.",
  },
  {
    step: "03",
    title: "Two-State Log-Odds Filter",
    detail:
      "Tracks shelf suspicion in log-odds space. Any positive sale or zero on-hand stock-out resets suspicion.",
  },
  {
    step: "04",
    title: "Evidence & Typology",
    detail:
      "Measures days silent, frozen stock runs, peer-store sales ratios, and separates active phantoms from misplaced hypotheses and chronic delisted items.",
  },
  {
    step: "05",
    title: "Decoy Demotion & Re-Ranker",
    detail:
      "Demotes delisted decoys behind active candidates and applies deterministic LightGBM + Platt calibration trained only on dev stores.",
  },
  {
    step: "06",
    title: "Template Reasons & Top-20 Cap",
    detail:
      "Renders plain-English reasons strictly from measured evidence templates and enforces the 20-SKU daily store budget.",
  },
];

export default function AboutEvidencePage() {
  const ds = useMemo(() => createDataSource(), []);
  const [evidence, setEvidence] = useState<EvidenceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadEv() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getEvidence();
        if (active) {
          setEvidence(res);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load evidence.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void loadEv();
    return () => {
      active = false;
    };
  }, [ds]);

  const report = evidence?.report ?? {};
  const primaryScore =
    typeof report.primary_score === "number" ? report.primary_score : null;
  const ceilingScore =
    typeof report.ceiling_precision_at_20 === "number"
      ? report.ceiling_precision_at_20
      : null;
  const rowRecall =
    typeof report.row_recall === "number" ? report.row_recall : null;
  const episodeRecall =
    typeof report.episode_recall === "number" ? report.episode_recall : null;
  const delistedShare =
    typeof report.share_of_flags_on_delisted_decoys === "number"
      ? report.share_of_flags_on_delisted_decoys
      : null;

  return (
    <AppShell activePath="/app/about">
      <div>
        <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
          How Phantom Radar Works &amp; Measured Evidence
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Plain-language methodology, measured evaluation outputs, and honest
          system limits.
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SIX_STEPS.map((s) => (
          <Card key={s.step}>
            <p className="font-mono text-xs font-semibold text-[var(--tomato)]">
              STEP {s.step}
            </p>
            <h2 className="mt-1 font-display text-base font-bold">{s.title}</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">{s.detail}</p>
          </Card>
        ))}
      </section>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">
            Measured Dev Score (dev labels, synthetic pack)
          </h2>
          <span className="rounded-md border border-[var(--teal)] bg-[var(--teal-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink)]">
            dev labels, synthetic pack
          </span>
        </div>

        {loading ? (
          <div className="mt-4">
            <Spinner label="Loading evaluation report..." />
          </div>
        ) : error ? (
          <div className="mt-4">
            <ErrorState message={error} />
          </div>
        ) : evidence === null ? (
          <div className="mt-4">
            <EmptyState
              title="No evaluation JSON found"
              description="Run evaluate.py on reports/R1_predictions_dev.csv locally to populate reports/r1_dev_score.json."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
                <p className="text-xs text-[var(--ink-muted)]">precision@20</p>
                <p className="font-mono text-xl font-bold text-[var(--tomato)]">
                  {primaryScore !== null ? primaryScore.toFixed(4) : "N/A"}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-sand)] p-3">
                <p className="text-xs text-[var(--ink-muted)]">
                  Oracle ceiling@20
                </p>
                <p className="font-mono text-xl font-bold">
                  {ceilingScore !== null ? ceilingScore.toFixed(4) : "N/A"}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-sand)] p-3">
                <p className="text-xs text-[var(--ink-muted)]">Row recall</p>
                <p className="font-mono text-xl font-bold">
                  {rowRecall !== null ? rowRecall.toFixed(4) : "N/A"}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-sand)] p-3">
                <p className="text-xs text-[var(--ink-muted)]">
                  Episode recall
                </p>
                <p className="font-mono text-xl font-bold">
                  {episodeRecall !== null ? episodeRecall.toFixed(4) : "N/A"}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-sand)] p-3">
                <p className="text-xs text-[var(--ink-muted)]">
                  Delisted share
                </p>
                <p className="font-mono text-xl font-bold">
                  {delistedShare !== null ? delistedShare.toFixed(4) : "N/A"}
                </p>
              </div>
            </div>
            <p className="font-mono text-xs text-[var(--ink-muted)]">
              Report timestamp: {evidence.file_date} · Command: uv run python -m
              cli.backtest (dev labels, synthetic pack)
            </p>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-lg font-bold">Honest Limits</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[var(--ink-muted)]">
          <li>
            <strong className="text-[var(--ink)]">Synthetic dev labels:</strong>{" "}
            All reported precision/recall scores come from the public 13-store{" "}
            <code>dev_labelled</code> subset; the 12 <code>test_hidden</code>{" "}
            stores have hidden labels and are never estimated.
          </li>
          <li>
            <strong className="text-[var(--ink)]">
              Misplaced is a hypothesis:
            </strong>{" "}
            No shelf-camera, planogram, or RFID sensors exist; misplaced alerts
            rely on sibling-SKU sales uplift and statistical shape.
          </li>
          <li>
            <strong className="text-[var(--ink)]">Store scope:</strong> In Phase
            A (SQLite), store access isolation is enforced by server-side{" "}
            <code>Scope</code> derived from the database session.
          </li>
        </ul>
      </Card>
    </AppShell>
  );
}
