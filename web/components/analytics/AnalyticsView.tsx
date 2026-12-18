"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { StoreComparisonChart } from "@/components/analytics/StoreComparisonChart";
import { StoreDrilldownChart } from "@/components/analytics/StoreDrilldownChart";
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Spinner,
} from "@/components/ui";
import { buildStoresOverviewCsv } from "@/lib/csv";
import {
  createDataSource,
  type AnalyticsOverviewResponse,
  type ChainAnalyticsResponse,
  type StoreAnalyticsResponse,
  type StoreOverviewRow,
} from "@/lib/data";

type FlagTypeFilter = "all" | "phantom" | "misplaced" | "delisted";
type WindowOption = "default" | "7" | "14" | "30" | "60" | "90";
type SortKey =
  | "store_id"
  | "units_sold_total"
  | "flagged_total"
  | "phantom"
  | "misplaced"
  | "delisted"
  | "flags_per_1000_units"
  | "dev_hit_rate";

interface AnalyticsViewProps {
  initialStoreId?: string;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split("-").map(Number);
  const dt = new Date(
    Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1),
  );
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function computeWindowRange(
  windowOpt: WindowOption,
  minIso: string,
  maxIso: string,
): { from: string; to: string } | undefined {
  if (windowOpt === "default" || !minIso || !maxIso) {
    return undefined;
  }
  const days = Number(windowOpt);
  const candidateFrom = shiftIsoDate(maxIso, -(days - 1));
  return {
    from: candidateFrom < minIso ? minIso : candidateFrom,
    to: maxIso,
  };
}

export function AnalyticsView({ initialStoreId = "" }: AnalyticsViewProps) {
  const ds = useMemo(() => createDataSource(), []);
  const [windowOption, setWindowOption] = useState<WindowOption>("default");
  const [bounds, setBounds] = useState<{ min: string; max: string } | null>(
    null,
  );
  const [formatFilter, setFormatFilter] = useState<string>("all");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [flagTypeFilter, setFlagTypeFilter] = useState<FlagTypeFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("phantom");
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const [overview, setOverview] = useState<AnalyticsOverviewResponse | null>(
    null,
  );
  const [chain, setChain] = useState<ChainAnalyticsResponse | null>(null);
  const [selectedStoreId, setSelectedStoreId] =
    useState<string>(initialStoreId);
  const [storeAnalytics, setStoreAnalytics] =
    useState<StoreAnalyticsResponse | null>(null);

  const [loadingOverview, setLoadingOverview] = useState<boolean>(true);
  const [loadingStore, setLoadingStore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [storeError, setStoreError] = useState<string | null>(null);

  const dateRange = useMemo(
    () =>
      bounds
        ? computeWindowRange(windowOption, bounds.min, bounds.max)
        : undefined,
    [windowOption, bounds],
  );

  useEffect(() => {
    let active = true;
    async function loadTopLevel() {
      setLoadingOverview(true);
      setError(null);
      try {
        const [ov, ch] = await Promise.all([
          ds.getAnalyticsOverview(dateRange?.from, dateRange?.to),
          ds.getAnalyticsChain(dateRange?.to),
        ]);
        if (!active) {
          return;
        }
        setOverview(ov);
        setChain(ch);
        setBounds((prev) =>
          prev &&
          prev.min === ov.available_min_date &&
          prev.max === ov.available_max_date
            ? prev
            : { min: ov.available_min_date, max: ov.available_max_date },
        );
        if (ov.stores.length > 0) {
          setSelectedStoreId((prev) => {
            if (prev && ov.stores.some((s) => s.store_id === prev)) {
              return prev;
            }
            if (
              initialStoreId &&
              ov.stores.some((s) => s.store_id === initialStoreId)
            ) {
              return initialStoreId;
            }
            return ov.stores[0]?.store_id ?? "";
          });
        }
      } catch (err) {
        if (!active) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load analytics data.",
        );
      } finally {
        if (active) {
          setLoadingOverview(false);
        }
      }
    }
    void loadTopLevel();
    return () => {
      active = false;
    };
  }, [ds, dateRange, initialStoreId]);

  useEffect(() => {
    if (!selectedStoreId) {
      return;
    }
    let active = true;
    async function loadStoreDetail() {
      setLoadingStore(true);
      setStoreError(null);
      try {
        const res = await ds.getAnalyticsStore(
          selectedStoreId,
          dateRange?.from,
          dateRange?.to,
        );
        if (active) {
          setStoreAnalytics(res);
        }
      } catch (err) {
        if (active) {
          setStoreError(
            err instanceof Error
              ? err.message
              : "Failed to load store analytics breakdown.",
          );
          setStoreAnalytics(null);
        }
      } finally {
        if (active) {
          setLoadingStore(false);
        }
      }
    }
    void loadStoreDetail();
    return () => {
      active = false;
    };
  }, [ds, selectedStoreId, dateRange]);

  const formatOptions = useMemo(() => {
    const vals = new Set<string>();
    for (const s of overview?.stores ?? []) {
      if (s.store_format) {
        vals.add(s.store_format);
      }
    }
    return Array.from(vals).sort();
  }, [overview]);

  const regionOptions = useMemo(() => {
    const vals = new Set<string>();
    for (const s of overview?.stores ?? []) {
      if (s.region) {
        vals.add(s.region);
      }
    }
    return Array.from(vals).sort();
  }, [overview]);

  const filteredStores = useMemo(() => {
    const base = overview?.stores ?? [];
    return base.filter((row) => {
      if (formatFilter !== "all" && row.store_format !== formatFilter) {
        return false;
      }
      if (regionFilter !== "all" && row.region !== regionFilter) {
        return false;
      }
      if (flagTypeFilter === "phantom" && row.phantom <= 0) {
        return false;
      }
      if (flagTypeFilter === "misplaced" && row.misplaced <= 0) {
        return false;
      }
      if (flagTypeFilter === "delisted" && row.delisted <= 0) {
        return false;
      }
      return true;
    });
  }, [overview, formatFilter, regionFilter, flagTypeFilter]);

  const sortedStores = useMemo(() => {
    const list = [...filteredStores];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "store_id") {
        cmp = a.store_id.localeCompare(b.store_id);
      } else {
        const av = a[sortKey] ?? -1;
        const bv = b[sortKey] ?? -1;
        cmp = Number(av) - Number(bv);
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [filteredStores, sortKey, sortAsc]);

  const summaryMetrics = useMemo(() => {
    const count = filteredStores.length;
    if (count === 0) {
      return {
        totalUnits: 0,
        meanFlagsPerStore: 0,
        totalAlerts: 0,
        phantomAlerts: 0,
        misplacedAlerts: 0,
        delistedAlerts: 0,
        avgDevHitRate: null as number | null,
      };
    }
    const totalUnits = filteredStores.reduce(
      (acc, r) => acc + r.units_sold_total,
      0,
    );
    const phantomAlerts = filteredStores.reduce((acc, r) => acc + r.phantom, 0);
    const misplacedAlerts = filteredStores.reduce(
      (acc, r) => acc + r.misplaced,
      0,
    );
    const delistedAlerts = filteredStores.reduce(
      (acc, r) => acc + r.delisted,
      0,
    );
    const totalAlerts = filteredStores.reduce(
      (acc, r) => acc + r.flagged_total,
      0,
    );
    const devRows = filteredStores.filter(
      (r) =>
        r.label_split === "dev_labelled" &&
        r.dev_hit_rate !== null &&
        r.dev_hit_rate !== undefined,
    );
    const avgDevHitRate =
      devRows.length > 0
        ? devRows.reduce((acc, r) => acc + (r.dev_hit_rate ?? 0), 0) /
          devRows.length
        : null;
    return {
      totalUnits,
      meanFlagsPerStore: totalAlerts / count,
      totalAlerts,
      phantomAlerts,
      misplacedAlerts,
      delistedAlerts,
      avgDevHitRate,
    };
  }, [filteredStores]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === "store_id");
    }
  }

  function handleDownloadCsv() {
    const csvText = buildStoresOverviewCsv(sortedStores);
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `phantom-radar-store-analytics-${windowOption}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const visibleStoreAnalytics = selectedStoreId ? storeAnalytics : null;
  const drilldownDate =
    visibleStoreAnalytics?.daily[visibleStoreAnalytics.daily.length - 1]
      ?.date ??
    overview?.date_to ??
    "";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Store-by-Store Analytics
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Compare daily sales velocity, active phantom vs misplaced
            hypotheses, persistent SKUs, and possible chain-wide causes.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          disabled={sortedStores.length === 0}
          onClick={handleDownloadCsv}
        >
          Download CSV
        </Button>
      </div>

      {/* Filter bar */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0">
            <label
              htmlFor="analytics-window"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
            >
              Date window
            </label>
            <select
              id="analytics-window"
              value={windowOption}
              onChange={(e) => setWindowOption(e.target.value as WindowOption)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--ink)]"
            >
              <option value="default">Full window</option>
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
              <option value="60">Last 60 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="analytics-format"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
            >
              Store format
            </label>
            <select
              id="analytics-format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="all">All formats</option>
              {formatOptions.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="analytics-region"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
            >
              Region
            </label>
            <select
              id="analytics-region"
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="all">All regions</option>
              {regionOptions.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="analytics-flag-type"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
            >
              Flag type
            </label>
            <select
              id="analytics-flag-type"
              value={flagTypeFilter}
              onChange={(e) =>
                setFlagTypeFilter(e.target.value as FlagTypeFilter)
              }
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="all">All alert types</option>
              <option value="phantom">Stores with phantom alerts</option>
              <option value="misplaced">
                Stores with misplaced hypotheses
              </option>
              <option value="delisted">Stores with delisted decoys</option>
            </select>
          </div>
        </div>

        {overview ? (
          <p className="mt-2.5 font-mono text-xs text-[var(--ink-muted)]">
            Showing {overview.date_from} to {overview.date_to} (available{" "}
            {overview.available_min_date}..{overview.available_max_date} across{" "}
            {filteredStores.length} matching stores)
          </p>
        ) : null}
      </Card>

      {loadingOverview ? <Spinner label="Loading store analytics..." /> : null}
      {error ? (
        <ErrorState title="Analytics data unavailable" message={error} />
      ) : null}

      {!loadingOverview && !error && overview ? (
        <>
          {/* Row 1: 4 headline tiles */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Total units sold
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink)]">
                {summaryMetrics.totalUnits.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Cumulative POS units sold across selected stores and dates.
              </p>
            </Card>

            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Total alerts in window
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--tomato)]">
                {summaryMetrics.totalAlerts}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                {summaryMetrics.phantomAlerts} phantom ·{" "}
                {summaryMetrics.misplacedAlerts} misplaced ·{" "}
                {summaryMetrics.delistedAlerts} delisted
              </p>
            </Card>

            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Average list stability
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--ink)]">
                {(overview.avg_list_stability * 100).toFixed(1)}%
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Day-over-day Top-20 overlap across stores in window.
              </p>
            </Card>

            <Card>
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Dev label precision
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-[var(--teal)]">
                {summaryMetrics.avgDevHitRate !== null
                  ? `${(summaryMetrics.avgDevHitRate * 100).toFixed(1)}%`
                  : "Hidden"}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Measured on dev stores only (dev labels, synthetic pack).
              </p>
            </Card>
          </div>

          {/* Row 2: Store comparison horizontal stacked bar chart */}
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold">
                  Alert mix across stores
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Click any store bar to inspect its daily sales vs silent-run
                  timeline and persistent SKUs below.
                </p>
              </div>
              {selectedStoreId ? (
                <span className="font-mono text-xs font-semibold text-[var(--tomato)]">
                  Selected: {selectedStoreId}
                </span>
              ) : null}
            </div>

            {filteredStores.length > 0 ? (
              <StoreComparisonChart
                stores={filteredStores}
                selectedStoreId={selectedStoreId}
                onSelectStore={(sid) => setSelectedStoreId(sid)}
              />
            ) : (
              <EmptyState
                title="No stores match these filters"
                description="Reset the format, region, or flag-type filter above."
              />
            )}
          </Card>

          {/* Row 3: Sortable Store Comparison Table */}
          <Card className="overflow-x-auto p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-sand)] px-4 py-3">
              <h2 className="font-display text-base font-bold">
                Store metrics table
              </h2>
              <span className="font-mono text-xs text-[var(--ink-muted)]">
                Click any column header to sort · click row to drill down
              </span>
            </div>

            <table
              data-testid="analytics-stores-table"
              className="w-full min-w-[780px] border-collapse text-left text-xs sm:text-sm"
            >
              <caption className="sr-only">
                Sortable per-store sales velocity and phantom detection summary
              </caption>
              <thead>
                <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
                  {(
                    [
                      ["store_id", "Store"],
                      ["units_sold_total", "Units sold"],
                      ["flags_per_1000_units", "Flags / 1k units"],
                      ["phantom", "Phantom"],
                      ["misplaced", "Misplaced (hyp.)"],
                      ["delisted", "Delisted"],
                      ["flagged_total", "Total alerts"],
                      ["dev_hit_rate", "Dev hit rate"],
                    ] as Array<[SortKey, string]>
                  ).map(([key, label], idx) => (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={
                        sortKey === key
                          ? sortAsc
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className={`px-3 py-2.5 ${idx === 0 ? "sticky left-0 z-10 bg-[var(--bg-paper-warm)]" : ""}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(key)}
                        className="inline-flex min-h-[36px] items-center gap-1 font-bold hover:underline"
                      >
                        <span>{label}</span>
                        {sortKey === key ? (
                          <span aria-hidden="true">{sortAsc ? "▲" : "▼"}</span>
                        ) : null}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedStores.map((row: StoreOverviewRow) => {
                  const isSelected = row.store_id === selectedStoreId;
                  return (
                    <tr
                      key={row.store_id}
                      onClick={() => setSelectedStoreId(row.store_id)}
                      className={`cursor-pointer border-b border-[var(--border-subtle)] transition-colors hover:bg-[var(--bg-surface-hover)] last:border-b-0 ${
                        isSelected ? "bg-[var(--bg-paper)]" : ""
                      }`}
                    >
                      <td className="sticky left-0 z-10 bg-[var(--bg-surface)] px-3 py-2.5">
                        <div className="font-mono font-bold text-[var(--ink)]">
                          {row.store_id}
                        </div>
                        <div className="text-xs text-[var(--ink-muted)]">
                          {row.store_format}
                          {row.region ? ` · ${row.region}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {row.units_sold_total.toFixed(0)}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {row.flags_per_1000_units !== null &&
                        row.flags_per_1000_units !== undefined
                          ? row.flags_per_1000_units.toFixed(1)
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-[var(--tomato)]">
                        {row.phantom}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{row.misplaced}</td>
                      <td className="px-3 py-2.5 font-mono">{row.delisted}</td>
                      <td className="px-3 py-2.5 font-mono font-semibold">
                        {row.flagged_total}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {row.label_split === "dev_labelled" &&
                        row.dev_hit_rate !== null &&
                        row.dev_hit_rate !== undefined
                          ? `${(row.dev_hit_rate * 100).toFixed(1)}%`
                          : "Hidden"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* Row 4: Store Drill-Down */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold">
                  Store drill-down: {selectedStoreId || "None"}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Bars show daily alerts; line shows total store units sold so
                  silent runs and foot-traffic shifts stay easy to spot.
                </p>
              </div>
              {selectedStoreId ? (
                <Link
                  href={`/app/analytics/${encodeURIComponent(selectedStoreId)}`}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
                >
                  Open standalone store route &rarr;
                </Link>
              ) : null}
            </div>

            {loadingStore ? (
              <div className="mt-4">
                <Spinner label={`Loading ${selectedStoreId} series...`} />
              </div>
            ) : storeError ? (
              <div className="mt-4">
                <ErrorState message={storeError} />
              </div>
            ) : visibleStoreAnalytics ? (
              <div className="mt-4 space-y-5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge
                    kind={
                      visibleStoreAnalytics.label_split === "dev_labelled"
                        ? "none"
                        : "delisted"
                    }
                    label={
                      visibleStoreAnalytics.label_split === "dev_labelled"
                        ? `dev labels · hit rate ${
                            visibleStoreAnalytics.dev_hit_rate !== null &&
                            visibleStoreAnalytics.dev_hit_rate !== undefined
                              ? `${(visibleStoreAnalytics.dev_hit_rate * 100).toFixed(1)}%`
                              : "N/A"
                          } (synthetic pack)`
                        : "test_hidden · truth labels hidden"
                    }
                  />
                  <span className="rounded-md border border-[var(--border-sand)] bg-[var(--bg-paper)] px-2.5 py-1 font-mono text-[var(--ink-muted)]">
                    List stability:{" "}
                    {(visibleStoreAnalytics.list_stability * 100).toFixed(1)}% (
                    {visibleStoreAnalytics.daily.length} days)
                  </span>
                </div>

                {visibleStoreAnalytics.daily.length > 0 ? (
                  <StoreDrilldownChart
                    daily={visibleStoreAnalytics.daily}
                    storeId={visibleStoreAnalytics.store_id}
                  />
                ) : (
                  <EmptyState
                    title="No daily timeline points"
                    description="No observations or flags fell inside the selected window."
                  />
                )}

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-4">
                    <h3 className="font-display text-sm font-bold">
                      Top flagged categories
                    </h3>
                    {visibleStoreAnalytics.top_categories.length > 0 ? (
                      <ul className="mt-3 space-y-2 text-xs">
                        {visibleStoreAnalytics.top_categories.map((cat) => {
                          const maxCat = Math.max(
                            1,
                            visibleStoreAnalytics.top_categories[0]
                              ?.flagged_total ?? 1,
                          );
                          const pct = Math.round(
                            (cat.flagged_total / maxCat) * 100,
                          );
                          return (
                            <li key={cat.category} className="space-y-1">
                              <div className="flex justify-between font-mono">
                                <span className="font-semibold text-[var(--ink)]">
                                  {cat.category}
                                </span>
                                <span className="text-[var(--ink-muted)]">
                                  {cat.flagged_total} ({cat.phantom}p /{" "}
                                  {cat.misplaced}m / {cat.delisted}d)
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded bg-[var(--border-subtle)]">
                                <div
                                  className="h-full bg-[var(--tomato)]"
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-[var(--ink-muted)]">
                        No category alerts in window.
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-4">
                    <h3 className="font-display text-sm font-bold">
                      Most persistent flagged SKUs
                    </h3>
                    {visibleStoreAnalytics.persistent_skus.length > 0 ? (
                      <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
                        {visibleStoreAnalytics.persistent_skus
                          .slice(0, 6)
                          .map((sku) => {
                            const href = `/app/sku?store=${encodeURIComponent(visibleStoreAnalytics.store_id)}&sku=${encodeURIComponent(sku.sku_id)}&date=${encodeURIComponent(drilldownDate)}`;
                            return (
                              <li
                                key={sku.sku_id}
                                className="flex items-center justify-between gap-2 py-2"
                              >
                                <div className="min-w-0">
                                  <Link
                                    href={href}
                                    className="font-semibold text-[var(--ink)] underline decoration-[var(--border-sand)] underline-offset-4 hover:decoration-[var(--tomato)]"
                                  >
                                    {sku.sku_name}
                                  </Link>
                                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                                    {sku.sku_id}
                                    {sku.category ? ` · ${sku.category}` : ""} ·
                                    avg {(sku.mean_confidence * 100).toFixed(0)}
                                    %
                                  </p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <Badge kind={sku.latest_type || "phantom"} />
                                  <span className="font-mono font-bold">
                                    {sku.days_listed}d
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-[var(--ink-muted)]">
                        No persistent alerts in this store window.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </Card>

          {/* Row 5: Chain-Level Suspects */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold">
                  Chain-Level Suspects ({chain?.date ?? overview.date_to})
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  SKUs flagged simultaneously across multiple accessible stores
                  — treated strictly as a possible chain-level cause
                  (hypothesis).
                </p>
              </div>
              <Badge
                kind="misplaced"
                label="possible chain-level cause (hypothesis)"
              />
            </div>

            {chain && chain.multi_store_skus.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] text-xs font-bold uppercase text-[var(--ink)]">
                      <th className="px-3 py-2">SKU &amp; Product</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Stores flagged</th>
                      <th className="px-3 py-2">Mean score</th>
                      <th className="px-3 py-2">Hypothesis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chain.multi_store_skus.slice(0, 10).map((item) => (
                      <tr
                        key={item.sku_id}
                        className="border-b border-[var(--border-subtle)] last:border-b-0"
                      >
                        <td className="px-3 py-2">
                          <span className="font-semibold">{item.sku_name}</span>
                          <div className="font-mono text-xs text-[var(--ink-muted)]">
                            {item.sku_id}
                          </div>
                        </td>
                        <td className="px-3 py-2">{item.category ?? "—"}</td>
                        <td className="px-3 py-2 font-mono font-bold text-[var(--tomato)]">
                          {item.store_count}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {(item.mean_confidence * 100).toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-xs text-[var(--ink-muted)]">
                          {item.hypothesis_label}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-3">
                <Banner tone="info">
                  No multi-store simultaneous SKUs found within your current
                  store scope on {chain?.date ?? overview.date_to}.
                </Banner>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
