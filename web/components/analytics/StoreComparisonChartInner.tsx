"use client";

import * as echarts from "echarts";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";
import type { StoreOverviewRow } from "@/lib/data";
import { getChartPalette } from "@/lib/tokens";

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
        textStyle: { color: pal.text },
      },
      legend: {
        top: 0,
        textStyle: { color: pal.text },
      },
      grid: {
        left: 96,
        right: 24,
        top: 38,
        bottom: 30,
      },
      xAxis: {
        type: "value",
        name: "Alerts",
        nameTextStyle: { color: pal.muted },
        axisLabel: { color: pal.muted },
        splitLine: { lineStyle: { color: pal.gridLine } },
      },
      yAxis: {
        type: "category",
        data: ordered.map((s) => s.store_id),
        axisLabel: {
          color: pal.text,
          fontFamily: "monospace",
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

    const handleResize = () => chart.resize();
    window.addEventListener("resize", handleResize);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => chart.resize())
        : null;
    observer?.observe(el);

    return () => {
      window.removeEventListener("resize", handleResize);
      observer?.disconnect();
      chart.dispose();
    };
  }, [stores, selectedStoreId, resolvedTheme]);

  const dynamicHeight = Math.max(260, Math.min(540, stores.length * 34 + 90));

  return (
    <div
      ref={containerRef}
      style={{ height: `${dynamicHeight}px` }}
      data-testid="analytics-store-chart"
      aria-label="Store alert breakdown horizontal stacked bar chart"
      className="w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-2"
    />
  );
}
