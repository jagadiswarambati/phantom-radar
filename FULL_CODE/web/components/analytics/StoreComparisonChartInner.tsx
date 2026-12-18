"use client";

import { BarChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";
import type { StoreOverviewRow } from "@/lib/data";
import { getChartPalette } from "@/lib/tokens";

echarts.use([
  BarChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export interface StoreComparisonChartProps {
  stores: StoreOverviewRow[];
  selectedStoreId: string;
  onSelectStore?: (storeId: string) => void;
}

export default function StoreComparisonChartInner({
  stores,
  selectedStoreId,
  onSelectStore,
}: StoreComparisonChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { resolvedTheme } = useTheme();
  const onSelectRef = useRef(onSelectStore);

  useEffect(() => {
    onSelectRef.current = onSelectStore;
  }, [onSelectStore]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || stores.length === 0) {
      return;
    }

    const pal = getChartPalette(resolvedTheme);
    const ordered = [...stores].reverse();
    const chart = echarts.init(el);
    const hasBlank = ordered.some((s) => s.blank > 0);
    const series = [
      {
        name: "Phantom",
        type: "bar",
        stack: "flags",
        data: ordered.map((s) => s.phantom),
        itemStyle: { color: pal.phantomBar },
      },
      {
        name: "Misplaced (hypothesis)",
        type: "bar",
        stack: "flags",
        data: ordered.map((s) => s.misplaced),
        itemStyle: { color: pal.misplacedBar },
      },
      {
        name: "Delisted",
        type: "bar",
        stack: "flags",
        data: ordered.map((s) => s.delisted),
        itemStyle: { color: pal.delistedBar },
      },
      ...(hasBlank
        ? [
            {
              name: "Unclassified",
              type: "bar",
              stack: "flags",
              data: ordered.map((s) => s.blank),
              itemStyle: { color: pal.usualRateLine },
            },
          ]
        : []),
    ];

    chart.setOption({
      backgroundColor: "transparent",
      animationDuration: 220,
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: pal.surface,
        borderColor: pal.border,
        textStyle: { color: pal.text, fontSize: 15 },
      },
      legend: {
        top: 0,
        textStyle: { color: pal.text, fontSize: 15 },
      },
      grid: {
        left: 108,
        right: 32,
        top: 48,
        bottom: 56,
      },
      xAxis: {
        type: "value",
        name: "Alerts",
        nameTextStyle: { color: pal.muted, fontSize: 14 },
        axisLabel: { color: pal.muted, fontSize: 14 },
        splitLine: { lineStyle: { color: pal.gridLine } },
      },
      yAxis: {
        type: "category",
        data: ordered.map((s) => s.store_id),
        axisLabel: {
          color: pal.text,
          fontFamily: "monospace",
          fontSize: 14,
          fontWeight: 600,
          formatter: (val: string) =>
            val === selectedStoreId ? `▶ ${val}` : val,
        },
        axisLine: { lineStyle: { color: pal.border } },
      },
      series,
    });

    chart.on("click", (params) => {
      if (typeof params.name === "string" && onSelectRef.current) {
        const cleanId = params.name.replace(/^▶\s*/, "");
        onSelectRef.current(cleanId);
      }
    });

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => chart.resize())
        : null;
    observer?.observe(el);

    return () => {
      observer?.disconnect();
      chart.dispose();
    };
  }, [stores, selectedStoreId, resolvedTheme]);

  const dynamicHeight = Math.max(384, Math.min(620, stores.length * 40 + 110));
  const summary = `Horizontal stacked bar chart comparing alert breakdowns across ${stores.length} stores (selected store: ${selectedStoreId}).`;

  return (
    <div className="w-full">
      <div
        ref={containerRef}
        role="img"
        style={{ height: `${dynamicHeight}px` }}
        data-testid="analytics-store-chart"
        aria-label={summary}
        className="w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-3"
      />
      <p className="sr-only">{summary}</p>
    </div>
  );
}
