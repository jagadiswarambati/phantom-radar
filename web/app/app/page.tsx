"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShellContext } from "@/components/shell/ShellContext";
import { Badge, Card, EmptyState, ErrorState, Spinner } from "@/components/ui";
import { escapeCsvCell } from "@/lib/csv";
import {
  createDataSource,
  type DailyListResponse,
  type StoreSummary,
} from "@/lib/data";
import { formatReasonDisplay } from "@/lib/reasonDisplay";

export default function AppListPage() {
  const router = useRouter();
  const ds = useMemo(() => createDataSource(), []);
  const { registerStoreControl, registerDateControl, registerExportCsv } =
    useShellContext();
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [selectedStore, setSelectedStore] = useState<string>("");
  const [dates, setDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [listData, setListData] = useState<DailyListResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadStores() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getStores();
        if (!active) {
          return;
        }
        setStores(res.stores);
        let chosenStore = res.stores[0]?.store_id ?? "";
        for (const candidate of res.stores.slice(0, 30)) {
          try {
            const datesRes = await ds.getDates(candidate.store_id);
            if (datesRes.dates.length > 0) {
              chosenStore = candidate.store_id;
              break;
            }
          } catch {
            // Try next store
          }
        }
        setSelectedStore(chosenStore);
        if (!chosenStore) {
          setLoading(false);
        }
      } catch (err) {
        if (!active) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load store list.",
        );
        setLoading(false);
      }
    }
    void loadStores();
    return () => {
      active = false;
    };
  }, [ds]);

  useEffect(() => {
    if (!selectedStore) {
      return;
    }
    let active = true;
    async function loadDates() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getDates(selectedStore);
        if (!active) {
          return;
        }
        setDates(res.dates);
        const firstDate = res.dates[0] ?? "";
        setSelectedDate(firstDate);
        if (!firstDate) {
          setListData(null);
          setLoading(false);
        }
      } catch (err) {
        if (!active) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load store dates.",
        );
        setListData(null);
        setLoading(false);
      }
    }
    void loadDates();
    return () => {
      active = false;
    };
  }, [ds, selectedStore]);

  useEffect(() => {
    if (!selectedStore || !selectedDate) {
      return;
    }
    let active = true;
    async function loadDailyList() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getList(selectedStore, selectedDate);
        if (!active) {
          return;
        }
        setListData(res);
      } catch (err) {
        if (!active) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load daily list.",
        );
        setListData(null);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void loadDailyList();
    return () => {
      active = false;
    };
  }, [ds, selectedStore, selectedDate]);

  const counts = useMemo(() => {
    const items = listData?.items ?? [];
    return {
      phantom: items.filter((i) => i.predicted_type === "phantom").length,
      misplaced: items.filter((i) => i.predicted_type === "misplaced").length,
      delisted: items.filter((i) => i.predicted_type === "delisted").length,
    };
  }, [listData]);

  const handleExportCsv = useCallback(() => {
    if (!listData || listData.items.length === 0) {
      return;
    }
    const header = [
      "date",
      "store_id",
      "rank",
      "sku_id",
      "sku_name",
      "predicted_type",
      "confidence",
      "reason",
    ].join(",");
    const rows = listData.items.map((item) =>
      [
        listData.date,
        listData.store_id,
        String(item.rank),
        item.sku_id,
        item.sku_name,
        item.predicted_type,
        item.confidence.toFixed(4),
        item.reason,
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
    a.download = `phantom-radar-${listData.store_id}-${listData.date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [listData]);

  useEffect(() => {
    if (stores.length === 0) {
      registerStoreControl(null);
      return;
    }
    registerStoreControl({
      stores,
      selectedStore,
      onSelectStore: setSelectedStore,
    });
    return () => registerStoreControl(null);
  }, [registerStoreControl, selectedStore, stores]);

  useEffect(() => {
    if (dates.length === 0) {
      registerDateControl(null);
      return;
    }
    registerDateControl({
      dates,
      selectedDate,
      onSelectDate: setSelectedDate,
    });
    return () => registerDateControl(null);
  }, [dates, registerDateControl, selectedDate]);

  useEffect(() => {
    registerExportCsv(
      listData && listData.items.length > 0 ? handleExportCsv : null,
    );
    return () => registerExportCsv(null);
  }, [handleExportCsv, listData, registerExportCsv]);

  const activeStoreMeta = stores.find((s) => s.store_id === selectedStore);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Today&apos;s 20 Shelf Checks
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Click any flagged row to inspect 60-day sales vs system stock and
            plain-English evidence.
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          <div className="min-w-0 flex-1 sm:w-auto sm:flex-none">
            <label
              htmlFor="store-select"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
            >
              Store
            </label>
            <select
              id="store-select"
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="mt-1 min-h-[44px] w-full max-w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-medium text-[var(--ink)] sm:w-auto"
            >
              {stores.map((s) => (
                <option key={s.store_id} value={s.store_id}>
                  {s.store_id} — {s.name} ({s.store_format}
                  {s.city ? `, ${s.city}` : ""})
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label
              htmlFor="date-select"
              className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]"
            >
              Date
            </label>
            <select
              id="date-select"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="mt-1 min-h-[44px] rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--ink)]"
            >
              {dates.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {activeStoreMeta ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge kind="phantom" label={`phantom: ${counts.phantom}`} />
          <Badge
            kind="misplaced"
            label={`misplaced (hypothesis): ${counts.misplaced}`}
          />
          <Badge kind="delisted" label={`delisted: ${counts.delisted}`} />
          <span className="ml-auto font-mono text-[var(--ink-muted)]">
            {activeStoreMeta.store_format}
            {activeStoreMeta.city ? ` · ${activeStoreMeta.city}` : ""}
            {activeStoreMeta.state ? `, ${activeStoreMeta.state}` : ""}
            {activeStoreMeta.label_split
              ? ` · split=${activeStoreMeta.label_split}`
              : ""}
          </span>
        </div>
      ) : null}

      {loading ? <Spinner label="Loading Today's 20 list..." /> : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && (!listData || listData.items.length === 0) ? (
        <EmptyState
          title="No predictions for this store and date"
          description="This store has no prediction rows in R1_predictions_dev.csv / submission/R1_predictions.csv. Pick a real STR-* store or run `make submit`."
        />
      ) : null}

      {!loading && !error && listData && listData.items.length > 0 ? (
        <>
          <div
            className="space-y-3 md:hidden"
            aria-label="Today's 20 mobile cards"
          >
            {listData.items.map((item) => {
              const detailHref = `/app/sku?store=${encodeURIComponent(listData.store_id)}&sku=${encodeURIComponent(item.sku_id)}&date=${encodeURIComponent(listData.date)}`;
              const { mainText, evidenceStrength } = formatReasonDisplay(
                item.reason,
              );
              return (
                <Card key={`m-${item.sku_id}`} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-bold text-[var(--tomato)]">
                        #{item.rank}
                      </span>{" "}
                      <Link
                        href={detailHref}
                        transitionTypes={["nav-forward"]}
                        className="font-semibold text-[var(--ink)] underline decoration-[var(--border-sand)] underline-offset-4"
                      >
                        {item.sku_name}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs text-[var(--ink-muted)]">
                        {item.sku_id}
                        {item.category ? ` · ${item.category}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold">
                      {(item.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge kind={item.predicted_type || "unclassified"} />
                    {evidenceStrength ? (
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {evidenceStrength}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--ink)]">
                    {mainText}
                  </p>
                </Card>
              );
            })}
          </div>

          <Card className="hidden overflow-x-auto p-0 md:block">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Ranked top 20 SKU shelf checks for {listData.store_id} on{" "}
                {listData.date}
              </caption>
              <thead>
                <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] text-xs font-bold uppercase tracking-wide text-[var(--ink)]">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 bg-[var(--bg-paper-warm)] px-4 py-3"
                  >
                    Rank
                  </th>
                  <th scope="col" className="px-4 py-3">
                    SKU &amp; Product
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Type
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Confidence
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {listData.items.map((item) => {
                  const detailHref = `/app/sku?store=${encodeURIComponent(listData.store_id)}&sku=${encodeURIComponent(item.sku_id)}&date=${encodeURIComponent(listData.date)}`;
                  const { mainText, evidenceStrength } = formatReasonDisplay(
                    item.reason,
                  );
                  return (
                    <tr
                      key={item.sku_id}
                      onClick={() => router.push(detailHref)}
                      className="cursor-pointer border-b border-[var(--border-subtle)] transition-colors hover:bg-[var(--bg-surface-hover)] last:border-b-0"
                    >
                      <td className="sticky left-0 z-10 bg-[var(--bg-surface)] px-4 py-3 font-mono font-semibold text-[var(--ink)]">
                        #{item.rank}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={detailHref}
                          transitionTypes={["nav-forward"]}
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                          className="font-semibold text-[var(--ink)] underline decoration-[var(--border-sand)] underline-offset-4 hover:decoration-[var(--tomato)]"
                        >
                          {item.sku_name}
                        </Link>
                        <div className="font-mono text-xs text-[var(--ink-muted)]">
                          {item.sku_id}
                          {item.category ? ` · ${item.category}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge kind={item.predicted_type || "unclassified"} />
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold">
                        {(item.confidence * 100).toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-[var(--ink)]">
                        <span>{mainText}</span>
                        {evidenceStrength ? (
                          <span className="ml-2 inline-block font-mono text-xs text-[var(--ink-muted)]">
                            · {evidenceStrength}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      ) : null}
    </div>
  );
}
