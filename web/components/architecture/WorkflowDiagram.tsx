"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Card } from "@/components/ui";
import type { PipelineStage } from "@/lib/architectureData";

interface WorkflowDiagramProps {
  stages: PipelineStage[];
  presenterMode: boolean;
}

export function WorkflowDiagram({
  stages,
  presenterMode,
}: WorkflowDiagramProps) {
  const [selectedId, setSelectedId] = useState<string>(stages[0]?.id ?? "");
  const activeStage = stages.find((s) => s.id === selectedId) ?? stages[0];

  if (!activeStage) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="End-to-end pipeline stages"
        className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7"
      >
        {stages.map((stage, idx) => {
          const isSelected = stage.id === activeStage.id;
          return (
            <div key={stage.id} className="relative flex min-w-0 items-stretch">
              <button
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`pipeline-node-${stage.id}`}
                onClick={() => setSelectedId(stage.id)}
                className={`flex w-full min-w-0 flex-col justify-between rounded-xl border p-3 text-left transition-transform duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                  isSelected
                    ? "border-[var(--tomato)] bg-[var(--bg-paper-warm)] shadow-xs"
                    : "border-[var(--border-sand)] bg-[var(--bg-surface)] hover:-translate-y-0.5 hover:bg-[var(--bg-paper)]"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--tomato)]">
                      {stage.zone}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                      0{stage.order}
                    </span>
                  </div>
                  <p className="font-display text-sm font-bold leading-snug text-[var(--ink)]">
                    {stage.label.replace(/^\d+\.\s*/, "")}
                  </p>
                </div>
                <p className="mt-2 font-mono text-[11px] leading-snug text-[var(--ink-muted)]">
                  {stage.shortSubtitle}
                </p>
              </button>

              {idx < stages.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none hidden xl:flex items-center pl-0.5 text-[var(--ink-muted)]"
                >
                  <svg
                    viewBox="0 0 12 12"
                    className="h-3 w-3 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 2.5L8 6l-4 3.5" />
                  </svg>
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Stage Detail Inspector */}
      <div role="tabpanel" data-testid="stage-inspector">
        <Card className="border-[var(--border-sand)] bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
            <div className="min-w-0">
              <span className="font-mono text-xs font-bold uppercase text-[var(--tomato)]">
                STAGE 0{activeStage.order} · {activeStage.zone}
              </span>
              <h3 className="mt-0.5 font-display text-xl font-extrabold text-[var(--ink)]">
                {activeStage.label}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeStage.metrics.map((m) => (
                <span
                  key={m.label}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-sand)] bg-[var(--bg-paper)] px-2.5 py-1 font-mono text-xs"
                >
                  <span className="text-[var(--ink-muted)]">{m.label}:</span>
                  <strong className="text-[var(--ink)]">{m.value}</strong>
                  <span className="text-[10px] font-bold text-[var(--teal)]">
                    [{m.tag}]
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <div>
                <h4 className="font-mono text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                  What happens inside
                </h4>
                <ul className="mt-1.5 list-disc space-y-1.5 pl-5 text-sm text-[var(--ink)]">
                  {activeStage.whatHappensInside.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-lg border border-[var(--teal)] bg-[var(--teal-soft)] p-3">
                <p className="font-mono text-[11px] font-bold uppercase text-[var(--ink)]">
                  Guarantee / Invariant
                </p>
                <p className="mt-1 text-sm font-medium text-[var(--ink)]">
                  {activeStage.keyInvariant}
                </p>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-5">
              <div>
                <h4 className="font-mono text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                  Files involved
                </h4>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {activeStage.files.map((filePath) => (
                    <li
                      key={filePath}
                      className="max-w-full break-all rounded border border-[var(--border-sand)] bg-[var(--bg-paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink)]"
                    >
                      {filePath}
                    </li>
                  ))}
                </ul>
              </div>

              <div
                className={`rounded-lg border p-3 ${
                  presenterMode
                    ? "border-[var(--sunflower-border)] bg-[var(--sunflower-soft)]"
                    : "border-[var(--border-sand)] bg-[var(--bg-paper)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase text-[var(--tomato)]">
                    &ldquo;Say this&rdquo; cue
                  </span>
                  {presenterMode ? (
                    <Badge kind="misplaced" label="Presenter spotlight" />
                  ) : null}
                </div>
                <p
                  className={`mt-1 font-medium text-[var(--ink)] ${
                    presenterMode ? "text-base" : "text-sm"
                  }`}
                >
                  &ldquo;{activeStage.pitchCue}&rdquo;
                </p>
              </div>

              {activeStage.proofRoute ? (
                <Link
                  href={activeStage.proofRoute}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--ink)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                >
                  {activeStage.proofLabel ?? "Jump to live view"} &rarr;
                </Link>
              ) : null}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
