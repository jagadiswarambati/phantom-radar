"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Spinner,
  Stamp,
} from "@/components/ui";
import { escapeCsvCell } from "@/lib/csv";
import {
  createDataSource,
  fetchStoreHealth,
  getDataMode,
  type StoreHealthResponse,
  type StoreSummary,
} from "@/lib/data";

export function StoreHealthView({
  initialStoreId,
}: {
  initialStoreId?: string;
}) {
  const ds = useMemo(() => createDataSource(), []);
  const isSnapshot = getDataMode() === "snapshot";

  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [storeId, setStoreId] = useState(initialStoreId ?? "");
  const [health, setHealth] = useState<StoreHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    ds.getStores()
      .then((res) => {
        if (!active) return;
        setStores(res.stores);
        if (!initialStoreId && res.stores[0]) {
          setStoreId(res.stores[0].store_id);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load stores.",
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [ds, initialStoreId]);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchStoreHealth(storeId);
        if (active) setHealth(res);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load store health.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [storeId]);

  const handleExportCsv = useCallback(() => {
    if (!health || health.weeks.length === 0) return;
    const header = [
      "store_id",
      "week_start",
      "phantom_rate_estimate",
      "ci_low",
      "ci_high",
      "trend_delta",
      "blind_spot_count",
    ].join(",");
    const rows = health.weeks.map((w) =>
      [
        w.store_id,
        w.week_start,
        w.phantom_rate_estimate.toFixed(4),
        w.phantom_rate_ci_low.toFixed(4),
        w.phantom_rate_ci_high.toFixed(4),
        w.trend_delta.toFixed(4),
        String(w.blind_spot_count),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `phantom-radar-health-${health.store_id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [health]);

  const latest = health?.weeks[health.weeks.length - 1] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Store Health {storeId ? `· ${storeId}` : ""}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Weekly phantom-rate estimates with uncertainty bands, cause mix, and
            digest summary.
          </p>
        </div>

        <div className="pr-no-print flex flex-wrap items-center gap-2">
          {isSnapshot ? <Stamp tone="teal">SYNTHETIC</Stamp> : null}
          <Stamp tone="sunflower">ESTIMATE</Stamp>
          <select
            aria-label="Select store for health view"
            value={storeId}
            onChange={(e) => setStoreId(e.target.value)}
            className="min-h-[44px] rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--ink)]"
          >
            {stores.map((s) => (
              <option key={s.store_id} value={s.store_id}>
                {s.store_id} — {s.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="secondary"
            onClick={handleExportCsv}
            disabled={!health || health.weeks.length === 0}
          >
            <Icon name="download" size={14} className="mr-1.5" />
            CSV
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => window.print()}
          >
            Print digest
          </Button>
        </div>
      </div>

      {loading ? <Spinner label="Loading weekly store health…" /> : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && (!health || health.weeks.length === 0) ? (
        <EmptyState
          title="No weekly health rows yet"
          description="Weekly store health estimates will populate after detection runs."
        />
      ) : null}

      {!loading && !error && health && latest ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                Phantom rate (ESTIMATE)
              </p>
              <p className="mt-1 font-display text-3xl font-extrabold text-[var(--tomato)]">
                {(latest.phantom_rate_estimate * 100).toFixed(1)}%
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                Band: {(latest.phantom_rate_ci_low * 100).toFixed(1)}% –{" "}
                {(latest.phantom_rate_ci_high * 100).toFixed(1)}%
              </p>
            </Card>
            <Card>
              <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                Week-on-week delta
              </p>
              <p className="mt-1 font-display text-3xl font-extrabold text-[var(--ink)]">
                {latest.trend_delta > 0 ? "+" : ""}
                {(latest.trend_delta * 100).toFixed(2)}%
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                week starting {latest.week_start}
              </p>
            </Card>
            <Card>
              <p className="font-mono text-xs uppercase text-[var(--ink-muted)]">
                Blind-spot count
              </p>
              <p className="mt-1 font-display text-3xl font-extrabold text-[var(--ink)]">
                {latest.blind_spot_count}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                SKUs needing cycle count
              </p>
            </Card>
          </div>

          <Card className="space-y-2">
            <h2 className="font-display text-lg font-bold">Weekly Digest</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--ink)]">
              {health.digest_lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </Card>

          <Banner tone="info">
            All phantom-rate figures include uncertainty bands and are labelled{" "}
            <strong>ESTIMATE</strong>.
          </Banner>

          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[560px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] text-xs font-bold uppercase text-[var(--ink)]">
                  <th className="px-4 py-3">Week</th>
                  <th className="px-4 py-3">Rate (ESTIMATE)</th>
                  <th className="px-4 py-3">Uncertainty band</th>
                  <th className="px-4 py-3">Delta</th>
                  <th className="px-4 py-3">Blind spots</th>
                </tr>
              </thead>
              <tbody>
                {health.weeks.map((w) => (
                  <tr
                    key={w.health_id}
                    className="border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="px-4 py-3 font-mono font-semibold">
                      {w.week_start}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-[var(--tomato)]">
                      {(w.phantom_rate_estimate * 100).toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      [{(w.phantom_rate_ci_low * 100).toFixed(2)}%,{" "}
                      {(w.phantom_rate_ci_high * 100).toFixed(2)}%]
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {w.trend_delta > 0 ? "+" : ""}
                      {(w.trend_delta * 100).toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {w.blind_spot_count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      ) : null}
    </div>
  );
}
