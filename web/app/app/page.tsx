"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Card, EmptyState, ErrorState, Spinner } from "@/components/ui";
import {
  createDataSource,
  type DailyListResponse,
  type StoreSummary,
} from "@/lib/data";

export default function AppListPage() {
  const router = useRouter();
  const ds = useMemo(() => createDataSource(), []);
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
        // Pick the first accessible store that actually has prediction dates if possible.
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

  const activeStoreMeta = stores.find((s) => s.store_id === selectedStore);

  return (
    <AppShell activePath="/app">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Today&apos;s 20 Shelf Checks
          </h1>
          <p className="mt-1 text-sm text-[#4A5568]">
            Click any flagged row to inspect 60-day sales vs system stock and
            plain-English evidence.
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-3 sm:w-auto">
          <div className="w-full sm:w-auto">
            <label
              htmlFor="store-select"
              className="block text-xs font-semibold uppercase tracking-wide text-[#4A5568]"
            >
              Store
            </label>
            <select
              id="store-select"
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="mt-1 min-h-[44px] w-full max-w-full rounded-lg border border-[#E2D2B5] bg-white px-3 py-2 text-sm font-medium text-[#1B2335] sm:w-auto"
            >
              {stores.map((s) => (
                <option key={s.store_id} value={s.store_id}>
                  {s.store_id} — {s.name} ({s.store_format}
                  {s.city ? `, ${s.city}` : ""})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="date-select"
              className="block text-xs font-semibold uppercase tracking-wide text-[#4A5568]"
            >
              Date
            </label>
            <select
              id="date-select"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="mt-1 min-h-[44px] rounded-lg border border-[#E2D2B5] bg-white px-3 py-2 font-mono text-sm text-[#1B2335]"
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
          <span className="ml-auto font-mono text-[#4A5568]">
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
              return (
                <Card key={`m-${item.sku_id}`} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-xs font-bold text-[#C93320]">
                        #{item.rank}
                      </span>{" "}
                      <a
                        href={detailHref}
                        className="font-semibold text-[#1B2335] underline decoration-[#E2D2B5] underline-offset-4"
                      >
                        {item.sku_name}
                      </a>
                      <p className="mt-0.5 font-mono text-xs text-[#4A5568]">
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
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#1B2335]">
                    {item.reason}
                  </p>
                </Card>
              );
            })}
          </div>

          <Card className="hidden overflow-x-auto p-0 md:block">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">
                Ranked top 20 SKU shelf checks for {listData.store_id} on{" "}
                {listData.date}
              </caption>
              <thead>
                <tr className="border-b border-[#E2D2B5] bg-[#FFF0D6] text-xs font-bold uppercase tracking-wide text-[#1B2335]">
                  <th scope="col" className="px-4 py-3">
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
                  return (
                    <tr
                      key={item.sku_id}
                      onClick={() => router.push(detailHref)}
                      className="cursor-pointer border-b border-[#F1E6D2] transition-colors hover:bg-[#FFF9EE] last:border-b-0"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-[#1B2335]">
                        #{item.rank}
                      </td>
                      <td className="px-4 py-3">
                        <a
                          href={detailHref}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            router.push(detailHref);
                          }}
                          className="font-semibold text-[#1B2335] underline decoration-[#E2D2B5] underline-offset-4 hover:decoration-[#C93320]"
                        >
                          {item.sku_name}
                        </a>
                        <div className="font-mono text-xs text-[#4A5568]">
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
                      <td className="px-4 py-3 text-[#1B2335]">
                        {item.reason}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      ) : null}
    </AppShell>
  );
}
