"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { CountUp } from "@/components/interact";
import { createDataSource, type EvidenceResponse } from "@/lib/data";

export function LandingEvidenceCard() {
  const ds = useMemo(() => createDataSource(), []);
  const [evidence, setEvidence] = useState<EvidenceResponse | null>(null);

  useEffect(() => {
    let active = true;
    async function loadEvidence() {
      try {
        const res = await ds.getEvidence();
        if (active && res) {
          setEvidence(res);
        }
      } catch {
        // Leave null when report is absent or API requires sign-in.
      }
    }
    void loadEvidence();
    return () => {
      active = false;
    };
  }, [ds]);

  const report = evidence?.report ?? {};
  const precision =
    typeof report.primary_score === "number" ? report.primary_score : null;
  const ceiling =
    typeof report.ceiling_precision_at_20 === "number"
      ? report.ceiling_precision_at_20
      : null;
  const recall =
    typeof report.row_recall === "number" ? report.row_recall : null;
  const episodeRecall =
    typeof report.episode_recall === "number" ? report.episode_recall : null;

  return (
    <Card className="bg-[var(--bg-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Measured benchmark · dev labels, synthetic pack
        </p>
        <Link
          href="/app/about"
          className="text-xs font-semibold text-[var(--tomato)] underline underline-offset-4"
        >
          Full methodology &amp; limits &rarr;
        </Link>
      </div>

      {precision !== null ? (
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
            <dt className="text-xs text-[var(--ink-muted)]">precision@20</dt>
            <dd className="mt-0.5 font-mono text-2xl font-bold text-[var(--tomato)]">
              <CountUp value={precision} decimals={4} />
            </dd>
          </div>
          <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
            <dt className="text-xs text-[var(--ink-muted)]">
              Oracle ceiling@20
            </dt>
            <dd className="mt-0.5 font-mono text-2xl font-bold text-[var(--ink)]">
              {ceiling !== null ? (
                <CountUp value={ceiling} decimals={4} />
              ) : (
                "N/A"
              )}
            </dd>
          </div>
          <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
            <dt className="text-xs text-[var(--ink-muted)]">Row recall</dt>
            <dd className="mt-0.5 font-mono text-2xl font-bold text-[var(--ink)]">
              {recall !== null ? (
                <CountUp value={recall} decimals={4} />
              ) : (
                "N/A"
              )}
            </dd>
          </div>
          <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
            <dt className="text-xs text-[var(--ink-muted)]">Episode recall</dt>
            <dd className="mt-0.5 font-mono text-2xl font-bold text-[var(--ink)]">
              {episodeRecall !== null ? (
                <CountUp value={episodeRecall} decimals={4} />
              ) : (
                "N/A"
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-[var(--ink-muted)]">
          Sign in or run in demo snapshot mode to inspect measured dev scores
          from the evaluation harness. No placeholder figures are ever shown.
        </p>
      )}
    </Card>
  );
}
