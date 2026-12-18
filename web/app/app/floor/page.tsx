"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { LazyMount } from "@/components/interact";
import {
  Badge,
  Banner,
  Card,
  EmptyState,
  ErrorState,
  SegmentedControl,
  Spinner,
  Stamp,
} from "@/components/ui";
import {
  createDataSource,
  fetchBlindSpots,
  type ListItem,
  type StoreSummary,
} from "@/lib/data";
import { loadOnIntent } from "@/lib/interact";

const loadSkuDrawer = loadOnIntent(() => import("@/components/sku/SkuDrawer"));
const SkuDrawerDynamic = dynamic(loadSkuDrawer, { ssr: false });

interface FloorTile {
  sku_id: string;
  sku_name: string;
  category: string;
  state: "suspected" | "blind_spot";
  score: number;
  predicted_type: string;
  item?: ListItem;
  expected_demand?: number;
}

export default function StoreFloorPage() {
  const ds = useMemo(() => createDataSource(), []);
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [storeId, setStoreId] = useState("");
  const [date, setDate] = useState("");
  const [listItems, setListItems] = useState<ListItem[]>([]);
  const [blindItems, setBlindItems] = useState<FloorTile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"wall" | "list">("wall");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);
  const [focusedKey, setFocusedKey] = useState<string>("");
  const [hoveredSummary, setHoveredSummary] = useState<FloorTile | null>(null);

  const [drawerItem, setDrawerItem] = useState<ListItem | null>(null);
  const [drawerRequested, setDrawerRequested] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const sRes = await ds.getStores();
        if (!active) return;
        setStores(sRes.stores);
        const firstStore = sRes.stores[0]?.store_id ?? "";
        setStoreId(firstStore);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load stores.");
        setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [ds]);

  useEffect(() => {
    if (!storeId) return;
    let active = true;
    async function loadStoreData() {
      setLoading(true);
      setError(null);
      try {
        const datesRes = await ds.getDates(storeId);
        const latestDate = datesRes.dates[0] ?? "";
        if (!active) return;
        setDate(latestDate);

        const [dailyRes, bsRes] = await Promise.all([
          latestDate ? ds.getList(storeId, latestDate) : null,
          fetchBlindSpots({ storeId, blindSpotsOnly: true }).catch(() => null),
        ]);
        if (!active) return;
        const items = (dailyRes?.items ?? []).slice(0, 20);
        setListItems(items);

        const flaggedSet = new Set(items.map((i) => i.sku_id));
        const bsTiles: FloorTile[] = (bsRes?.items ?? [])
          .filter((b) => !flaggedSet.has(b.sku_id))
          .map((b) => ({
            sku_id: b.sku_id,
            sku_name: b.sku_id,
            category: "Blind spots (low velocity)",
            state: "blind_spot",
            score: 0,
            predicted_type: "blind_spot",
            expected_demand: b.expected_daily_demand,
          }));
        setBlindItems(bsTiles);
        if (items[0]) {
          setFocusedKey(items[0].sku_id);
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load floor data.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadStoreData();
    return () => {
      active = false;
    };
  }, [ds, storeId]);

  const allTiles = useMemo<FloorTile[]>(() => {
    const flagged: FloorTile[] = listItems.map((i) => ({
      sku_id: i.sku_id,
      sku_name: i.sku_name,
      category: i.category || "Uncategorized",
      state: "suspected",
      score: i.confidence,
      predicted_type: i.predicted_type || "unclassified",
      item: i,
    }));
    return [...flagged, ...blindItems];
  }, [blindItems, listItems]);

  const filteredTiles = useMemo(() => {
    return allTiles.filter((t) => {
      if (typeFilter !== "all" && t.predicted_type !== typeFilter) return false;
      if (t.state === "suspected" && t.score * 100 < minScore) return false;
      return true;
    });
  }, [allTiles, minScore, typeFilter]);

  const aisles = useMemo(() => {
    const map = new Map<string, FloorTile[]>();
    for (const tile of filteredTiles) {
      const bucket = map.get(tile.category) ?? [];
      bucket.push(tile);
      map.set(tile.category, bucket);
    }
    return Array.from(map.entries());
  }, [filteredTiles]);

  const tileById = useMemo(() => {
    const m = new Map<string, FloorTile>();
    for (const t of filteredTiles) m.set(t.sku_id, t);
    return m;
  }, [filteredTiles]);

  const openTile = (tile: FloorTile) => {
    if (tile.item) {
      void loadSkuDrawer();
      setDrawerRequested(true);
      setDrawerItem(tile.item);
    }
  };

  function handleWallKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const ordered = filteredTiles.map((t) => t.sku_id);
    if (ordered.length === 0) return;
    const idx = Math.max(0, ordered.indexOf(focusedKey));
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = Math.min(ordered.length - 1, idx + 1);
    else if (e.key === "ArrowLeft") nextIdx = Math.max(0, idx - 1);
    else if (e.key === "ArrowDown")
      nextIdx = Math.min(ordered.length - 1, idx + 4);
    else if (e.key === "ArrowUp") nextIdx = Math.max(0, idx - 4);
    else if (e.key === "Enter" || e.key === " ") {
      const active = tileById.get(ordered[idx]!);
      if (active?.item) {
        e.preventDefault();
        openTile(active);
      }
      return;
    } else {
      return;
    }
    e.preventDefault();
    const nextId = ordered[nextIdx]!;
    setFocusedKey(nextId);
    const btn = e.currentTarget.querySelector(
      `[data-tile-id="${nextId}"]`,
    ) as HTMLElement | null;
    btn?.focus();
    setHoveredSummary(tileById.get(nextId) ?? null);
  }

  // Event delegation on aisle wrapper (smooth even with 800 tiles).
  function handleWallClick(e: React.MouseEvent<HTMLDivElement>) {
    const el = (e.target as HTMLElement).closest("[data-tile-id]");
    if (!el) return;
    const id = el.getAttribute("data-tile-id");
    if (!id) return;
    const tile = tileById.get(id);
    if (tile) openTile(tile);
  }

  function handleWallPointerOver(e: React.PointerEvent<HTMLDivElement>) {
    const el = (e.target as HTMLElement).closest("[data-tile-id]");
    if (!el) return;
    const id = el.getAttribute("data-tile-id");
    if (!id) return;
    setHoveredSummary(tileById.get(id) ?? null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
            Store Floor (2D Shelf Wall)
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Interactive CSS-grid aisle wall showing only API-reported states:
            Today&apos;s 20 suspects and blind-spot SKUs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select store for floor wall"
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
          <SegmentedControl
            ariaLabel="Floor view mode"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: "wall", label: "Shelf wall" },
              { value: "list", label: "Accessible list" },
            ]}
          />
        </div>
      </div>

      <Banner tone="info">
        The API does not return every stocked SKU in the store catalog. Unlisted
        SKUs are represented as an honest <strong>+not flagged count</strong>{" "}
        rather than fabricated stock tiles.
      </Banner>

      {/* Filters + legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter floor by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--ink)]"
          >
            <option value="all">All states</option>
            <option value="phantom">Phantom</option>
            <option value="misplaced">Misplaced</option>
            <option value="delisted">Delisted</option>
            <option value="unclassified">Unclassified</option>
            <option value="blind_spot">Blind spot</option>
          </select>
          <label className="flex items-center gap-2 font-mono text-xs text-[var(--ink-muted)]">
            Min strength {minScore}%
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="w-24 accent-[var(--tomato)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--ink-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 rounded-sm border-2 border-dashed border-[var(--tomato)] bg-[var(--tomato-soft)]" />
            Suspected (Today&apos;s 20)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 rounded-sm border-2 border-dashed border-[var(--ink-muted)] bg-transparent" />
            Blind spot
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3.5 w-3.5 rounded-sm border border-[var(--border-sand)] bg-[var(--bg-paper-warm)]" />
            Unflagged (not listed)
          </span>
        </div>
      </div>

      {hoveredSummary ? (
        <Card className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-paper-warm)] py-2.5 px-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-bold text-[var(--ink)]">
              {hoveredSummary.sku_id}
            </span>
            <span className="text-[var(--ink)]">{hoveredSummary.sku_name}</span>
            <Stamp
              tone={
                hoveredSummary.state === "blind_spot" ? "delisted" : "tomato"
              }
            >
              {hoveredSummary.state === "blind_spot"
                ? "blind spot"
                : hoveredSummary.predicted_type}
            </Stamp>
          </div>
          <span className="font-mono text-[var(--ink-muted)]">
            {hoveredSummary.state === "blind_spot"
              ? `expected ~${hoveredSummary.expected_demand?.toFixed(2)}/d`
              : `evidence strength ${(hoveredSummary.score * 100).toFixed(1)}% · Enter/click for drawer`}
          </span>
        </Card>
      ) : null}

      {loading ? <Spinner label="Loading store floor aisles…" /> : null}
      {error ? <ErrorState message={error} /> : null}

      {!loading && !error && aisles.length === 0 ? (
        <EmptyState
          title="No shelf tiles match your filter"
          description="Lower the minimum strength slider or switch back to all states."
        />
      ) : null}

      {!loading && !error && aisles.length > 0 && viewMode === "wall" ? (
        <div
          role="region"
          aria-label="Interactive shelf aisle grid"
          data-testid="floor-grid"
          onClick={handleWallClick}
          onPointerOver={handleWallPointerOver}
          onKeyDown={handleWallKeyDown}
          className="space-y-4"
        >
          {aisles.map(([category, tiles]) => (
            <LazyMount
              key={category}
              minHeight={136}
              placeholderLabel={`Loading aisle: ${category}…`}
            >
              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                  <h2 className="font-display text-base font-extrabold text-[var(--ink)]">
                    Aisle · {category}
                  </h2>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    {tiles.length} reported tiles
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
                  {tiles.map((tile) => {
                    const isFocused = focusedKey === tile.sku_id;
                    const isSuspected = tile.state === "suspected";
                    return (
                      <button
                        key={tile.sku_id}
                        type="button"
                        data-tile-id={tile.sku_id}
                        tabIndex={isFocused ? 0 : -1}
                        className={`pr-hover-lift flex min-h-[76px] flex-col justify-between rounded-lg border-2 p-2.5 text-left transition-colors ${
                          isSuspected
                            ? "border-dashed border-[var(--tomato)] bg-[var(--tomato-soft)] text-[var(--ink)]"
                            : "border-dashed border-[var(--ink-muted)] bg-transparent text-[var(--ink)]"
                        }`}
                      >
                        <span className="font-mono text-[11px] font-bold">
                          {tile.sku_id}
                        </span>
                        <span className="font-mono text-[10px] font-semibold">
                          {isSuspected
                            ? `${(tile.score * 100).toFixed(0)}% strength`
                            : "blind spot"}
                        </span>
                      </button>
                    );
                  })}
                  <div className="flex min-h-[76px] flex-col justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-2.5 font-mono text-[10px] text-[var(--ink-muted)]">
                    <span className="font-bold text-[var(--ink)]">
                      +N not flagged
                    </span>
                    <span>Not listed by API</span>
                  </div>
                </div>
              </Card>
            </LazyMount>
          ))}
        </div>
      ) : null}

      {!loading && !error && aisles.length > 0 && viewMode === "list" ? (
        <Card
          className="overflow-x-auto p-0"
          aria-label="Floor accessible list"
        >
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-sand)] bg-[var(--bg-paper-warm)] text-xs font-bold uppercase text-[var(--ink)]">
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Aisle</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {filteredTiles.map((tile) => (
                <tr
                  key={tile.sku_id}
                  onClick={() => openTile(tile)}
                  className="cursor-pointer border-b border-[var(--border-subtle)] hover:bg-[var(--bg-paper-warm)]"
                >
                  <td className="px-4 py-3 font-mono font-bold">
                    {tile.sku_id}
                  </td>
                  <td className="px-4 py-3">{tile.category}</td>
                  <td className="px-4 py-3">
                    <Badge kind={tile.predicted_type} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {tile.state === "blind_spot"
                      ? `expected ${tile.expected_demand?.toFixed(2)}/d`
                      : `${(tile.score * 100).toFixed(1)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}

      {drawerRequested ? (
        <SkuDrawerDynamic
          open={Boolean(drawerItem)}
          onClose={() => setDrawerItem(null)}
          storeId={storeId}
          date={date}
          item={drawerItem}
        />
      ) : null}
    </div>
  );
}
