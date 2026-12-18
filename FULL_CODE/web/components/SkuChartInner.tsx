"use client";

import { BarChart, LineChart, ScatterChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";
import type { SeriesPoint } from "@/lib/data";
import { getChartPalette } from "@/lib/tokens";

echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export interface SkuChartProps {
  rows: SeriesPoint[];
  usualRate28d: number | null;
  silentRunDays: number;
}

export default function SkuChartInner({
  rows,
  usualRate28d,
  silentRunDays,
}: SkuChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const pal = getChartPalette(resolvedTheme);
    const chart = echarts.init(el);
    const dates = rows.map((r) => r.date);
    const sales = rows.map((r) =>
      r.units_sold === null ? null : r.units_sold,
    );
    const onHand = rows.map((r) =>
      r.on_hand_eod === null ? null : r.on_hand_eod,
    );
    const promoDots = rows.map((r) =>
      r.on_promo ? (r.units_sold ?? 0) : null,
    );

    const markAreas: [[{ xAxis: string }, { xAxis: string }]] | [] =
      silentRunDays > 0 && dates.length > 0
        ? [
            [
              {
                xAxis:
                  dates[Math.max(0, dates.length - silentRunDays)] ?? dates[0],
              },
              { xAxis: dates[dates.length - 1] ?? "" },
            ],
          ]
        : [];

    const markLines =
      usualRate28d !== null
        ? [
            {
              yAxis: usualRate28d,
              name: "Usual 28d rate",
              lineStyle: {
                color: pal.usualRateLine,
                type: "dashed" as const,
                width: 2.5,
              },
              label: {
                position: "insideStartTop" as const,
                formatter: `Usual 28d: ${usualRate28d.toFixed(1)}/d`,
                color: pal.text,
                fontSize: 14,
                backgroundColor: pal.surface,
                borderColor: pal.border,
                borderWidth: 1,
                borderRadius: 4,
                padding: [3, 8],
              },
            },
          ]
        : [];

    chart.setOption({
      backgroundColor: "transparent",
      animationDuration: 250,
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
        data: dates,
        axisLabel: { color: pal.muted, fontSize: 14 },
        axisLine: { lineStyle: { color: pal.border } },
      },
      yAxis: [
        {
          type: "value",
          name: "Units sold",
          nameTextStyle: { color: pal.muted, fontSize: 14 },
          axisLabel: { color: pal.muted, fontSize: 14 },
          splitLine: { lineStyle: { color: pal.gridLine } },
        },
        {
          type: "value",
          name: "System stock",
          nameTextStyle: { color: pal.muted, fontSize: 14 },
          axisLabel: { color: pal.muted, fontSize: 14 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "Daily units sold",
          type: "bar",
          yAxisIndex: 0,
          data: sales,
          itemStyle: {
            color: pal.salesBar,
            borderRadius: [3, 3, 0, 0],
          },
          markArea: {
            silent: true,
            itemStyle: { color: pal.silentShade },
            data: markAreas,
          },
          markLine: {
            symbol: ["none", "none"],
            data: markLines,
          },
        },
        {
          name: "System on-hand",
          type: "line",
          yAxisIndex: 1,
          data: onHand,
          smooth: false,
          symbolSize: 8,
          lineStyle: { color: pal.stockLine, width: 3 },
          itemStyle: { color: pal.stockLine },
        },
        {
          name: "Promo day",
          type: "scatter",
          yAxisIndex: 0,
          data: promoDots,
          symbolSize: 9,
          itemStyle: {
            color: pal.promoDot,
            borderColor: pal.text,
            borderWidth: 1,
          },
        },
      ],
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
  }, [rows, usualRate28d, silentRunDays, resolvedTheme]);

  const summary = `Sales versus system on-hand inventory across ${rows.length} days (${silentRunDays} silent run days${usualRate28d !== null ? `, usual 28-day rate ${usualRate28d.toFixed(1)} units/day` : ""}).`;

  return (
    <div className="w-full">
      <div
        ref={containerRef}
        role="img"
        data-testid="sku-chart"
        aria-label={summary}
        className="h-96 w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-3"
      />
      <p className="sr-only">{summary}</p>
    </div>
  );
}
