/** RFC-4180 CSV exporter with spreadsheet formula-injection neutralization. */

import type { StoreOverviewRow } from "@/lib/data";

const FORMULA_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  let text = String(value);
  if (
    text.length > 0 &&
    FORMULA_PREFIXES.some((prefix) => text.startsWith(prefix))
  ) {
    text = `'${text}`;
  }
  if (
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function buildStoresOverviewCsv(rows: StoreOverviewRow[]): string {
  const headers = [
    "store_id",
    "name",
    "store_format",
    "region",
    "city",
    "state",
    "label_split",
    "units_sold_total",
    "flagged_total",
    "phantom",
    "misplaced",
    "delisted",
    "blank",
    "mean_confidence",
    "flags_per_1000_units",
    "dev_hit_rate",
  ];
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.store_id,
        row.name,
        row.store_format,
        row.region,
        row.city ?? "",
        row.state ?? "",
        row.label_split ?? "",
        row.units_sold_total.toFixed(2),
        row.flagged_total,
        row.phantom,
        row.misplaced,
        row.delisted,
        row.blank,
        row.mean_confidence.toFixed(4),
        row.flags_per_1000_units !== null &&
        row.flags_per_1000_units !== undefined
          ? row.flags_per_1000_units.toFixed(3)
          : "",
        row.dev_hit_rate !== null && row.dev_hit_rate !== undefined
          ? row.dev_hit_rate.toFixed(4)
          : "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
