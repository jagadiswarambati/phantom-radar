/** Bright, high-contrast retail palette and typography tokens (single source of truth). */

export const PALETTE = {
  paper: "#FFF7E8",
  paperWarm: "#FFF0D6",
  surface: "#FFFFFF",
  border: "#E2D2B5",
  ink: "#1B2335",
  inkMuted: "#4A5568",
  white: "#FFFFFF",
  /** Darkened from #FF5A44 to #C93320 so white body text passes WCAG AA >= 4.5:1. */
  tomato: "#C93320",
  tomatoAccent: "#FF5A44",
  tomatoSoft: "#FFE7E2",
  sunflower: "#FFC21F",
  sunflowerSoft: "#FFF4CC",
  grass: "#25B26B",
  grassSoft: "#E2F7EC",
  sky: "#2F9CFF",
  skySoft: "#E6F2FF",
  teal: "#12B5AB",
  tealSoft: "#E0F7F5",
  delisted: "#505A6E",
  delistedSoft: "#EDF0F5",
} as const;

export const CHART_COLORS = {
  salesBar: PALETTE.sky,
  stockLine: PALETTE.ink,
  usualRateLine: PALETTE.teal,
  silentShade: "rgba(255, 90, 68, 0.16)",
  promoDot: PALETTE.sunflower,
  gridLine: "#EFE2CB",
} as const;
