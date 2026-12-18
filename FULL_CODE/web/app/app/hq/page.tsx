"use client";

import { useEffect, useState } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Spinner,
  Stamp,
} from "@/components/ui";
import {
  fetchSystemicQueue,
  getDataMode,
  type SystemicIssueItem,
} from "@/lib/data";
import { HQ_ROLES } from "@/lib/roles";

export default function HqQueuePage() {
  const isSnapshot = getDataMode() === "snapshot";
  const [items, setItems] = useState<SystemicIssueItem[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchSystemicQueue()
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load systemic HQ queue.",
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

  return (
    <RoleGuard allowedRoles={HQ_ROLES} title="HQ queue restricted">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
              HQ Systemic Queue
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Chain-wide silences routed away from store morning walks.
              Read-only status (the API does not expose a status mutation
              endpoint).
            </p>
          </div>
          <div className="pr-no-print flex items-center gap-2">
            {isSnapshot ? <Stamp tone="teal">SYNTHETIC</Stamp> : null}
            <Button
              type="button"
              variant="secondary"
              onClick={() => window.print()}
            >
              Print queue
            </Button>
          </div>
        </div>

        <Banner tone="info">
          Combined lost units are model-derived <strong>ESTIMATE</strong>{" "}
          figures from daily pre-onset sales rates.
        </Banner>

        {loading ? <Spinner label="Loading systemic issues…" /> : null}
        {error ? <ErrorState message={error} /> : null}

        {!loading && !error && items.length === 0 ? (
          <EmptyState
            title="No chain-wide systemic issues"
            description="No SKU met the simultaneous multi-store silence threshold."
          />
        ) : null}

        <div className="space-y-3">
          {items.map((issue) => {
            const isOpen = Boolean(expanded[issue.issue_id]);
            return (
              <Card key={issue.issue_id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-extrabold text-[var(--ink)]">
                        {issue.sku_id}
                      </span>
                      <Stamp tone="sunflower">
                        {issue.affected_store_count} stores affected
                      </Stamp>
                      {issue.onset_date ? (
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          onset {issue.onset_date}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm text-[var(--ink)]">{issue.summary}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-xs text-[var(--ink-muted)]">
                      Combined lost units (ESTIMATE)
                    </p>
                    <p className="font-mono text-xl font-extrabold text-[var(--tomato)]">
                      ~{issue.estimated_lost_units.toFixed(1)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                  <span className="font-mono text-[var(--ink-muted)]">
                    Issue date: {issue.issue_date} · status: read-only
                  </span>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpanded((prev) => ({
                        ...prev,
                        [issue.issue_id]: !isOpen,
                      }))
                    }
                    className="pr-no-print font-semibold text-[var(--tomato)] underline underline-offset-4"
                  >
                    {isOpen
                      ? "Hide store list"
                      : `Show ${issue.affected_store_ids.length} stores`}
                  </button>
                </div>

                {isOpen ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {issue.affected_store_ids.map((sid) => (
                      <span
                        key={sid}
                        className="rounded border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--ink)]"
                      >
                        {sid}
                      </span>
                    ))}
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      </div>
    </RoleGuard>
  );
}
