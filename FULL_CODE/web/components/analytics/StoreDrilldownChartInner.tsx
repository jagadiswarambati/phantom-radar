"use client";

import { BarChart, LineChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";
import type { StoreDailyPoint } from "@/lib/data";
import { getChartPalette } from "@/lib/tokens";

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
]);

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
        symbolSize: 8,
        lineStyle: { color: pal.salesBar, width: 3 },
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
        textStyle: { color: pal.text, fontSize: 15 },
      },
      legend: {
        top: 0,
        textStyle: { color: pal.text, fontSize: 15 },
      },
      grid: {
        left: 64,
        right: 72,
        top: 52,
        bottom: 56,
      },
      xAxis: {
        type: "category",
        data: daily.map((d) => d.date),
        axisLabel: { color: pal.muted, fontSize: 14 },
        axisLine: { lineStyle: { color: pal.border } },
      },
      yAxis: [
        {
          type: "value",
          name: "Flags / day",
          nameTextStyle: { color: pal.muted, fontSize: 14 },
          axisLabel: { color: pal.muted, fontSize: 14 },
          splitLine: { lineStyle: { color: pal.gridLine } },
        },
        {
          type: "value",
          name: "Units sold",
          nameTextStyle: { color: pal.muted, fontSize: 14 },
          axisLabel: { color: pal.muted, fontSize: 14 },
          splitLine: { show: false },
        },
      ],
      series,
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
  }, [daily, storeId, resolvedTheme]);

  const summary = `Daily units sold and alert counts for store ${storeId} across ${daily.length} days.`;

  return (
    <div className="w-full">
      <div
        ref={containerRef}
        role="img"
        data-testid="analytics-drilldown-chart"
        aria-label={summary}
        className="h-96 w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-3"
      />
      <p className="sr-only">{summary}</p>
    </div>
  );
}
