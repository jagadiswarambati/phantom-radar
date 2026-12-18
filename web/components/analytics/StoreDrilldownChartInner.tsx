"use client";

import * as echarts from "echarts";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";
import type { StoreDailyPoint } from "@/lib/data";
import { getChartPalette } from "@/lib/tokens";

export interface StoreDrilldownChartProps {
  daily: StoreDailyPoint[];
  storeId: string;
}

export default function StoreDrilldownChartInner({
  daily,
  storeId,
}: StoreDrilldownChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = containerRef.current;
    if (!el || daily.length === 0) {
      return;
    }

    const pal = getChartPalette(resolvedTheme);
    const chart = echarts.init(el);
    const hasBlank = daily.some((d) => d.blank > 0);
    const series = [
      {
        name: "Phantom",
        type: "bar",
        stack: "flags",
        yAxisIndex: 0,
        data: daily.map((d) => d.phantom),
        itemStyle: { color: pal.phantomBar },
      },
      {
        name: "Misplaced (hypothesis)",
        type: "bar",
        stack: "flags",
        yAxisIndex: 0,
        data: daily.map((d) => d.misplaced),
        itemStyle: { color: pal.misplacedBar },
      },
      {
        name: "Delisted",
        type: "bar",
        stack: "flags",
        yAxisIndex: 0,
        data: daily.map((d) => d.delisted),
        itemStyle: { color: pal.delistedBar },
      },
      ...(hasBlank
        ? [
            {
              name: "Unclassified",
              type: "bar",
              stack: "flags",
              yAxisIndex: 0,
              data: daily.map((d) => d.blank),
              itemStyle: { color: pal.usualRateLine },
            },
          ]
        : []),
      {
        name: "Total units sold",
        type: "line",
        yAxisIndex: 1,
        data: daily.map((d) => d.units_sold_total),
        smooth: false,
        symbolSize: 5,
        lineStyle: { color: pal.salesBar, width: 2.2 },
        itemStyle: { color: pal.salesBar },
      },
    ];

    chart.setOption({
      backgroundColor: "transparent",
      animationDuration: 220,
      tooltip: {
        trigger: "axis",
        backgroundColor: pal.surface,
        borderColor: pal.border,
        textStyle: { color: pal.text },
      },
      legend: {
        top: 0,
        textStyle: { color: pal.text },
      },
      grid: {
        left: 52,
        right: 52,
        top: 42,
        bottom: 34,
      },
      xAxis: {
        type: "category",
        data: daily.map((d) => d.date),
        axisLabel: { color: pal.muted, fontSize: 11 },
        axisLine: { lineStyle: { color: pal.border } },
      },
      yAxis: [
        {
          type: "value",
          name: "Flags / day",
          nameTextStyle: { color: pal.muted },
          axisLabel: { color: pal.muted },
          splitLine: { lineStyle: { color: pal.gridLine } },
        },
        {
          type: "value",
          name: "Units sold",
          nameTextStyle: { color: pal.muted },
          axisLabel: { color: pal.muted },
          splitLine: { show: false },
        },
      ],
      series,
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
  }, [daily, storeId, resolvedTheme]);

  return (
    <div
      ref={containerRef}
      data-testid="analytics-drilldown-chart"
      aria-label={`Daily units sold and alert counts for ${storeId}`}
      className="h-72 w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-2"
    />
  );
}
