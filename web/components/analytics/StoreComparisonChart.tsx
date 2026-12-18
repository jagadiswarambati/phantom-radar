"use client";

import dynamic from "next/dynamic";
import { IntentChartGate } from "@/components/interact";
import { loadOnIntent } from "@/lib/interact";
import type { StoreComparisonChartProps } from "./StoreComparisonChartInner";

const loadStoreComparisonInner = loadOnIntent(
  () => import("./StoreComparisonChartInner"),
);
const StoreComparisonDynamic = dynamic(loadStoreComparisonInner, {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-sm text-[var(--ink-muted)]">
      Loading store chart...
    </div>
  ),
});

export function StoreComparisonChart(props: StoreComparisonChartProps) {
  return (
    <div className="space-y-2.5">
      <IntentChartGate
        height={256}
        label="Store comparison chart loads on approach…"
        onPreload={() => void loadStoreComparisonInner()}
      >
        <StoreComparisonDynamic {...props} />
      </IntentChartGate>
      <details className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-3 py-2 text-xs">
        <summary className="cursor-pointer font-semibold text-[var(--ink)]">
          View data as table ({props.stores.length} stores)
        </summary>
        <div className="mt-2 max-h-60 overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[var(--border-sand)] text-[var(--ink-muted)]">
                <th className="py-1 pr-3">Store</th>
                <th className="py-1 pr-3">Phantom</th>
                <th className="py-1 pr-3">Misplaced</th>
                <th className="py-1 pr-3">Delisted</th>
                <th className="py-1">Total</th>
              </tr>
            </thead>
            <tbody>
              {props.stores.map((s) => (
                <tr
                  key={s.store_id}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="py-1 pr-3">{s.store_id}</td>
                  <td className="py-1 pr-3">{s.phantom}</td>
                  <td className="py-1 pr-3">{s.misplaced}</td>
                  <td className="py-1 pr-3">{s.delisted}</td>
                  <td className="py-1">{s.flagged_total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
