"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useShellContext } from "@/components/shell/ShellContext";
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Kbd,
  SegmentedControl,
  Spinner,
  Tooltip,
} from "@/components/ui";
import { escapeCsvCell } from "@/lib/csv";
import {
  createDataSource,
  type DailyListResponse,
  type ListItem,
  type StoreSummary,
} from "@/lib/data";
import { loadOnIntent } from "@/lib/interact";
import { formatReasonDisplay } from "@/lib/reasonDisplay";

const loadSkuDrawer = loadOnIntent(() => import("@/components/sku/SkuDrawer"));
const SkuDrawerDynamic = dynamic(loadSkuDrawer, { ssr: false });

type TypeFilter = "all" | "phantom" | "misplaced" | "delisted" | "unclassified";
type SortMode = "rank" | "strength" | "category";

function TodayListInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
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

  // Filters & keyboard selection
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortMode, setSortMode] = useState<SortMode>("rank");
  const [activeRowIdx, setActiveRowIdx] = useState<number>(0);

  // URL-synced lazy SKU drawer
  const paramSku = searchParams.get("sku");
  const [drawerSkuId, setDrawerSkuId] = useState<string | null>(paramSku);
  const [drawerRequested, setDrawerRequested] = useState<boolean>(
    Boolean(paramSku),
  );
  const [lastParamSku, setLastParamSku] = useState<string | null>(paramSku);

  if (paramSku !== lastParamSku) {
    setLastParamSku(paramSku);
    setDrawerSkuId(paramSku);
    if (paramSku && !drawerRequested) {
      setDrawerRequested(true);
    }
  }

  useEffect(() => {
    if (paramSku) {
      void loadSkuDrawer();
    }
  }, [paramSku]);

  const openDrawer = useCallback(
    (skuId: string) => {
      void loadSkuDrawer();
      setDrawerRequested(true);
      setDrawerSkuId(skuId);
      const next = new URLSearchParams(searchParams.toString());
      next.set("sku", skuId);
      router.push(`/app?${next.toString()}`, { scroll: false });
    },
    [router, searchParams],
  );

  const closeDrawer = useCallback(() => {
    setDrawerSkuId(null);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("sku");
    const qs = next.toString();
    router.push(qs ? `/app?${qs}` : "/app", { scroll: false });
  }, [router, searchParams]);

  useEffect(() => {
    let active = true;
    async function loadStores() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getStores();
        if (!active) return;
        setStores(res.stores);
        let chosenStore = res.stores[0]?.store_id ?? "";
        if (chosenStore) {
          let firstHasDates = false;
          try {
            const firstDates = await ds.getDates(chosenStore);
            firstHasDates = firstDates.dates.length > 0;
          } catch {
            firstHasDates = false;
          }
          if (!firstHasDates && res.stores.length > 1) {
            const rest = res.stores.slice(1, 30);
            const settled = await Promise.allSettled(
              rest.map((s) =>
                ds.getDates(s.store_id).then((d) => ({
                  storeId: s.store_id,
                  count: d.dates.length,
                })),
              ),
            );
            const match = settled.find(
              (
                r,
              ): r is PromiseFulfilledResult<{
                storeId: string;
                count: number;
              }> => r.status === "fulfilled" && r.value.count > 0,
            );
            if (match) {
              chosenStore = match.value.storeId;
            }
          }
        }
        setSelectedStore(chosenStore);
        if (!chosenStore) setLoading(false);
      } catch (err) {
        if (!active) return;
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
    if (!selectedStore) return;
    let active = true;
    async function loadDates() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getDates(selectedStore);
        if (!active) return;
        setDates(res.dates);
        const firstDate = res.dates[0] ?? "";
        setSelectedDate(firstDate);
        if (!firstDate) {
          setListData(null);
          setLoading(false);
        }
      } catch (err) {
        if (!active) return;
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
    if (!selectedStore || !selectedDate) return;
    let active = true;
    async function loadDailyList() {
      setLoading(true);
      setError(null);
      try {
        const res = await ds.getList(selectedStore, selectedDate);
        if (!active) return;
        // Hard invariant: never display more than 20 rows per store per day.
        setListData({ ...res, items: res.items.slice(0, 20) });
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load daily list.",
        );
        setListData(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDailyList();
    return () => {
      active = false;
    };
  }, [ds, selectedStore, selectedDate]);

  const allItems = useMemo(
    () => (listData?.items ?? []).slice(0, 20),
    [listData],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const i of allItems) {
      if (i.category) set.add(i.category);
    }
    return Array.from(set).sort();
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      const normalizedType = (
        item.predicted_type || "unclassified"
      ).toLowerCase();
      if (typeFilter !== "all" && normalizedType !== typeFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (
        q &&
        !`${item.sku_id} ${item.sku_name} ${item.category ?? ""} ${item.reason}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (sortMode === "strength") {
      return [...list].sort((a, b) => b.confidence - a.confidence);
    }
    if (sortMode === "category") {
      return [...list].sort((a, b) =>
        (a.category ?? "").localeCompare(b.category ?? ""),
      );
    }
    return list;
  }, [allItems, categoryFilter, searchQuery, sortMode, typeFilter]);

  const counts = useMemo(
    () => ({
      phantom: allItems.filter((i) => i.predicted_type === "phantom").length,
      misplaced: allItems.filter((i) => i.predicted_type === "misplaced")
        .length,
      delisted: allItems.filter((i) => i.predicted_type === "delisted").length,
    }),
    [allItems],
  );

  const handleExportCsv = useCallback(() => {
    if (!listData || filteredItems.length === 0) return;
    const header = [
      "date",
      "store_id",
      "rank",
      "sku_id",
      "sku_name",
      "predicted_type",
      "evidence_strength",
      "reason",
    ].join(",");
    const rows = filteredItems.map((item) =>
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
  }, [filteredItems, listData]);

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
    registerExportCsv(filteredItems.length > 0 ? handleExportCsv : null);
    return () => registerExportCsv(null);
  }, [filteredItems.length, handleExportCsv, registerExportCsv]);

  // j / k row navigation, Enter opens drawer, v jumps to verify mode.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        e.repeat ||
        e.shiftKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        drawerSkuId
      ) {
        return;
      }
      const target = e.target;
      const editable =
        target instanceof HTMLElement &&
        (["input", "textarea", "select"].includes(
          target.tagName.toLowerCase(),
        ) ||
          target.isContentEditable);
      if (editable) {
        return;
      }
      if (
        document.querySelector("dialog[open]") ||
        document.querySelector("[popover]:popover-open")
      ) {
        return;
      }
      if (e.key === "j") {
        setActiveRowIdx((prev) =>
          filteredItems.length === 0
            ? 0
            : Math.min(filteredItems.length - 1, prev + 1),
        );
      } else if (e.key === "k") {
        setActiveRowIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === "Enter" && filteredItems[activeRowIdx]) {
        const tag =
          target instanceof HTMLElement ? target.tagName.toLowerCase() : "";
        if (tag !== "a" && tag !== "button") {
          e.preventDefault();
          openDrawer(filteredItems[activeRowIdx]!.sku_id);
        }
      } else if (e.key === "v") {
        router.push("/app/verify");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeRowIdx, drawerSkuId, filteredItems, openDrawer, router]);

  const activeStoreMeta = stores.find((s) => s.store_id === selectedStore);
  const drawerItem: ListItem | null =
    drawerSkuId !== null
      ? (allItems.find((i) => i.sku_id === drawerSkuId) ?? null)
      : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Today&apos;s 20 Shelf Checks
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Use <Kbd>j</Kbd>/<Kbd>k</Kbd> to move, <Kbd>Enter</Kbd> to open the
            evidence drawer, or <Kbd>v</Kbd> for Verify Mode.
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

      {/* Filters, Search, Sort, View Switch & CSV */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <SegmentedControl
          ariaLabel="Filter rows by type"
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { value: "all", label: `All (${allItems.length})` },
            { value: "phantom", label: `Phantom (${counts.phantom})` },
            { value: "misplaced", label: `Misplaced (${counts.misplaced})` },
            { value: "delisted", label: `Delisted (${counts.delisted})` },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label="Search SKUs in today's list"
            placeholder="Filter SKU or reason…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-[44px] w-44 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink)] focus:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)]"
          />
          {categories.length > 0 ? (
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-[44px] rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
            >
              <option value="all">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : null}
          <select
            aria-label="Sort rows"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="min-h-[44px] rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
          >
            <option value="rank">Sort: Rank</option>
            <option value="strength">Sort: Evidence strength</option>
            <option value="category">Sort: Category</option>
          </select>
          <Button
            type="button"
            variant="secondary"
            disabled={filteredItems.length === 0}
            onClick={handleExportCsv}
            className="min-h-[44px] px-3 text-xs"
          >
            <Icon name="download" size={20} className="mr-1.5" />
            CSV
          </Button>
          <Link
            href="/app/floor"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
          >
            <Icon name="floor" size={20} />
            Floor
          </Link>
          <Link
            href="/app/verify"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[var(--tomato)] px-3 text-xs font-semibold text-[var(--tomato-ink)] hover:bg-[var(--tomato-hover)]"
          >
            <Icon name="verify" size={20} />
            Verify
          </Link>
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

      {!loading && !error && allItems.length > 0 && allItems.length < 20 ? (
        <Banner tone="info">
          Only {allItems.length} items met the confidence floor today (max 20
          slots per store-day).
        </Banner>
      ) : null}

      {loading ? <Spinner label="Loading Today's 20 list..." /> : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && (!listData || filteredItems.length === 0) ? (
        <EmptyState
          title="No matching rows for this store and date"
          description="Try clearing your active type/category filter, or pick another store/date."
        />
      ) : null}

      {!loading && !error && listData && filteredItems.length > 0 ? (
        <>
          {/* Mobile cards */}
          <div
            role="list"
            className="space-y-3 md:hidden"
            aria-label="Today's 20 mobile cards"
          >
            {filteredItems.map((item) => {
              const detailHref = `/app/sku?store=${encodeURIComponent(listData.store_id)}&sku=${encodeURIComponent(item.sku_id)}&date=${encodeURIComponent(listData.date)}`;
              const { mainText, evidenceStrength } = formatReasonDisplay(
                item.reason,
              );
              return (
                <div role="listitem" key={`m-${item.sku_id}`}>
                  <Card className="p-4">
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
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          {evidenceStrength}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--ink)]">
                      {mainText}
                    </p>
                    <button
                      type="button"
                      onClick={() => openDrawer(item.sku_id)}
                      className="mt-2.5 inline-flex min-h-[44px] items-center font-mono text-xs font-semibold text-[var(--tomato)] underline underline-offset-4"
                    >
                      Open quick drawer &rarr;
                    </button>
                  </Card>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <Card className="hidden overflow-x-auto p-0 md:block">
            <table className="w-full min-w-[880px] border-collapse text-left text-sm">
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
                    <Tooltip label="Ranking suspicion score (not a probability without calibration data)">
                      <span className="cursor-help underline decoration-dotted underline-offset-2">
                        Evidence strength
                      </span>
                    </Tooltip>
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Reason
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item, idx) => {
                  const detailHref = `/app/sku?store=${encodeURIComponent(listData.store_id)}&sku=${encodeURIComponent(item.sku_id)}&date=${encodeURIComponent(listData.date)}`;
                  const { mainText, evidenceStrength } = formatReasonDisplay(
                    item.reason,
                  );
                  const isActive = idx === activeRowIdx;
                  return (
                    <tr
                      key={item.sku_id}
                      data-active-row={isActive ? "true" : "false"}
                      onMouseEnter={() => {
                        void loadSkuDrawer();
                      }}
                      onClick={() => openDrawer(item.sku_id)}
                      className={`cursor-pointer border-b border-[var(--border-subtle)] transition-colors last:border-b-0 ${
                        isActive
                          ? "bg-[var(--bg-paper-warm)]"
                          : "bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]"
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 px-4 py-4 font-mono font-semibold text-[var(--ink)] ${
                          isActive
                            ? "bg-[var(--bg-paper-warm)]"
                            : "bg-[var(--bg-surface)]"
                        }`}
                      >
                        #{item.rank}
                      </td>
                      <td className="px-4 py-4">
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
                      <td className="px-4 py-4 whitespace-nowrap">
                        <Badge kind={item.predicted_type || "unclassified"} />
                      </td>
                      <td className="px-4 py-4 font-mono font-semibold">
                        {(item.confidence * 100).toFixed(1)}%
                      </td>
                      <td className="px-4 py-4 text-[var(--ink)]">
                        <span>{mainText}</span>
                        {evidenceStrength ? (
                          <span className="ml-2 inline-block font-mono text-xs text-[var(--ink-muted)]">
                            · {evidenceStrength}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDrawer(item.sku_id);
                          }}
                          className="inline-flex min-h-[44px] items-center rounded border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs font-semibold text-[var(--ink)] hover:border-[var(--ink)]"
                        >
                          Drawer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      ) : null}

      {drawerRequested ? (
        <SkuDrawerDynamic
          open={Boolean(drawerItem)}
          onClose={closeDrawer}
          storeId={selectedStore}
          date={selectedDate}
          item={drawerItem}
        />
      ) : null}
    </div>
  );
}

export default function AppListPage() {
  return (
    <Suspense fallback={<Spinner label="Loading Today's 20..." />}>
      <TodayListInner />
    </Suspense>
  );
}
