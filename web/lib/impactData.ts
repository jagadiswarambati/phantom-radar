/**
 * Static, repo-verified rupee-impact data & deterministic scenario calculator
 * derived strictly from `reports/impact.json`, `docs/IMPACT.md`, and `server/engine/impact.py`.
 * Zero runtime/CI file reads outside `web/`, zero guessed figures.
 */

export type InputKind = "DATA" | "ASSUMPTION";

export interface ImpactInputItem {
  name: string;
  label: string;
  value: number;
  unit: string;
  kind: InputKind;
  source: string;
  lowBand: number | null;
  highBand: number | null;
}

export interface ScopeImpactSummary {
  scopeLabel: string;
  nStores: number;
  usesStoreSimilarityAssumption: boolean;
  availablePositiveEpisodes: number;
  totalChecks: number;
  hitFlags: number;
  falseOrDecoyChecks: number;
  episodesCaught: number;
  episodeCatchShare: number;
  recoverableDaysPerEpisode: number;
  dailyUnitsPerEpisode: number;
  unitMarginInr: number;
  recoveredMarginInr: number;
  verificationCostInr: number;
  netRecoveredInr: number;
  roiMultiple: number;
  costPerCaughtEpisodeInr: number;
}

export interface PrecomputedMonteCarloBand {
  scopeLabel: string;
  seed: number;
  nSimulations: number;
  netMinInr: number;
  netP5Inr: number;
  netP25Inr: number;
  netP50Inr: number;
  netMeanInr: number;
  netP75Inr: number;
  netP95Inr: number;
  netMaxInr: number;
  recoveredP5Inr: number;
  recoveredP50Inr: number;
  recoveredP95Inr: number;
  costP5Inr: number;
  costP95Inr: number;
  probPositiveNet: number;
}

export interface SensitivityRowData {
  parameter: string;
  label: string;
  kind: InputKind;
  unit: string;
  lowValue: number;
  baseValue: number;
  highValue: number;
  netAtLowInr: number;
  netAtBaseInr: number;
  netAtHighInr: number;
  swingInr: number;
  affectedOutputs: string;
}

export interface BenchmarkVariantComparison {
  name: string;
  precisionAt20: number;
  source: string;
  chainEpisodesCaught: number;
  chainRecoveredMarginInr: number;
  chainVerificationCostInr: number;
  chainNetRecoveredInr: number;
}

export interface ImpactDataInputs {
  positiveEpisodeStartsPerStoreYear: number;
  usualDailyUnits: number;
  unitMarginInr: number;
  recoverableDaysPerEpisode: number;
  precisionAt20: number;
  flagsPerCaughtEpisode: number;
  devLabelledStores: number;
  totalChainStores: number;
}

export interface ImpactAssumptions {
  checksPerStorePerYear: number;
  minutesPerCheck: number;
  wagePerHourInr: number;
  substitutionRate: number;
  recoveryRate: number;
  storeSimilarityScale: number;
}

export const IMPACT_PROVENANCE = {
  datasetName: "R1 official synthetic pack, dev labels",
  datasetSha256:
    "23f05dbbad1a74ad291ff80606a8ed28ccaf145ca252417fbf5cb3a992ce9825",
  trackedSkus: 800,
  devStores: 13,
  totalStores: 25,
  devWindowDays: 91,
  devWindowRange: "2026-06-04 .. 2026-09-02",
  annualisationNote: "2,729 starts in 91 dev days × (365 / 91 = 4.0110x)",
  impactPrecisionAt20: 0.5064,
  impactPrecisionSource:
    "Out-of-sample 5-fold store-grouped CV (held-out stores >= 2026-07-26)",
  fullDevReportPrecisionAt20: 0.5872,
  fullDevReportSource:
    "reports/r1_dev_score.json (full 91-day dev run; impact.json uses conservative CV figure 0.5064)",
  scopeCaveat:
    "Tracked catalog covers 800 packaged SKUs only (excludes loose fresh produce, milk, or bread). All measured labels come from the 13 dev_labelled synthetic stores; the 12 test_hidden stores are never inspected.",
} as const;

export const BASE_DATA_INPUTS: ImpactDataInputs = {
  positiveEpisodeStartsPerStoreYear: 10945.99 / 13, // 841.9992 (rounds to 842.0 in report)
  usualDailyUnits: 2.1001,
  unitMarginInr: 16.3293,
  recoverableDaysPerEpisode: 14.889977135192618, // unrounded days_without_detection - days_to_first_flag (displays 14.89)
  precisionAt20: 48058.31 / 94900.0, // 0.506410 (rounds to 0.5064 in CV validation)
  flagsPerCaughtEpisode: 48058.31 / 3331.53, // 14.4253 (rounds to 14.43)
  devLabelledStores: 13,
  totalChainStores: 25,
};

export const BASE_ASSUMPTIONS: ImpactAssumptions = {
  checksPerStorePerYear: 7300,
  minutesPerCheck: 1.5,
  wagePerHourInr: 180,
  substitutionRate: 0.25,
  recoveryRate: 0.7,
  storeSimilarityScale: 1.0,
};

export const IMPACT_TAGGED_INPUTS: ImpactInputItem[] = [
  {
    name: "positive_episode_starts_per_store_year",
    label: "Positive episode starts / store / year",
    value: 842.0,
    unit: "episodes / store / yr",
    kind: "DATA",
    source: "dev_labels.csv (2,729 starts / 13 dev stores × 365 / 91d)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "usual_daily_units",
    label: "Usual pre-episode daily units of caught SKUs",
    value: 2.1001,
    unit: "units / day",
    kind: "DATA",
    source: "daily_sales_inventory.parquet (28d positive-stock mean prior)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "unit_margin_inr",
    label: "Covariance-clean unit margin (INR / unit)",
    value: 16.33,
    unit: "INR / unit",
    kind: "DATA",
    source:
      "sku_master.csv rate-weighted E[rate×margin]/E[rate] (unweighted mean INR 33.81; catalog mean INR 35.30)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "days_without_detection",
    label: "Mean episode duration without detection",
    value: 20.51,
    unit: "days",
    kind: "DATA",
    source: "dev_labels.csv (caught phantom + misplaced duration)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "days_to_first_flag",
    label: "Mean days to first flag with Phantom Radar",
    value: 5.62,
    unit: "days",
    kind: "DATA",
    source: "Backtest / dev predictions matched against dev_labels.csv",
    lowBand: null,
    highBand: null,
  },
  {
    name: "precision_at_20",
    label: "Out-of-sample precision@20",
    value: 0.5064,
    unit: "fraction (0..1)",
    kind: "DATA",
    source:
      "Out-of-sample 5-fold store-grouped CV (held-out stores >= 2026-07-26)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "flags_per_caught_episode",
    label: "Mean hit flags per distinct caught episode",
    value: 14.43,
    unit: "flags / episode",
    kind: "DATA",
    source: "Dev evaluation (under non-reactive official repeat policy)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "dev_labelled_stores",
    label: "Public dev labelled stores",
    value: 13,
    unit: "stores",
    kind: "DATA",
    source: "store_master.csv (label_split = dev_labelled)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "total_chain_stores",
    label: "Total chain stores",
    value: 25,
    unit: "stores",
    kind: "DATA",
    source: "store_master.csv (13 dev + 12 test_hidden)",
    lowBand: null,
    highBand: null,
  },
  {
    name: "checks_per_store_per_year",
    label: "Physical shelf checks / store / year",
    value: 7300,
    unit: "checks / store / yr",
    kind: "ASSUMPTION",
    source: "Operational cadence (up to 20 slots/day × 365 days)",
    lowBand: 5200,
    highBand: 7300,
  },
  {
    name: "minutes_per_check",
    label: "Associate time per shelf check",
    value: 1.5,
    unit: "minutes / check",
    kind: "ASSUMPTION",
    source: "Floor-walk assumption (walk aisle, scan barcode, verify shelf)",
    lowBand: 1.0,
    highBand: 3.0,
  },
  {
    name: "wage_per_hour_inr",
    label: "Store associate loaded hourly wage",
    value: 180,
    unit: "INR / hour",
    kind: "ASSUMPTION",
    source: "Assumed urban Indian retail associate wage",
    lowBand: 120,
    highBand: 260,
  },
  {
    name: "substitution_rate",
    label: "Customer substitution rate",
    value: 0.25,
    unit: "fraction (0..1)",
    kind: "ASSUMPTION",
    source: "Share of shoppers switching to another SKU when shelf is empty",
    lowBand: 0.1,
    highBand: 0.45,
  },
  {
    name: "recovery_rate",
    label: "Verified shelf recovery rate",
    value: 0.7,
    unit: "fraction (0..1)",
    kind: "ASSUMPTION",
    source: "Share of confirmed phantom shelves fixed & reordered promptly",
    lowBand: 0.5,
    highBand: 0.9,
  },
  {
    name: "store_similarity_scale",
    label: "Unseen-store similarity factor (13 -> 25 scaling)",
    value: 1.0,
    unit: "multiplier",
    kind: "ASSUMPTION",
    source:
      "Assumes the 12 test_hidden stores behave similarly to the 13 dev stores",
    lowBand: 0.8,
    highBand: 1.15,
  },
];

export const DEV_STORES_BASELINE_SUMMARY: ScopeImpactSummary = {
  scopeLabel: "13 dev stores (measured)",
  nStores: 13,
  usesStoreSimilarityAssumption: false,
  availablePositiveEpisodes: 10945.99,
  totalChecks: 94900,
  hitFlags: 48058.31,
  falseOrDecoyChecks: 46841.69,
  episodesCaught: 3331.53,
  episodeCatchShare: 0.3044,
  recoverableDaysPerEpisode: 14.89,
  dailyUnitsPerEpisode: 2.1001,
  unitMarginInr: 16.3293,
  recoveredMarginInr: 893109.29,
  verificationCostInr: 427050.0,
  netRecoveredInr: 466059.29,
  roiMultiple: 2.091,
  costPerCaughtEpisodeInr: 128.18,
};

export const CHAIN_SCALED_BASELINE_SUMMARY: ScopeImpactSummary = {
  scopeLabel: "25 stores (chain-scaled, ASSUMPTION)",
  nStores: 25,
  usesStoreSimilarityAssumption: true,
  availablePositiveEpisodes: 21049.98,
  totalChecks: 182500,
  hitFlags: 92419.83,
  falseOrDecoyChecks: 90080.17,
  episodesCaught: 6406.78,
  episodeCatchShare: 0.3044,
  recoverableDaysPerEpisode: 14.89,
  dailyUnitsPerEpisode: 2.1001,
  unitMarginInr: 16.3293,
  recoveredMarginInr: 1717517.86,
  verificationCostInr: 821250.0,
  netRecoveredInr: 896267.86,
  roiMultiple: 2.091,
  costPerCaughtEpisodeInr: 128.18,
};

export const DEV_MONTE_CARLO_BAND: PrecomputedMonteCarloBand = {
  scopeLabel: "13 dev stores (measured DATA + ASSUMPTION bands)",
  seed: 20260903,
  nSimulations: 5000,
  netMinInr: -341535.51,
  netP5Inr: -5267.58,
  netP25Inr: 184008.4,
  netP50Inr: 308552.05,
  netMeanInr: 302966.07,
  netP75Inr: 427444.89,
  netP95Inr: 593149.56,
  netMaxInr: 891832.1,
  recoveredP5Inr: 582007.81,
  recoveredP50Inr: 784758.79,
  recoveredP95Inr: 1027384.19,
  costP5Inr: 294481.29,
  costP95Inr: 750614.4,
  probPositiveNet: 0.9472,
};

export const CHAIN_MONTE_CARLO_BAND: PrecomputedMonteCarloBand = {
  scopeLabel: "25 stores (chain-scaled, ASSUMPTION)",
  seed: 20260903,
  nSimulations: 5000,
  netMinInr: -620574.54,
  netP5Inr: -26391.02,
  netP25Inr: 341201.24,
  netP50Inr: 578236.14,
  netMeanInr: 570418.7,
  netP75Inr: 812059.24,
  netP95Inr: 1135693.72,
  netMaxInr: 1775547.08,
  recoveredP5Inr: 1113965.01,
  recoveredP50Inr: 1496685.31,
  recoveredP95Inr: 1957835.76,
  costP5Inr: 566310.18,
  costP95Inr: 1443489.23,
  probPositiveNet: 0.9432,
};

export const SENSITIVITY_TABLE: SensitivityRowData[] = [
  {
    parameter: "minutes_per_check",
    label: "Minutes per shelf check",
    kind: "ASSUMPTION",
    unit: "minutes",
    lowValue: 1.0,
    baseValue: 1.5,
    highValue: 3.0,
    netAtLowInr: 1170017.86,
    netAtBaseInr: 896267.86,
    netAtHighInr: 75017.86,
    swingInr: 1095000.0,
    affectedOutputs: "verification_cost, net",
  },
  {
    parameter: "recovery_rate",
    label: "Verified shelf recovery rate",
    kind: "ASSUMPTION",
    unit: "fraction",
    lowValue: 0.5,
    baseValue: 0.7,
    highValue: 0.9,
    netAtLowInr: 405548.47,
    netAtBaseInr: 896267.86,
    netAtHighInr: 1386987.25,
    swingInr: 981438.78,
    affectedOutputs: "recovered_margin, net",
  },
  {
    parameter: "substitution_rate",
    label: "Customer substitution rate",
    kind: "ASSUMPTION",
    unit: "fraction",
    lowValue: 0.1,
    baseValue: 0.25,
    highValue: 0.45,
    netAtLowInr: 1239771.44,
    netAtBaseInr: 896267.86,
    netAtHighInr: 438263.1,
    swingInr: 801508.34,
    affectedOutputs: "recovered_margin, net",
  },
  {
    parameter: "wage_per_hour_inr",
    label: "Associate hourly wage",
    kind: "ASSUMPTION",
    unit: "INR/hr",
    lowValue: 120.0,
    baseValue: 180.0,
    highValue: 260.0,
    netAtLowInr: 1170017.86,
    netAtBaseInr: 896267.86,
    netAtHighInr: 531267.86,
    swingInr: 638750.0,
    affectedOutputs: "verification_cost, net",
  },
  {
    parameter: "store_similarity_scale",
    label: "13->25 store similarity factor",
    kind: "ASSUMPTION",
    unit: "multiplier",
    lowValue: 0.8,
    baseValue: 1.0,
    highValue: 1.15,
    netAtLowInr: 731386.15,
    netAtBaseInr: 896267.86,
    netAtHighInr: 1019929.15,
    swingInr: 288543.0,
    affectedOutputs: "unseen-store recovered_margin, net",
  },
  {
    parameter: "checks_per_store_per_year",
    label: "Checks per store per year",
    kind: "ASSUMPTION",
    unit: "checks/yr",
    lowValue: 5200.0,
    baseValue: 7300.0,
    highValue: 7300.0,
    netAtLowInr: 638437.38,
    netAtBaseInr: 896267.86,
    netAtHighInr: 896267.86,
    swingInr: 257830.48,
    affectedOutputs: "recovered_margin, verification_cost, net",
  },
];

export const BENCHMARK_IMPACT_COMPARISON: BenchmarkVariantComparison[] = [
  {
    name: "Official baseline.py (N=7)",
    precisionAt20: 0.3965,
    source: "Dev pack baseline.py backtest",
    chainEpisodesCaught: 5016.17,
    chainRecoveredMarginInr: 1344724.81,
    chainVerificationCostInr: 821250.0,
    chainNetRecoveredInr: 523474.81,
  },
  {
    name: "Phantom Radar Rules (Prompt 8)",
    precisionAt20: 0.4466,
    source: "5-fold held-out stores CV",
    chainEpisodesCaught: 5650.7,
    chainRecoveredMarginInr: 1514828.3,
    chainVerificationCostInr: 821250.0,
    chainNetRecoveredInr: 693578.3,
  },
  {
    name: "Phantom Radar Learned (Prompt 9B)",
    precisionAt20: 0.5064,
    source: "5-fold held-out stores CV",
    chainEpisodesCaught: 6406.78,
    chainRecoveredMarginInr: 1717517.86,
    chainVerificationCostInr: 821250.0,
    chainNetRecoveredInr: 896267.86,
  },
];

/**
 * Pure deterministic formula mirroring `server/engine/impact.py::evaluate_scope_impact`.
 */
export function computeScenarioImpact(
  data: ImpactDataInputs,
  overrides: Partial<ImpactAssumptions>,
  options: {
    nStores: number;
    applySimilarityScale: boolean;
    scopeLabel: string;
  },
): ScopeImpactSummary {
  const assumptions: ImpactAssumptions = {
    ...BASE_ASSUMPTIONS,
    ...overrides,
  };
  const nStores = Math.max(1, options.nStores);
  const simScale = options.applySimilarityScale
    ? Math.max(0, assumptions.storeSimilarityScale)
    : 1.0;
  const unseenStores = options.applySimilarityScale
    ? Math.max(0, nStores - data.devLabelledStores)
    : 0;
  const knownStores = nStores - unseenStores;
  const effectiveStoresRatio =
    (knownStores + unseenStores * simScale) / nStores;

  const availablePositiveEpisodes =
    data.positiveEpisodeStartsPerStoreYear *
    (knownStores + unseenStores * simScale);
  const totalChecks = Math.max(0, assumptions.checksPerStorePerYear) * nStores;
  const hitFlags = totalChecks * data.precisionAt20 * effectiveStoresRatio;
  const falseOrDecoyChecks = Math.max(0, totalChecks - hitFlags);

  const rawCaught =
    totalChecks > 0 && data.flagsPerCaughtEpisode > 0
      ? hitFlags / data.flagsPerCaughtEpisode
      : 0;
  const episodesCaught = Math.min(availablePositiveEpisodes, rawCaught);
  const episodeCatchShare =
    availablePositiveEpisodes > 0
      ? episodesCaught / availablePositiveEpisodes
      : 0;

  const recoverableDaysPerEpisode = Math.max(0, data.recoverableDaysPerEpisode);
  const recoveryRate = Math.min(1, Math.max(0, assumptions.recoveryRate));
  const substitutionRate = Math.min(
    1,
    Math.max(0, assumptions.substitutionRate),
  );
  const minutesPerCheck = Math.max(0, assumptions.minutesPerCheck);
  const wagePerHourInr = Math.max(0, assumptions.wagePerHourInr);

  const recoveredMarginInr =
    episodesCaught *
    recoverableDaysPerEpisode *
    data.usualDailyUnits *
    data.unitMarginInr *
    (1 - substitutionRate) *
    recoveryRate;

  const verificationCostInr =
    totalChecks * (minutesPerCheck / 60) * wagePerHourInr;

  const netRecoveredInr = recoveredMarginInr - verificationCostInr;
  const roiMultiple =
    verificationCostInr > 0 ? recoveredMarginInr / verificationCostInr : 0;
  const costPerCaughtEpisodeInr =
    episodesCaught > 0 ? verificationCostInr / episodesCaught : 0;

  return {
    scopeLabel: options.scopeLabel,
    nStores,
    usesStoreSimilarityAssumption: options.applySimilarityScale,
    availablePositiveEpisodes: Number(availablePositiveEpisodes.toFixed(2)),
    totalChecks: Number(totalChecks.toFixed(2)),
    hitFlags: Number(hitFlags.toFixed(2)),
    falseOrDecoyChecks: Number(falseOrDecoyChecks.toFixed(2)),
    episodesCaught: Number(episodesCaught.toFixed(2)),
    episodeCatchShare: Number(episodeCatchShare.toFixed(4)),
    recoverableDaysPerEpisode: Number(recoverableDaysPerEpisode.toFixed(4)),
    dailyUnitsPerEpisode: Number(data.usualDailyUnits.toFixed(4)),
    unitMarginInr: Number(data.unitMarginInr.toFixed(4)),
    recoveredMarginInr: Number(recoveredMarginInr.toFixed(2)),
    verificationCostInr: Number(verificationCostInr.toFixed(2)),
    netRecoveredInr: Number(netRecoveredInr.toFixed(2)),
    roiMultiple: Number(roiMultiple.toFixed(3)),
    costPerCaughtEpisodeInr: Number(costPerCaughtEpisodeInr.toFixed(2)),
  };
}
