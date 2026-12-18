/** Bright Light and Warm Stockroom Dark palettes (single source of truth). */

export type ResolvedTheme = "light" | "dark";

export const LIGHT_PALETTE = {
  paper: "#FFF7E8",
  paperWarm: "#FFF0D6",
  surface: "#FFFFFF",
  surfaceHover: "#FFF9EE",
  border: "#E2D2B5",
  borderSubtle: "#F1E6D2",
  ink: "#1B2335",
  inkMuted: "#4A5568",
  white: "#FFFFFF",
  /** Darkened from #FF5A44 to #C93320 so white body text passes WCAG AA >= 4.5:1. */
  tomato: "#C93320",
  tomatoInk: "#FFFFFF",
  tomatoAccent: "#FF5A44",
  tomatoSoft: "#FFE7E2",
  sunflower: "#FFC21F",
  sunflowerBorder: "#D99B00",
  sunflowerSoft: "#FFF4CC",
  accentInk: "#1B2335",
  grass: "#25B26B",
  grassSoft: "#E2F7EC",
  sky: "#2F9CFF",
  skySoft: "#E6F2FF",
  teal: "#12B5AB",
  tealSoft: "#E0F7F5",
  delisted: "#505A6E",
  delistedInk: "#FFFFFF",
  delistedSoft: "#EDF0F5",
  gridLine: "#EFE2CB",
} as const;

export const DARK_PALETTE = {
  paper: "#14171F",
  paperWarm: "#242A37",
  surface: "#1C212C",
  surfaceHover: "#262D3B",
  border: "#3A4254",
  borderSubtle: "#2C3343",
  ink: "#F4EEDF",
  inkMuted: "#A9B0BF",
  white: "#FFFFFF",
  tomato: "#FF7A66",
  tomatoInk: "#14171F",
  tomatoAccent: "#FF7A66",
  tomatoSoft: "#3B2224",
  sunflower: "#FFCB47",
  sunflowerBorder: "#FFCB47",
  sunflowerSoft: "#362C19",
  accentInk: "#14171F",
  grass: "#3CC283",
  grassSoft: "#193529",
  sky: "#5BB2FF",
  skySoft: "#192F45",
  teal: "#2CC5BB",
  tealSoft: "#163536",
  delisted: "#939DB2",
  delistedInk: "#14171F",
  delistedSoft: "#2A303E",
  gridLine: "#2C3343",
} as const;

export const PALETTE = LIGHT_PALETTE;

export const CHART_COLORS = {
  salesBar: LIGHT_PALETTE.sky,
  stockLine: LIGHT_PALETTE.ink,
  usualRateLine: LIGHT_PALETTE.teal,
  silentShade: "rgba(255, 90, 68, 0.16)",
  promoDot: LIGHT_PALETTE.sunflower,
  gridLine: LIGHT_PALETTE.gridLine,
} as const;

export function getChartPalette(theme: ResolvedTheme) {
  const p = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  return {
    background: "transparent",
    text: p.ink,
    muted: p.inkMuted,
    surface: p.surface,
    border: p.border,
    gridLine: p.gridLine,
    salesBar: p.sky,
    stockLine: p.ink,
    usualRateLine: p.teal,
    phantomBar: p.tomato,
    misplacedBar: p.sunflower,
    delistedBar: p.delisted,
    silentShade:
      theme === "dark"
        ? "rgba(255, 122, 102, 0.20)"
        : "rgba(255, 90, 68, 0.16)",
    promoDot: p.sunflower,
  };
}
