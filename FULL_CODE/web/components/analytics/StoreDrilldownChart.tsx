"use client";

import dynamic from "next/dynamic";
import { IntentChartGate } from "@/components/interact";
import { loadOnIntent } from "@/lib/interact";
import type { StoreDrilldownChartProps } from "./StoreDrilldownChartInner";

const loadStoreDrilldownInner = loadOnIntent(
  () => import("./StoreDrilldownChartInner"),
);
const StoreDrilldownDynamic = dynamic(loadStoreDrilldownInner, {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] text-sm text-[var(--ink-muted)]">
      Loading store timeline...
    </div>
  ),
});

export function StoreDrilldownChart(props: StoreDrilldownChartProps) {
  return (
    <div className="space-y-2.5">
      <IntentChartGate
        height={288}
        label="Store timeline chart loads on approach…"
        onPreload={() => void loadStoreDrilldownInner()}
      >
        <StoreDrilldownDynamic {...props} />
      </IntentChartGate>
      <details className="rounded-lg border border-[var(--border-sand)] bg-[var(--bg-paper-warm)] px-3 py-2 text-xs">
        <summary className="cursor-pointer font-semibold text-[var(--ink)]">
          View data as table ({props.daily.length} days)
        </summary>
        <div className="mt-2 max-h-60 overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-[var(--border-sand)] text-[var(--ink-muted)]">
                <th className="py-1 pr-3">Date</th>
                <th className="py-1 pr-3">Units sold</th>
                <th className="py-1 pr-3">Phantom</th>
                <th className="py-1 pr-3">Misplaced</th>
                <th className="py-1">Delisted</th>
              </tr>
            </thead>
            <tbody>
              {props.daily.map((d) => (
                <tr
                  key={d.date}
                  className="border-b border-[var(--border-subtle)] last:border-b-0"
                >
                  <td className="py-1 pr-3">{d.date}</td>
                  <td className="py-1 pr-3">{d.units_sold_total.toFixed(0)}</td>
                  <td className="py-1 pr-3">{d.phantom}</td>
                  <td className="py-1 pr-3">{d.misplaced}</td>
                  <td className="py-1">{d.delisted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
