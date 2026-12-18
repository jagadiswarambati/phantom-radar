"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RoleGuard } from "@/components/auth/RoleGuard";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  Spinner,
  Stamp,
  Switch,
} from "@/components/ui";
import { escapeCsvCell } from "@/lib/csv";
import { fetchBlindSpots, getDataMode, type BlindSpotItem } from "@/lib/data";
import { HQ_ROLES } from "@/lib/roles";

export default function BlindSpotsPage() {
  const isSnapshot = getDataMode() === "snapshot";
  const [items, setItems] = useState<BlindSpotItem[]>([]);
  const [blindCount, setBlindCount] = useState(0);
  const [onlyBlind, setOnlyBlind] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hovered, setHovered] = useState<BlindSpotItem | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetchBlindSpots({ blindSpotsOnly: onlyBlind });
        if (!active) return;
        setItems(res.items);
        setBlindCount(res.blind_spot_count);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load blind spots.",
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
  }, [onlyBlind]);

  const stores = useMemo(
    () => Array.from(new Set(items.map((i) => i.store_id))).sort(),
    [items],
  );
  const skus = useMemo(
    () => Array.from(new Set(items.map((i) => i.sku_id))).sort(),
    [items],
  );
  const lookup = useMemo(() => {
    const m = new Map<string, BlindSpotItem>();
    for (const i of items) m.set(`${i.store_id}|${i.sku_id}`, i);
    return m;
  }, [items]);

  const coverageShare =
    items.length > 0
      ? (((items.length - blindCount) / items.length) * 100).toFixed(1)
      : null;

  const handleExportCsv = useCallback(() => {
    const header = [
      "store_id",
      "sku_id",
      "expected_daily_demand",
      "days_to_detect",
      "is_blind_spot",
      "cycle_count_cadence_days",
    ].join(",");
    const rows = items.map((r) =>
      [
        r.store_id,
        r.sku_id,
        r.expected_daily_demand.toFixed(3),
        r.days_to_detect === null || r.days_to_detect === undefined
          ? ""
          : String(r.days_to_detect),
        r.is_blind_spot ? "true" : "false",
        r.cycle_count_cadence_days === null ||
        r.cycle_count_cadence_days === undefined
          ? ""
          : String(r.cycle_count_cadence_days),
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
    a.download = "phantom-radar-blind-spots.csv";
    a.click();
    URL.revokeObjectURL(url);
  }, [items]);

  function cellTone(cell: BlindSpotItem | undefined): string {
    if (!cell) return "bg-[var(--bg-paper)] border-[var(--border-subtle)]";
    if (cell.is_blind_spot) {
      return "bg-[var(--delisted-soft)] border-dashed border-[var(--delisted)]";
    }
    const d = cell.days_to_detect ?? 99;
    if (d <= 5) return "bg-[var(--grass-soft)] border-[var(--grass)]";
    if (d <= 10)
      return "bg-[var(--sunflower-soft)] border-[var(--sunflower-border)]";
    return "bg-[var(--tomato-soft)] border-[var(--tomato)]";
  }

  return (
    <RoleGuard allowedRoles={HQ_ROLES} title="Blind-spot map restricted">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
              Blind-Spot Coverage Map
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Slow-moving SKUs where POS silence alone takes too long to detect
              — schedule manual cycle counts instead.
            </p>
          </div>
          <div className="pr-no-print flex flex-wrap items-center gap-2">
            {isSnapshot ? <Stamp tone="teal">SYNTHETIC</Stamp> : null}
            <Button
              type="button"
              variant="secondary"
              onClick={handleExportCsv}
              disabled={items.length === 0}
            >
              <Icon name="download" size={14} className="mr-1.5" />
              CSV
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => window.print()}
            >
              Print map
            </Button>
          </div>
        </div>

        <Banner tone="info">
          {coverageShare !== null && !onlyBlind ? (
            <>
              Coverage statement: <strong>{coverageShare}%</strong> of listed
              store-SKU pairs fall outside the blind-spot zone (this is a{" "}
              <strong>coverage</strong> statement, not a detection-accuracy
              claim).
            </>
          ) : (
            <>
              Showing <strong>{blindCount}</strong> blind-spot pair(s) that
              benefit from scheduled physical cycle counts.
            </>
          )}
        </Banner>

        <div className="pr-no-print flex flex-wrap items-center justify-between gap-3">
          <Switch
            checked={onlyBlind}
            onChange={setOnlyBlind}
            label="Show blind spots only"
          />
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 border border-[var(--grass)] bg-[var(--grass-soft)]" />
              &le;5d
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 border border-[var(--sunflower-border)] bg-[var(--sunflower-soft)]" />
              6–10d
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 border border-[var(--tomato)] bg-[var(--tomato-soft)]" />
              &gt;10d
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 border border-dashed border-[var(--delisted)] bg-[var(--delisted-soft)]" />
              Blind spot
            </span>
          </div>
        </div>

        {hovered ? (
          <Card className="bg-[var(--bg-paper-warm)] px-4 py-2.5 font-mono text-xs text-[var(--ink)]">
            <strong>
              {hovered.store_id} · {hovered.sku_id}
            </strong>{" "}
            — demand {hovered.expected_daily_demand.toFixed(2)}/d ·{" "}
            {hovered.is_blind_spot
              ? "Blind spot (cycle count suggested)"
              : `~${hovered.days_to_detect ?? "?"}d to detect (ESTIMATE)`}
            {hovered.cycle_count_cadence_days
              ? ` · suggested cadence: every ${hovered.cycle_count_cadence_days}d`
              : ""}
          </Card>
        ) : null}

        {loading ? <Spinner label="Loading blind-spot matrix…" /> : null}
        {error ? <ErrorState message={error} /> : null}

        {!loading && !error && items.length === 0 ? (
          <EmptyState
            title="No blind-spot records returned"
            description="Run detection or uncheck the blind-spots-only filter."
          />
        ) : null}

        {!loading && !error && stores.length > 0 && skus.length > 0 ? (
          <Card className="overflow-x-auto p-4">
            <table className="w-full min-w-[520px] border-separate border-spacing-1 text-xs">
              <thead>
                <tr>
                  <th className="p-2 text-left font-mono text-[var(--ink-muted)]">
                    SKU \ Store
                  </th>
                  {stores.map((st) => (
                    <th
                      key={st}
                      className="p-2 text-center font-mono font-bold text-[var(--ink)]"
                    >
                      {st}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {skus.map((sku) => (
                  <tr key={sku}>
                    <td className="p-2 font-mono font-bold text-[var(--ink)]">
                      {sku}
                    </td>
                    {stores.map((st) => {
                      const cell = lookup.get(`${st}|${sku}`);
                      return (
                        <td key={`${st}|${sku}`}>
                          <button
                            type="button"
                            onPointerEnter={() => setHovered(cell ?? null)}
                            onFocus={() => setHovered(cell ?? null)}
                            className={`flex min-h-[40px] w-full items-center justify-center rounded border-2 font-mono text-[11px] font-bold text-[var(--ink)] ${cellTone(cell)}`}
                          >
                            {!cell
                              ? "—"
                              : cell.is_blind_spot
                                ? "BS"
                                : `${cell.days_to_detect ?? "?"}d`}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : null}
      </div>
    </RoleGuard>
  );
}
