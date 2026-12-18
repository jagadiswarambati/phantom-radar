"use client";

import * as echarts from "echarts";
import { useEffect, useRef } from "react";
import { useTheme } from "@/components/ThemeProvider";
import type { SeriesPoint } from "@/lib/data";
import { getChartPalette } from "@/lib/tokens";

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
                width: 2,
              },
              label: {
                position: "insideStartTop" as const,
                formatter: `Usual 28d: ${usualRate28d.toFixed(1)}/d`,
                color: pal.text,
                backgroundColor: pal.surface,
                borderColor: pal.border,
                borderWidth: 1,
                borderRadius: 4,
                padding: [2, 6],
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
        textStyle: { color: pal.text },
      },
      legend: {
        top: 0,
        textStyle: { color: pal.text },
      },
      grid: {
        left: 48,
        right: 56,
        top: 42,
        bottom: 42,
      },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { color: pal.muted, fontSize: 11 },
        axisLine: { lineStyle: { color: pal.border } },
      },
      yAxis: [
        {
          type: "value",
          name: "Units sold",
          nameTextStyle: { color: pal.muted },
          axisLabel: { color: pal.muted },
          splitLine: { lineStyle: { color: pal.gridLine } },
        },
        {
          type: "value",
          name: "System stock",
          nameTextStyle: { color: pal.muted },
          axisLabel: { color: pal.muted },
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
          symbolSize: 5,
          lineStyle: { color: pal.stockLine, width: 2 },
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
  }, [rows, usualRate28d, silentRunDays, resolvedTheme]);

  return (
    <div
      ref={containerRef}
      data-testid="sku-chart"
      aria-label="Sales versus system on-hand inventory chart"
      className="h-80 w-full rounded-lg border border-[var(--border-sand)] bg-[var(--bg-surface)] p-2"
    />
  );
}
