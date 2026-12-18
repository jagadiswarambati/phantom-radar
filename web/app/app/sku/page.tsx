"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { SkuChart } from "@/components/SkuChart";
import { Badge, Card, ErrorState, Spinner } from "@/components/ui";
import {
  createDataSource,
  type ListItem,
  type SkuSeriesResponse,
} from "@/lib/data";

function SkuDetailInner() {
  const params = useSearchParams();
  const storeId = params.get("store") ?? "";
  const skuId = params.get("sku") ?? "";
  const targetDate = params.get("date") ?? "";
  const ds = useMemo(() => createDataSource(), []);

  const hasRequiredParams = Boolean(storeId && skuId && targetDate);
  const [item, setItem] = useState<ListItem | null>(null);
  const [labelSplit, setLabelSplit] = useState<string | null>(null);
  const [series, setSeries] = useState<SkuSeriesResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(hasRequiredParams);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasRequiredParams) {
      return;
    }
    let active = true;
    async function loadDetail() {
      setLoading(true);
      setError(null);
      try {
        const [listRes, seriesRes] = await Promise.all([
          ds.getList(storeId, targetDate),
          ds.getSeries(storeId, skuId, targetDate, 60),
        ]);
        if (!active) {
          return;
        }
        setLabelSplit(listRes.label_split ?? null);
        const match = listRes.items.find((r) => r.sku_id === skuId) ?? null;
        setItem(match);
        setSeries(seriesRes);
      } catch (err) {
        if (!active) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to load SKU evidence.",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void loadDetail();
    return () => {
      active = false;
    };
  }, [ds, hasRequiredParams, storeId, skuId, targetDate]);

  const showDevLabel =
    labelSplit === "dev_labelled" && Boolean(item?.known_label);
  const effectiveError = !hasRequiredParams
    ? "Missing store, sku, or date query parameters."
    : error;

  return (
    <AppShell activePath="/app/sku">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/app"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--bg-paper-warm)]"
        >
          &larr; Back to Today&apos;s 20
        </Link>
        <span className="font-mono text-xs text-[var(--ink-muted)]">
          {storeId} · {skuId} · {targetDate}
        </span>
      </div>

      {loading ? <Spinner label="Loading 60-day SKU series..." /> : null}
      {effectiveError ? <ErrorState message={effectiveError} /> : null}

      {!loading && !effectiveError && series ? (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-display text-2xl font-extrabold">
                  {item?.sku_name ?? skuId}
                </h1>
                <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                  {skuId}
                  {item?.category ? ` · ${item.category}` : ""}
                  {item ? ` · Rank #${item.rank}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {item ? (
                  <Badge kind={item.predicted_type || "unclassified"} />
                ) : null}
                {item ? (
                  <span className="rounded-md border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--ink)]">
                    confidence {(item.confidence * 100).toFixed(1)}%
                  </span>
                ) : null}
              </div>
            </div>

            {showDevLabel && item?.known_label ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--teal)] bg-[var(--teal-soft)] px-3 py-2 text-xs font-semibold text-[var(--ink)]">
                <span>Dev label (known only for dev stores):</span>
                <Badge kind={item.known_label} label={item.known_label} />
              </div>
            ) : null}
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="md:col-span-2">
              <h2 className="font-display text-base font-bold">
                Why flagged (evidence up to D&minus;1)
              </h2>
              <p
                data-testid="sku-reason"
                className="mt-2 rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)]"
              >
                {item?.reason ?? "No flag reason recorded for this SKU-date."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-[var(--border-sand)] p-3">
                  <p className="text-xs text-[var(--ink-muted)]">
                    Usual 28d rate
                  </p>
                  <p className="font-mono text-lg font-bold">
                    {series.usual_rate_28d !== null
                      ? `${series.usual_rate_28d.toFixed(2)}/d`
                      : "N/A"}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-sand)] p-3">
                  <p className="text-xs text-[var(--ink-muted)]">Silent run</p>
                  <p className="font-mono text-lg font-bold text-[var(--tomato)]">
                    {series.silent_run_days}d
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-sand)] p-3">
                  <p className="text-xs text-[var(--ink-muted)]">
                    History window
                  </p>
                  <p className="font-mono text-lg font-bold">
                    {series.rows.length}d
                  </p>
                </div>
              </div>
            </Card>

            <Card>
              <h2 className="font-display text-base font-bold">
                What to check
              </h2>
              <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-[var(--ink-muted)]">
                <li>
                  <strong className="text-[var(--ink)]">
                    Main shelf facing:
                  </strong>{" "}
                  confirm whether physical units exist behind adjacent items.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">
                    Back room / top-stock:
                  </strong>{" "}
                  check staging racks or misplaced adjacent bays.
                </li>
                <li>
                  <strong className="text-[var(--ink)]">System count:</strong>{" "}
                  trigger ERP cycle count if facing is empty so replenishment
                  unblocks.
                </li>
              </ul>
            </Card>
          </div>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">
                Daily units sold vs system on-hand inventory
              </h2>
              <span className="font-mono text-xs text-[var(--ink-muted)]">
                Shaded region = current zero-sales silent run with positive
                on-hand
              </span>
            </div>
            <SkuChart
              rows={series.rows}
              usualRate28d={series.usual_rate_28d}
              silentRunDays={series.silent_run_days}
            />
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}

export default function SkuDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell activePath="/app/sku">
          <Spinner label="Loading SKU detail view..." />
        </AppShell>
      }
    >
      <SkuDetailInner />
    </Suspense>
  );
}
