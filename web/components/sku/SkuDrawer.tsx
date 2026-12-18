"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SkuChart } from "@/components/SkuChart";
import {
  Badge,
  Banner,
  Button,
  Card,
  ErrorState,
  Sheet,
  Spinner,
  Stamp,
  useToast,
} from "@/components/ui";
import {
  createDataSource,
  fetchFixCards,
  getDataMode,
  postVerdict,
  type FixCardItem,
  type ListItem,
  type SkuSeriesResponse,
} from "@/lib/data";
import {
  createIdempotencyKey,
  type VerdictReasonCode,
} from "@/lib/offlineQueue";
import { formatReasonDisplay } from "@/lib/reasonDisplay";

export interface SkuDrawerProps {
  open: boolean;
  onClose: () => void;
  storeId: string;
  date: string;
  item: ListItem | null;
}

const VERDICT_ACTIONS: ReadonlyArray<{
  code: VerdictReasonCode;
  label: string;
  tone: "primary" | "secondary";
}> = [
  {
    code: "found_phantom",
    label: "Stock was wrong (phantom)",
    tone: "primary",
  },
  { code: "shelf_fine", label: "Stock was fine", tone: "secondary" },
  { code: "misplaced", label: "Misplaced", tone: "secondary" },
  { code: "delisted", label: "Delisted", tone: "secondary" },
  { code: "skipped", label: "Couldn't check", tone: "secondary" },
];

export default function SkuDrawer({
  open,
  onClose,
  storeId,
  date,
  item,
}: SkuDrawerProps) {
  const ds = useMemo(() => createDataSource(), []);
  const { push } = useToast();
  const isSnapshot = getDataMode() === "snapshot";

  const [series, setSeries] = useState<SkuSeriesResponse | null>(null);
  const [fixCard, setFixCard] = useState<FixCardItem | null>(null);
  const [recoveryInfo, setRecoveryInfo] = useState<{
    confirmed_fixes: number;
    min_required_fixes: number;
    enough_data: boolean;
    recovered_margin_estimate_inr: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<VerdictReasonCode | null>(
    null,
  );

  useEffect(() => {
    if (!open || !storeId || !item || !date) {
      return;
    }
    let active = true;
    async function load() {
      if (!item) return;
      setLoading(true);
      setError(null);
      setLastOutcome(null);
      try {
        const [seriesRes, fixRes] = await Promise.all([
          ds.getSeries(storeId, item.sku_id, date, 60),
          fetchFixCards(storeId).catch(() => null),
        ]);
        if (!active) return;
        setSeries(seriesRes);
        if (fixRes) {
          const match =
            fixRes.cards.find(
              (c) => c.sku_id === item.sku_id && !c.is_reverted,
            ) ?? null;
          setFixCard(match);
          const rec = fixRes.recovery;
          setRecoveryInfo({
            confirmed_fixes: Number(rec.confirmed_fixes ?? 0),
            min_required_fixes: Number(rec.min_required_fixes ?? 5),
            enough_data: Boolean(rec.enough_data),
            recovered_margin_estimate_inr:
              typeof rec.recovered_margin_estimate_inr === "number"
                ? rec.recovered_margin_estimate_inr
                : null,
          });
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Unable to load SKU evidence.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [date, ds, item, open, storeId]);

  async function handleVerdict(code: VerdictReasonCode) {
    if (!item || saving) return;
    setSaving(true);
    try {
      const latestOnHand =
        series?.rows[series.rows.length - 1]?.on_hand_eod ?? 0;
      await postVerdict({
        store_id: storeId,
        sku_id: item.sku_id,
        verdict_date: date,
        reason_code: code,
        previous_on_hand: latestOnHand,
        new_on_hand: code === "found_phantom" ? 0 : undefined,
        expected_daily_demand: series?.usual_rate_28d ?? undefined,
        lead_time_days: 4,
        idempotency_key: createIdempotencyKey(storeId, item.sku_id, date),
      });
      setLastOutcome(code);
      push(
        isSnapshot
          ? `Recorded "${code}" (demo, not saved)`
          : `Verdict "${code}" saved for ${item.sku_id}`,
        "success",
      );
      const fixRes = await fetchFixCards(storeId).catch(() => null);
      if (fixRes) {
        setFixCard(
          fixRes.cards.find(
            (c) => c.sku_id === item.sku_id && !c.is_reverted,
          ) ?? null,
        );
        const rec = fixRes.recovery;
        setRecoveryInfo({
          confirmed_fixes: Number(rec.confirmed_fixes ?? 0),
          min_required_fixes: Number(rec.min_required_fixes ?? 5),
          enough_data: Boolean(rec.enough_data),
          recovered_margin_estimate_inr:
            typeof rec.recovered_margin_estimate_inr === "number"
              ? rec.recovered_margin_estimate_inr
              : null,
        });
      }
    } catch (err) {
      push(
        err instanceof Error ? err.message : "Failed to save verdict.",
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  const formatted = item ? formatReasonDisplay(item.reason) : null;
  const fullPageHref = item
    ? `/app/sku?store=${encodeURIComponent(storeId)}&sku=${encodeURIComponent(item.sku_id)}&date=${encodeURIComponent(date)}`
    : "/app";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      side="right"
      title={item ? `${item.sku_name}` : "SKU Evidence"}
      testId="sku-drawer"
    >
      {!item ? null : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <p className="font-mono text-xs text-[var(--ink-muted)]">
                {item.sku_id}
                {item.category ? ` · ${item.category}` : ""} · Rank #{item.rank}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge kind={item.predicted_type || "unclassified"} />
                <span className="rounded border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--ink)]">
                  evidence strength {(item.confidence * 100).toFixed(1)}%
                </span>
              </div>
            </div>
            <Link
              href={fullPageHref}
              className="text-xs font-semibold text-[var(--tomato)] underline underline-offset-4"
            >
              Open full view &rarr;
            </Link>
          </div>

          {formatted ? (
            <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper)] p-3 text-sm text-[var(--ink)]">
              {formatted.mainText}
            </div>
          ) : null}

          {loading ? <Spinner label="Loading 60-day evidence series…" /> : null}
          {error ? <ErrorState message={error} /> : null}

          {!loading && !error && series ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-2.5">
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    28d rate
                  </p>
                  <p className="font-mono text-base font-bold">
                    {series.usual_rate_28d !== null
                      ? `${series.usual_rate_28d.toFixed(2)}/d`
                      : "N/A"}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-2.5">
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Silent run
                  </p>
                  <p className="font-mono text-base font-bold text-[var(--tomato)]">
                    {series.silent_run_days}d
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-2.5">
                  <p className="text-[11px] text-[var(--ink-muted)]">Window</p>
                  <p className="font-mono text-base font-bold">
                    {series.rows.length}d
                  </p>
                </div>
              </div>

              <SkuChart
                rows={series.rows}
                usualRate28d={series.usual_rate_28d}
                silentRunDays={series.silent_run_days}
              />
            </>
          ) : null}

          <Card className="space-y-2.5 bg-[var(--bg-paper-warm)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                Record floor verdict
              </h3>
              {isSnapshot ? (
                <Stamp tone="sunflower">DEMO, NOT SAVED</Stamp>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {VERDICT_ACTIONS.map((act) => (
                <Button
                  key={act.code}
                  type="button"
                  variant={act.tone}
                  disabled={saving}
                  onClick={() => void handleVerdict(act.code)}
                  className="text-xs"
                >
                  {act.label}
                </Button>
              ))}
            </div>
          </Card>

          {fixCard || lastOutcome === "found_phantom" ? (
            <Card
              className="space-y-2 border-2 border-[var(--grass)] bg-[var(--grass-soft)] p-4"
              aria-label="Fix card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-extrabold text-[var(--ink)]">
                  Fix card · Confirmed phantom
                </h3>
                <Stamp tone="sunflower">ASSUMPTION: lead time</Stamp>
              </div>
              {fixCard ? (
                <ul className="space-y-1 font-mono text-xs text-[var(--ink)]">
                  <li>
                    Stock correction: {fixCard.previous_on_hand ?? "?"} &rarr;{" "}
                    {fixCard.new_on_hand ?? 0} units
                  </li>
                  <li>
                    Suggested reorder: {fixCard.suggested_reorder_qty ?? "N/A"}{" "}
                    units (lead time {fixCard.lead_time_days ?? 4}d, ASSUMPTION)
                  </li>
                </ul>
              ) : null}
              {recoveryInfo ? (
                recoveryInfo.enough_data ? (
                  <Banner tone="info">
                    Estimated recovered margin:{" "}
                    <strong>
                      INR{" "}
                      {recoveryInfo.recovered_margin_estimate_inr?.toLocaleString(
                        "en-IN",
                      ) ?? "0"}
                    </strong>{" "}
                    ({recoveryInfo.confirmed_fixes} confirmed fixes, ESTIMATE).
                  </Banner>
                ) : (
                  <p className="text-xs text-[var(--ink-muted)]">
                    Recovery tracker: not enough confirmed fixes yet (
                    {recoveryInfo.confirmed_fixes}/
                    {recoveryInfo.min_required_fixes}).
                  </p>
                )
              ) : null}
            </Card>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}
