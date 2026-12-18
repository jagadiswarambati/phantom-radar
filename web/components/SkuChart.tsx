"use client";

import dynamic from "next/dynamic";
import { IntentChartGate } from "@/components/interact";
import { loadOnIntent } from "@/lib/interact";
import type { SkuChartProps } from "./SkuChartInner";

const loadSkuChartInner = loadOnIntent(() => import("./SkuChartInner"));
const SkuChartDynamic = dynamic(loadSkuChartInner, {
  ssr: false,
  loading: () => (
    <div className="flex h-80 w-full items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-sm text-[var(--ink-muted)]">
      Loading chart...
    </div>
  ),
});

export function SkuChart(props: SkuChartProps) {
  return (
    <div className="space-y-3">
      <IntentChartGate
        height={320}
        label="Chart loads as you approach or scroll here…"
        onPreload={() => void loadSkuChartInner()}
      >
        <SkuChartDynamic {...props} />
      </IntentChartGate>
      <details className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-3 py-2 text-xs">
        <summary className="cursor-pointer font-semibold text-[var(--ink)]">
          View data as table ({props.rows.length} days)
        </summary>
        <div className="mt-2 max-h-64 overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[var(--border-sand)] text-[var(--ink-muted)]">
                <th className="py-1.5 pr-3">Date</th>
                <th className="py-1.5 pr-3">Sold</th>
                <th className="py-1.5 pr-3">On-hand</th>
                <th className="py-1.5">Promo</th>
              </tr>
            </thead>
            <tbody>
              {props.rows.map((r) => (
                <tr
                  key={r.date}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="py-1 pr-3">{r.date}</td>
                  <td className="py-1 pr-3">{r.units_sold ?? "-"}</td>
                  <td className="py-1 pr-3">{r.on_hand_eod ?? "-"}</td>
                  <td className="py-1">{r.on_promo ? "yes" : "no"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
