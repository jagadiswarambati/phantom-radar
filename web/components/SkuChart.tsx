"use client";

import * as echarts from "echarts";
import { useEffect, useRef } from "react";
import type { SeriesPoint } from "@/lib/data";
import { CHART_COLORS, PALETTE } from "@/lib/tokens";

interface SkuChartProps {
  rows: SeriesPoint[];
  usualRate28d: number | null;
  silentRunDays: number;
}

export function SkuChart({ rows, usualRate28d, silentRunDays }: SkuChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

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
                color: CHART_COLORS.usualRateLine,
                type: "dashed" as const,
                width: 2,
              },
              label: {
                position: "insideStartTop" as const,
                formatter: `Usual 28d: ${usualRate28d.toFixed(1)}/d`,
                color: PALETTE.ink,
                backgroundColor: PALETTE.surface,
                padding: [2, 4],
              },
            },
          ]
        : [];

    chart.setOption({
      animationDuration: 250,
      tooltip: {
        trigger: "axis",
      },
      legend: {
        top: 0,
        textStyle: { color: PALETTE.ink },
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
        axisLabel: { color: PALETTE.inkMuted, fontSize: 11 },
      },
      yAxis: [
        {
          type: "value",
          name: "Units sold",
          nameTextStyle: { color: PALETTE.inkMuted },
          axisLabel: { color: PALETTE.inkMuted },
          splitLine: { lineStyle: { color: CHART_COLORS.gridLine } },
        },
        {
          type: "value",
          name: "System stock",
          nameTextStyle: { color: PALETTE.inkMuted },
          axisLabel: { color: PALETTE.inkMuted },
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
            color: CHART_COLORS.salesBar,
            borderRadius: [3, 3, 0, 0],
          },
          markArea: {
            silent: true,
            itemStyle: { color: CHART_COLORS.silentShade },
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
          lineStyle: { color: CHART_COLORS.stockLine, width: 2 },
          itemStyle: { color: CHART_COLORS.stockLine },
        },
        {
          name: "Promo day",
          type: "scatter",
          yAxisIndex: 0,
          data: promoDots,
          symbolSize: 9,
          itemStyle: {
            color: CHART_COLORS.promoDot,
            borderColor: PALETTE.ink,
            borderWidth: 1,
          },
        },
      ],
    });

    const handleResize = () => chart.resize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      chart.dispose();
    };
  }, [rows, usualRate28d, silentRunDays]);

  return (
    <div
      ref={containerRef}
      data-testid="sku-chart"
      aria-label="Sales versus system on-hand inventory chart"
      className="h-80 w-full rounded-lg border border-[#E2D2B5] bg-white p-2"
    />
  );
}
