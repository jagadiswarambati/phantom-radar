"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { WorkflowDiagram } from "@/components/architecture/WorkflowDiagram";
import { Badge, Button, Card } from "@/components/ui";
import {
  CV_GATE_FACTS,
  DATA_PACK_FACTS,
  DEV_SCORE_COMPARISON,
  HOW_IT_HAPPENS_STEPS,
  IMPACT_SUMMARY,
  INSIGHT_PILLARS,
  LIST_BEHAVIOUR_SUMMARY,
  PIPELINE_STAGES,
  PRESENTER_CHECKLIST,
  PROVENANCE_LABEL,
  REPO_MODULES,
  RUNTIME_PATHS,
  SECURITY_LAYERS,
  type RepoArea,
} from "@/lib/architectureData";

const SECTION_LINKS = [
  { id: "flow", label: "Flow Map" },
  { id: "how-it-happens", label: "How It Happens" },
  { id: "paths", label: "Two Paths" },
  { id: "pillars", label: "Pillars" },
  { id: "security", label: "Security & CI" },
  { id: "repo-map", label: "Repo Map" },
  { id: "checklist", label: "Checklist" },
] as const;

const REPO_FILTERS: ReadonlyArray<{ key: "all" | RepoArea; label: string }> = [
  { key: "all", label: "All" },
  { key: "engine", label: "engine" },
  { key: "cli", label: "cli" },
  { key: "app", label: "app" },
  { key: "web", label: "web" },
  { key: "scripts", label: "scripts" },
];

export function ArchitectureView() {
  const [presenterMode, setPresenterMode] = useState<boolean>(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [repoFilter, setRepoFilter] = useState<"all" | RepoArea>("all");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<string>("flow");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target.id) {
            setActiveSection(entry.target.id);
          }
        }
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    for (const sec of SECTION_LINKS) {
      const el = document.getElementById(sec.id);
      if (el) {
        observer.observe(el);
      }
    }
    return () => observer.disconnect();
  }, []);

  const currentTrace =
    HOW_IT_HAPPENS_STEPS[activeStepIdx] ?? HOW_IT_HAPPENS_STEPS[0]!;

  const filteredModules = useMemo(
    () =>
      repoFilter === "all"
        ? REPO_MODULES
        : REPO_MODULES.filter((m) => m.area === repoFilter),
    [repoFilter],
  );

  const coveredCount = checkedIds.length;
  const totalChecklist = PRESENTER_CHECKLIST.length;

  function toggleChecklist(id: string) {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      {/* Compact Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="max-w-full break-words rounded-md border border-[var(--teal)] bg-[var(--teal-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink)]">
              {PROVENANCE_LABEL}
            </span>
            <span
              data-testid="checklist-progress-pill"
              className="rounded-md border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink)]"
            >
              {coveredCount} / {totalChecklist} covered
            </span>
          </div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            System Architecture &amp; End-to-End Workflow
          </h1>
          <p className="max-w-3xl text-sm text-[var(--ink-muted)]">
            Interactive technical walkthrough grounded strictly in tracked
            modules, ADRs, and evaluation outputs across{" "}
            {DATA_PACK_FACTS.totalRows} R1 observations.
          </p>
        </div>

        <button
          type="button"
          data-testid="presenter-mode-toggle"
          aria-pressed={presenterMode}
          onClick={() => setPresenterMode((prev) => !prev)}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
            presenterMode
              ? "border-[var(--sunflower-border)] bg-[var(--sunflower)] text-[var(--accent-ink)]"
              : "border-[var(--ink)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
          }`}
        >
          <span>Presenter Mode: {presenterMode ? "ON" : "OFF"}</span>
        </button>
      </div>

      {/* Sticky Section-Jump Pill Bar */}
      <nav
        aria-label="Architecture sections"
        className="sticky top-[61px] lg:top-4 z-20 flex gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-sand)] bg-[var(--bg-surface)] p-1.5 shadow-xs"
      >
        {SECTION_LINKS.map((sec) => {
          const isActive = activeSection === sec.id;
          return (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              onClick={() => setActiveSection(sec.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                isActive
                  ? "bg-[var(--bg-paper-warm)] text-[var(--ink)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--ink)]"
              }`}
            >
              {sec.label}
            </a>
          );
        })}
      </nav>

      {/* Section 1: Interactive Workflow Map */}
      <section id="flow" className="scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold">
            1. End-to-End Pipeline Flow Map
          </h2>
          <span className="font-mono text-xs text-[var(--ink-muted)]">
            Click any stage node to inspect internals, invariants, and files
          </span>
        </div>
        <WorkflowDiagram
          stages={PIPELINE_STAGES}
          presenterMode={presenterMode}
        />
      </section>

      {/* Section 2: How It Happens (D-1 Causality Wall + 8-Step Single-SKU Stepper + Scores) */}
      <section id="how-it-happens" className="scroll-mt-20 space-y-4">
        <h2 className="font-display text-xl font-bold">
          2. How One Morning Decision Happens (Strict D&minus;1 Causality)
        </h2>

        {/* Causality Wall */}
        <div className="grid gap-3 md:grid-cols-2">
          <Card className="border-[var(--teal)] bg-[var(--teal-soft)] p-4">
            <p className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
              Allowed up to D &minus; 1 (&le; D &minus; 1)
            </p>
            <p className="mt-1 text-sm text-[var(--ink)]">
              Historical POS sales, carried-forward outage stock, peer-format
              rates, prior closed-day masks, 14d promo history, and master
              catalog attributes.
            </p>
          </Card>

          <Card className="border-[var(--tomato)] bg-[var(--tomato-soft)] p-4">
            <p className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
              Strictly Blocked (&ge; D)
            </p>
            <p className="mt-1 break-words text-sm text-[var(--ink)]">
              Day-D sales/stock scans, same-day promo look-ahead
              (use_target_day_promo=False), post-D inventory recoveries, and all
              12 test_hidden labels.
            </p>
          </Card>
        </div>

        {/* 8-Step Causal Stepper */}
        <div data-testid="trace-step-panel">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Causal decision steps"
              >
                {HOW_IT_HAPPENS_STEPS.map((st, idx) => (
                  <button
                    key={st.step}
                    type="button"
                    data-testid={`trace-step-btn-${st.step}`}
                    onClick={() => setActiveStepIdx(idx)}
                    aria-current={idx === activeStepIdx ? "step" : undefined}
                    className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border px-2.5 font-mono text-xs font-bold ${
                      idx === activeStepIdx
                        ? "border-[var(--tomato)] bg-[var(--tomato)] text-[var(--tomato-ink)]"
                        : "border-[var(--border-sand)] bg-[var(--bg-paper)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                    }`}
                  >
                    0{st.step}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={activeStepIdx <= 0}
                  onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={activeStepIdx >= HOW_IT_HAPPENS_STEPS.length - 1}
                  onClick={() =>
                    setActiveStepIdx((i) =>
                      Math.min(HOW_IT_HAPPENS_STEPS.length - 1, i + 1),
                    )
                  }
                >
                  Next
                </Button>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-[var(--ink)]">
                  Step 0{currentTrace.step}: {currentTrace.title}
                </h3>
                <span className="font-mono text-xs font-semibold text-[var(--tomato)]">
                  {currentTrace.module}
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
                  <p className="font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
                    Input (&le; {currentTrace.allowedUpTo})
                  </p>
                  <p className="mt-1 text-sm text-[var(--ink)]">
                    {currentTrace.input}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
                  <p className="font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
                    Transformation
                  </p>
                  <p className="mt-1 text-sm text-[var(--ink)]">
                    {currentTrace.transformation}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
                  <p className="font-mono text-[11px] font-bold uppercase text-[var(--ink-muted)]">
                    Output
                  </p>
                  <p className="mt-1 text-sm text-[var(--ink)]">
                    {currentTrace.output}
                  </p>
                </div>
              </div>

              <p className="font-mono text-xs text-[var(--ink-muted)]">
                Blocked: {currentTrace.blocked} · Invariant:{" "}
                {currentTrace.invariant}
              </p>
            </div>
          </Card>
        </div>

        {/* Horizontal Score Comparison */}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold">
                Measured Dev Score Comparison (dev labels, synthetic pack)
              </h3>
              <p className="text-xs text-[var(--ink-muted)]">
                1,183 scored dev store-days (13 stores &times; 91 days) ·{" "}
                {CV_GATE_FACTS.folds}
              </p>
            </div>
            <Badge kind="phantom" label="Delisted decoys: 5.20% -> 0.03%" />
          </div>

          <div className="mt-4 space-y-3">
            {DEV_SCORE_COMPARISON.map((row) => (
              <div key={row.id} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--ink)]">
                    {row.label}
                  </span>
                  <span className="font-mono text-[var(--ink)]">
                    p@20 <strong>{row.precisionAt20.toFixed(4)}</strong> · row
                    recall {row.rowRecall.toFixed(4)} · ep recall{" "}
                    {row.episodeRecall.toFixed(4)} · delisted{" "}
                    {(row.delistedShare * 100).toFixed(2)}%
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded bg-[var(--bg-paper-warm)]">
                  <div
                    className={`h-full ${
                      row.id === "engine"
                        ? "bg-[var(--tomato)]"
                        : row.id === "baseline"
                          ? "bg-[var(--sky)]"
                          : "bg-[var(--teal)]"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round(row.precisionAt20 * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 border-t border-[var(--border-subtle)] pt-3 text-xs sm:grid-cols-3">
            <div>
              <span className="font-mono uppercase text-[var(--ink-muted)]">
                Learned CV Gate (ADR 0008)
              </span>
              <p className="mt-0.5 font-mono font-semibold text-[var(--ink)]">
                {CV_GATE_FACTS.rulesPrecision} &rarr;{" "}
                {CV_GATE_FACTS.learnedPrecision} ({CV_GATE_FACTS.gain})
              </p>
              <p className="text-[var(--ink-muted)]">
                {CV_GATE_FACTS.formatDeltas}
              </p>
            </div>
            <div>
              <span className="font-mono uppercase text-[var(--ink-muted)]">
                Stretch Type Accuracy (Dev)
              </span>
              <p className="mt-0.5 font-mono font-semibold text-[var(--ink)]">
                {(CV_GATE_FACTS.devTypeAccuracy * 100).toFixed(2)}% overall
              </p>
              <p className="text-[var(--ink-muted)]">
                {CV_GATE_FACTS.devTypeBreakdown}
              </p>
            </div>
            <div>
              <span className="font-mono uppercase text-[var(--ink-muted)]">
                List Behaviour (Official vs Product)
              </span>
              <p className="mt-0.5 font-mono font-semibold text-[var(--ink)]">
                {LIST_BEHAVIOUR_SUMMARY.officialOverlap} &rarr;{" "}
                {LIST_BEHAVIOUR_SUMMARY.productPrecision}
              </p>
              <p className="text-[var(--ink-muted)]">
                {LIST_BEHAVIOUR_SUMMARY.productOverlap}
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* Section 3: Runtime Paths */}
      <section id="paths" className="scroll-mt-20 space-y-3">
        <h2 className="font-display text-xl font-bold">
          3. Execution Paths (Competition, Live App &amp; Demo Snapshot)
        </h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {RUNTIME_PATHS.map((path) => (
            <Card key={path.id} className="flex flex-col justify-between">
              <div className="space-y-2">
                <span className="font-mono text-[11px] font-bold uppercase text-[var(--tomato)]">
                  {path.badge}
                </span>
                <h3 className="font-display text-lg font-bold text-[var(--ink)]">
                  {path.title}
                </h3>
                <p className="break-all rounded border border-[var(--border-sand)] bg-[var(--bg-paper)] px-2.5 py-1 font-mono text-xs text-[var(--ink)]">
                  {path.entrypoint}
                </p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--ink-muted)]">
                  {path.howItWorks.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
              <div className="mt-4 border-t border-[var(--border-subtle)] pt-2.5 font-mono text-xs text-[var(--ink-muted)]">
                DB: {path.databaseRequired} · For: {path.audience}
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Section 4: Insight Pillars P1-P5 + Rupee Impact */}
      <section id="pillars" className="scroll-mt-20 space-y-4">
        <h2 className="font-display text-xl font-bold">
          4. Insight Pillars (P1&ndash;P5) &amp; Assumption-Tagged Rupee Impact
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {INSIGHT_PILLARS.map((pillar) => (
            <Card key={pillar.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                  {pillar.code} · {pillar.module}
                </span>
                <Badge kind="misplaced" label={pillar.honestyTag} />
              </div>
              <h3 className="mt-1.5 font-display text-lg font-bold text-[var(--ink)]">
                {pillar.title}
              </h3>
              <p className="mt-1 text-sm text-[var(--ink)]">{pillar.logic}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[var(--ink-muted)]">
                {pillar.inputs.map((inp) => (
                  <li key={inp}>{inp}</li>
                ))}
              </ul>
              <p className="mt-2.5 font-mono text-xs font-semibold text-[var(--teal)]">
                Output: {pillar.output}
              </p>
            </Card>
          ))}
        </div>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold">
              Annual Rupee-Impact Arithmetic (reports/impact.json)
            </h3>
            <span className="font-mono text-xs text-[var(--ink-muted)]">
              5,000 Monte-Carlo draws over ASSUMPTION bands only
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
              <p className="text-xs text-[var(--ink-muted)]">
                13 Dev Stores Net [DATA + ASSUMP.]
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[var(--tomato)]">
                {IMPACT_SUMMARY.devNetInr}
              </p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                p5..p95: {IMPACT_SUMMARY.devMonteCarloP5P95}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
              <p className="text-xs text-[var(--ink-muted)]">
                25 Stores Chain Net [ASSUMPTION]
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[var(--ink)]">
                INR 896,268/yr
              </p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                Gross {IMPACT_SUMMARY.chainGrossInr} &minus;{" "}
                {IMPACT_SUMMARY.chainCostInr}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
              <p className="text-xs text-[var(--ink-muted)]">
                Recoverable Time Saved [DATA]
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[var(--teal)]">
                14.89 days
              </p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                {IMPACT_SUMMARY.daysSavedPerEpisode}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3">
              <p className="text-xs text-[var(--ink-muted)]">
                Rate-Weighted Margin &amp; ROI
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[var(--ink)]">
                {IMPACT_SUMMARY.roiMultiple} ROI
              </p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                {IMPACT_SUMMARY.rateWeightedMarginInr}
              </p>
            </div>
          </div>
        </Card>
      </section>

      {/* Section 5: Security & CI Stack */}
      <section id="security" className="scroll-mt-20 space-y-3">
        <h2 className="font-display text-xl font-bold">
          5. Security &amp; Compliance Stack (Verified Phase A Controls)
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {SECURITY_LAYERS.map((sec) => (
            <Card key={sec.layer}>
              <p className="font-mono text-xs font-bold text-[var(--tomato)]">
                {sec.layer}
              </p>
              <h3 className="mt-1 font-display text-base font-bold text-[var(--ink)]">
                {sec.control}
              </h3>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {sec.detail}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {sec.files.map((f) => (
                  <span
                    key={f}
                    className="max-w-full break-all rounded border border-[var(--border-sand)] bg-[var(--bg-paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink)]"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Section 6: Filterable Repo Module Map */}
      <section id="repo-map" className="scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold">
            6. Repository Map (&ldquo;Where Is That Coded?&rdquo;)
          </h2>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter modules by area"
          >
            {REPO_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                data-testid={`repo-filter-${f.key}`}
                aria-pressed={repoFilter === f.key}
                onClick={() => setRepoFilter(f.key)}
                className={`min-h-[38px] rounded-lg border px-3 font-mono text-xs font-semibold ${
                  repoFilter === f.key
                    ? "border-[var(--tomato)] bg-[var(--tomato)] text-[var(--tomato-ink)]"
                    : "border-[var(--border-sand)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <Card className="overflow-x-auto p-0">
          <table
            data-testid="repo-map-table"
            className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm"
          >
            <thead>
              <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] font-mono text-xs font-bold uppercase text-[var(--ink)]">
                <th className="px-4 py-2.5">Area</th>
                <th className="px-4 py-2.5">Module Path</th>
                <th className="px-4 py-2.5">Responsibility</th>
              </tr>
            </thead>
            <tbody>
              {filteredModules.map((mod) => (
                <tr
                  key={mod.path}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="px-4 py-2 font-mono font-bold text-[var(--tomato)]">
                    {mod.area}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-[var(--ink)]">
                    {mod.path}
                  </td>
                  <td className="px-4 py-2 text-[var(--ink-muted)]">
                    {mod.responsibility}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      {/* Section 7: Presenter Checklist */}
      <section id="checklist" className="scroll-mt-20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold">
              7. Presenter Walkthrough Checklist (&ldquo;Don&apos;t Miss a
              Point&rdquo;)
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {coveredCount} / {totalChecklist} talking points covered in this
              session
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            disabled={coveredCount === 0}
            onClick={() => setCheckedIds([])}
          >
            Reset checklist
          </Button>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-paper-warm)]">
          <div
            className="h-full bg-[var(--teal)] transition-all duration-200 motion-reduce:transition-none"
            style={{
              width: `${Math.round((coveredCount / totalChecklist) * 100)}%`,
            }}
          />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {PRESENTER_CHECKLIST.map((item) => {
            const isChecked = checkedIds.includes(item.id);
            return (
              <Card
                key={item.id}
                className={`p-4 ${
                  isChecked
                    ? "border-[var(--teal)] bg-[var(--teal-soft)]"
                    : presenterMode
                      ? "border-[var(--sunflower-border)] bg-[var(--sunflower-soft)]"
                      : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleChecklist(item.id)}
                      className="mt-1 h-4 w-4 shrink-0 accent-[var(--tomato)]"
                    />
                    <span className="font-display text-sm font-bold text-[var(--ink)]">
                      {item.order}. {item.topic}
                    </span>
                  </label>
                  <Link
                    href={item.jumpHref}
                    className="shrink-0 font-mono text-xs font-semibold text-[var(--tomato)] underline underline-offset-4"
                  >
                    {item.jumpLabel} &rarr;
                  </Link>
                </div>

                <p
                  className={`mt-2 pl-6 ${
                    presenterMode
                      ? "text-sm font-medium text-[var(--ink)]"
                      : "text-xs text-[var(--ink-muted)]"
                  }`}
                >
                  &ldquo;{item.sayThis}&rdquo;
                </p>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
