/**
 * Repo-verified single source of truth for `/app/architecture`.
 * Every count, score, module path, and threshold is taken directly from
 * tracked repo docs, ADRs, and report JSON artifacts.
 */

export const PROVENANCE_LABEL =
  "organisers synthetic pack · dev labels · 12 test-store labels hidden";

export interface MetricBadge {
  label: string;
  value: string;
  tag: "DATA" | "ASSUMPTION" | "GATE" | "PROOF";
}

export interface PipelineStage {
  id: string;
  order: number;
  label: string;
  shortSubtitle: string;
  zone: string;
  files: string[];
  whatHappensInside: string[];
  keyInvariant: string;
  pitchCue: string;
  proofRoute?: string;
  proofLabel?: string;
  metrics: MetricBadge[];
}

export interface CausalTraceStep {
  step: number;
  title: string;
  module: string;
  allowedUpTo: string;
  blocked: string;
  input: string;
  transformation: string;
  output: string;
  invariant: string;
}

export interface InsightPillar {
  id: string;
  code: string;
  title: string;
  module: string;
  honestyTag: string;
  inputs: string[];
  logic: string;
  output: string;
}

export interface RuntimePathSpec {
  id: string;
  badge: string;
  title: string;
  entrypoint: string;
  databaseRequired: string;
  audience: string;
  howItWorks: string[];
}

export interface SecurityLayerItem {
  layer: string;
  control: string;
  files: string[];
  detail: string;
}

export type RepoArea = "engine" | "cli" | "app" | "web" | "scripts";

export interface RepoModuleEntry {
  area: RepoArea;
  path: string;
  responsibility: string;
}

export interface PresenterChecklistItem {
  id: string;
  order: number;
  topic: string;
  sayThis: string;
  jumpHref: string;
  jumpLabel: string;
}

export interface BenchmarkMetricBar {
  id: string;
  label: string;
  precisionAt20: number;
  rowRecall: number;
  episodeRecall: number;
  delistedShare: number;
  source: string;
}

export const DATA_PACK_FACTS = {
  totalRows: "7,970,112",
  dateRange: "2025-04-01 .. 2026-09-30 (548 days)",
  devWindow: "2026-06-04 .. 2026-09-02 (91 days, 1,183 store-days)",
  testWindow: "2026-09-03 .. 2026-09-30 (28 days, labels hidden)",
  storesTotal: 25,
  storesDev: 13,
  storesTestHidden: 12,
  skusTotal: 800,
  stockedPairs: "14,544",
  missingOnHandNulls: "4,987 (incl. 6 whole-store feed outages)",
  closedStoreDays: 19,
  zeroStockShare: "2.2052%",
  promoCoverage: "12.9813%",
  duplicateKeys: 0,
  negativeValues: 0,
} as const;

export const DEV_SCORE_COMPARISON: BenchmarkMetricBar[] = [
  {
    id: "baseline",
    label: "Organisers Baseline (baseline.py)",
    precisionAt20: 0.3965,
    rowRecall: 0.4051,
    episodeRecall: 0.1991,
    delistedShare: 0.052,
    source: "reports/baseline_eval/score.json (1,183 dev store-days)",
  },
  {
    id: "engine",
    label: "Phantom Radar Engine (Learned Gate ON)",
    precisionAt20: 0.5872,
    rowRecall: 0.5999,
    episodeRecall: 0.3351,
    delistedShare: 0.0003,
    source: "reports/r1_dev_score.json (1,183 dev store-days)",
  },
  {
    id: "ceiling",
    label: "Oracle Theoretical Ceiling@20",
    precisionAt20: 0.8656,
    rowRecall: 1.0,
    episodeRecall: 1.0,
    delistedShare: 0.0,
    source: "reports/r1_dev_score.json ceiling_precision_at_20",
  },
];

export const CV_GATE_FACTS = {
  folds:
    "5-fold format-stratified store CV (held-out >= 2026-07-26, 507 store-days)",
  rulesPrecision: 0.4466,
  rulesCi: "[0.3949, 0.4975]",
  learnedPrecision: 0.5064,
  learnedCi: "[0.4523, 0.5649]",
  gain: "+0.0598 (>= threshold 0.0563)",
  formatDeltas: "Express +0.0715 · Hyper +0.0408 · Market +0.0718",
  poolSize: 400,
  poolRecall: 0.929,
  selectedRanker: "learned",
  devTypeAccuracy: 0.9506,
  devTypeBreakdown: "phantom 98.98% · misplaced 78.44% · delisted 100.00%",
} as const;

export const IMPACT_SUMMARY = {
  devNetInr: "INR 466,059/yr",
  devGrossInr: "INR 893,109/yr",
  devCostInr: "INR 427,050/yr",
  devMonteCarloP5P95: "INR -5,268 .. 593,150",
  chainNetInr: "INR 896,268/yr (ASSUMPTION: 1.0x store similarity)",
  chainGrossInr: "INR 1,717,518/yr",
  chainCostInr: "INR 821,250/yr",
  chainMonteCarloP5P95: "INR -26,391 .. 1,135,694",
  roiMultiple: "2.09x",
  daysSavedPerEpisode: "14.89d (20.51d without detection vs 5.62d first flag)",
  rateWeightedMarginInr: "INR 16.33/unit (covariance-clean)",
} as const;

export const LIST_BEHAVIOUR_SUMMARY = {
  officialPrecision: "43.44% (prompt-8 rules reference window)",
  officialOverlap: "84.52% yesterday-to-today overlap",
  officialStreakMedian: "3.0 days median consecutive listing",
  productPrecision: "55.07% with 7d recheck exclusion",
  productOverlap: "54.94% overlap (69.09 distinct SKUs/store/week vs 35.41)",
} as const;

export const PIPELINE_STAGES: PipelineStage[] = [
  {
    id: "data-pack",
    order: 1,
    label: "1. Official R1 Data Pack",
    shortSubtitle: "7.97M rows · 25 stores · 800 SKUs",
    zone: "Inputs",
    files: [
      "data/raw/data/daily_sales_inventory.parquet",
      "data/raw/data/store_master.csv",
      "data/raw/data/sku_master.csv",
      "data/raw/data/promotion_calendar.csv",
      "data/raw/data/holiday_calendar.csv",
    ],
    whatHappensInside: [
      "Reads 548 days (2025-04-01..2026-09-30) across 14,544 stocked store-SKU pairs.",
      "Excludes dev_labels.csv, dev_truth.csv, and sample_2stores CSV from observation ingest.",
      "Profiles schema and SHA-256 fingerprints with DuckDB read-only (cli/profile.py).",
    ],
    keyInvariant:
      "Only daily_sales_inventory.parquet enters observation pipelines; dev_truth never touches test predictions or feature inference.",
    pitchCue:
      "We ingest 7.97M daily store-SKU rows across 25 stores and fingerprint every source file by SHA-256 before running a single rule.",
    metrics: [
      { label: "Observations", value: "7,970,112 rows", tag: "DATA" },
      { label: "Dev / Test", value: "13 dev / 12 hidden", tag: "DATA" },
      { label: "Outage nulls", value: "4,987 forward-filled", tag: "DATA" },
    ],
  },
  {
    id: "causal-ingest",
    order: 2,
    label: "2. Causal Contract & Ingest",
    shortSubtitle: "Outage carry-forward · quarantine · Parquet",
    zone: "Data Guardrails",
    files: [
      "server/app/services/ingest/pipeline.py",
      "server/app/services/ingest/registry.py",
      "server/app/services/ingest/safety.py",
      "server/config/schema_map.yaml",
    ],
    whatHappensInside: [
      "Hashes raw files into immutable storage and validates schema via schema_map.yaml.",
      "Enforces size, row/column, and timeout caps; quarantines invalid rows to quarantine_rows.",
      "Detects closed store-days (>= 10 recorded SKUs all selling 0) and on_hand <= 0 stock-outs.",
    ],
    keyInvariant:
      "No record is not zero; stock-outs (on_hand <= 0) never add phantom evidence; feed outages carry last valid D-1 stock forward.",
    pitchCue:
      "Outage nulls and closed store-days never trigger false alerts—only open, positive-stock zero-sale days build suspicion.",
    proofRoute: "/app/about",
    proofLabel: "View Methodology & Limits",
    metrics: [
      { label: "Closed days", value: "19 detected", tag: "DATA" },
      { label: "Zero-stock rows", value: "2.2052%", tag: "DATA" },
      { label: "Duplicates", value: "0", tag: "PROOF" },
    ],
  },
  {
    id: "engine-layers",
    order: 3,
    label: "3. Pure Detection Engine (L2–L7)",
    shortSubtitle: "Demand · HMM log-odds · Evidence · Typology",
    zone: "Pure Engine",
    files: [
      "server/engine/demand.py",
      "server/engine/filter.py",
      "server/engine/features.py",
      "server/engine/typology.py",
      "server/engine/reasons.py",
    ],
    whatHappensInside: [
      "L2 shrinks SKU-store demand toward format peer stores with weekday & promo lift + NegBin dispersion.",
      "L3 updates unclipped + clipped log-odds daily; any sale or on_hand <= 0 resets immediately.",
      "L4/L7 measure silent streaks, frozen stock, and sibling uplift to tag phantom, misplaced (hypothesis), or delisted.",
    ],
    keyInvariant:
      "100% pure Python (zero DB/ORM/web imports enforced by import-linter); strict <= D-1 causality; incremental state == replay.",
    pitchCue:
      "Our pure engine checks every SKU strictly up to yesterday—unclipped log-odds prevent confidence ties from hiding chronic phantoms.",
    proofRoute: "/app",
    proofLabel: "Inspect Today's 20 List",
    metrics: [
      { label: "Dev Type Acc.", value: "95.06%", tag: "DATA" },
      { label: "Phantom Acc.", value: "98.98%", tag: "DATA" },
      { label: "Import Contracts", value: "4 kept / 0 broken", tag: "PROOF" },
    ],
  },
  {
    id: "optimiser-gate",
    order: 4,
    label: "4. Optimiser, Decoy Control & ML Gate",
    shortSubtitle: "Top-20 budget · decoy demotion · LightGBM+Platt",
    zone: "Ranking",
    files: [
      "server/engine/optimise.py",
      "server/engine/learned.py",
      "server/engine/pipeline.py",
      "server/cli/train.py",
    ],
    whatHappensInside: [
      "Demotes chronic delisted decoys (7+ silent days, flat stock, collapsed peer demand) behind active shelves.",
      "Pools top 400 non-decoy candidates (capturing 92.90% of positive dev rows).",
      "Applies 5-fold store-CV gated LightGBM binary ranker + Platt calibration; fills 20 slots/store-day for official scoring.",
    ],
    keyInvariant:
      "Trained exclusively on dev stores (never test_hidden); gated automatically (+0.0598 p@20 vs rules) and switchable back to rules.",
    pitchCue:
      "Demoting delisted decoys cut wasted slots from 5.20% to 0.03%, lifting dev precision@20 from 0.3965 (baseline) to 0.5872.",
    proofRoute: "/app/about",
    proofLabel: "See Benchmark Evidence",
    metrics: [
      { label: "Dev precision@20", value: "0.5872", tag: "DATA" },
      { label: "Baseline p@20", value: "0.3965", tag: "DATA" },
      { label: "CV Gain Gate", value: "+0.0598 PASS", tag: "GATE" },
    ],
  },
  {
    id: "insight-pillars",
    order: 5,
    label: "5. Operational Pillars (P1–P5)",
    shortSubtitle: "Systemic HQ router · Onset · Blind spots · Closure",
    zone: "Workflow Intelligence",
    files: [
      "server/engine/systemic.py",
      "server/engine/onset.py",
      "server/engine/causes.py",
      "server/engine/detectability.py",
      "server/engine/closure.py",
    ],
    whatHappensInside: [
      "P1 routes multi-store anomalies (>= 67% stocking stores silent >= 2d) to HQ out of store lists.",
      "P2 estimates causal onset windows and ranks hypothesis causes from statistical shapes.",
      "P3–P5 compute days-to-detect cycle-count cadences and gate fix-closure recovery at >= 5 fixes.",
    ],
    keyInvariant:
      "Misplaced & multi-store links are labelled hypotheses; blind-spot outputs report theoretical coverage only; recovery refuses < 5 fixes.",
    pitchCue:
      "Beyond ranking, P1-P5 separate chain-wide vendor issues from store shelf errors and show slow-mover blind spots honestly.",
    proofRoute: "/app/analytics",
    proofLabel: "Open Analytics & Chain Suspects",
    metrics: [
      { label: "P1 Share Gate", value: ">= 67% stocking", tag: "GATE" },
      { label: "Blind-Spot Limit", value: "> 14d coverage", tag: "GATE" },
      { label: "Net Impact (13 dev)", value: "INR 466k/yr", tag: "ASSUMPTION" },
    ],
  },
  {
    id: "export-proof",
    order: 6,
    label: "6. Submission Export & Leakage Proofs",
    shortSubtitle: "R1_predictions.csv · as-of 0 diffs · evaluate.py",
    zone: "Verification",
    files: [
      "server/cli/submit.py",
      "server/engine/evaluation/local_scorer.py",
      "server/engine/evaluation/backtest.py",
      "scripts/verify_asof.py",
      "scripts/validate_submission.py",
    ],
    whatHappensInside: [
      "Generates submission/R1_predictions.csv (25 stores x 28 days x 20 rows = 14,000 rows).",
      "Neutralizes CSV formula prefixes in free-text reasons while keeping store_id/sku_id exact.",
      "Proves 0 differing rows across 4 earlier dataset cutoffs (scripts/verify_asof.py).",
    ],
    keyInvariant:
      "Truncating data at any intermediate cutoff produces byte-identical earlier-day rankings (total_differing_rows = 0).",
    pitchCue:
      "Even when judges truncate future weeks on the as-of audit, every emitted rank and reason stays byte-identical with zero look-ahead.",
    metrics: [
      { label: "As-Of Test", value: "0 differing rows", tag: "PROOF" },
      { label: "Test Output", value: "14,000 rows", tag: "DATA" },
      { label: "Missing Store-Days", value: "0", tag: "PROOF" },
    ],
  },
  {
    id: "web-app",
    order: 7,
    label: "7. Scoped Web App & Demo Snapshot",
    shortSubtitle: "Next.js 16 · FastAPI RBAC · Offline snapshot",
    zone: "Delivery",
    files: [
      "server/app/routers/read_api.py",
      "server/app/routers/analytics.py",
      "web/components/AppShell.tsx",
      "web/app/app/page.tsx",
      "web/app/app/analytics/page.tsx",
    ],
    whatHappensInside: [
      "Live FastAPI mode enforces Argon2id login, hashed opaque sessions, CSRF checks, and per-store Scope.",
      "Snapshot mode serves pre-exported JSON (web/public/demo/snapshot.json) with zero backend needed.",
      "Renders Today's 20, 60-day ECharts timelines, Store Analytics, CSV download, and Light/Dark themes.",
    ],
    keyInvariant:
      "No DB secrets or ORM models ever cross API boundaries; Next.js proxies /api/* on same origin under strict CSP.",
    pitchCue:
      "Store managers open one mobile-friendly morning list and 60-day sales-vs-stock chart, backed by server-enforced store isolation.",
    proofRoute: "/app/analytics",
    proofLabel: "Explore Live Store Analytics",
    metrics: [
      { label: "Modes", value: "Live API + Snapshot", tag: "PROOF" },
      { label: "Contrast Check", value: "WCAG AA Light+Dark", tag: "PROOF" },
    ],
  },
];

export const HOW_IT_HAPPENS_STEPS: CausalTraceStep[] = [
  {
    step: 1,
    title: "Load Raw Daily Panel Row",
    module: "server/cli/_r1_io.py",
    allowedUpTo: "D - 1 (inclusive)",
    blocked: "Day >= D (stripped before engine sees array)",
    input: "daily_sales_inventory.parquet filtered to target store <= D - 1",
    transformation:
      "Aligns calendar dates, units_sold, on_hand_eod, on_promo, and master attributes into contiguous arrays.",
    output: "Per-SKU historical matrix strictly bounded at D - 1.",
    invariant:
      "Future sales, future promos, and test truth rows are absent from memory.",
  },
  {
    step: 2,
    title: "Carry Forward Outage Stock & Mark Closed Days",
    module: "server/engine/filter.py + demand.py",
    allowedUpTo: "D - 1",
    blocked: "Day >= D stock or future reopenings",
    input: "Raw units_sold[t] and nullable on_hand_eod[t] for t <= D - 1",
    transformation:
      "Forward-fills missing on_hand_eod across feed outages; flags whole-store 0-sale days (>= 10 SKUs at 0) as closed.",
    output: "Cleaned causal on_hand[t] and open_store_day[t] masks.",
    invariant:
      "4,987 pack nulls never produce phantom zeros; closed days add zero suspicion.",
  },
  {
    step: 3,
    title: "Estimate Expected Demand",
    module: "server/engine/demand.py",
    allowedUpTo: "D - 1",
    blocked: "target-day future promo flags (use_target_day_promo=False)",
    input: "Open non-stockout store history + chain format peer accumulators",
    transformation:
      "Applies empirical-Bayes shrinkage toward peer stores in same format, weekday factors, trend, and NegBin dispersion.",
    output:
      "expected_rate[t], nb_alpha[t], or abstain=True for cold-start SKUs.",
    invariant:
      "Refits periodically on <= t - 1 history only; zero-stock days excluded.",
  },
  {
    step: 4,
    title: "Update Two-State HMM Suspicion Filter",
    module: "server/engine/filter.py",
    allowedUpTo: "D - 1",
    blocked: "Day >= D POS scans",
    input:
      "Previous FilterDayState + day D-1 units_sold, on_hand, expected_rate",
    transformation:
      "Adds healthy->phantom hazard + NegBin zero-sale LLR in log-odds space; resets immediately if units_sold > 0 or on_hand <= 0.",
    output: "posterior P(phantom), bounded log_odds, and unclipped_log_odds.",
    invariant:
      "on_hand <= 0 never increments score; incremental state matches full replay.",
  },
  {
    step: 5,
    title: "Measure Evidence Features",
    module: "server/engine/features.py",
    allowedUpTo: "D - 1",
    blocked: "Same-day receipts or post-D recovery",
    input:
      "Pre-run 28d sales window, frozen on_hand duration, peer sales, promo calendar",
    transformation:
      "Computes consecutive silent_days, expected_lost_units, frozen_stock_days, peer_store_sales_ratio, and sibling category uplift.",
    output: "Evidence dictionary where missing input features disable cleanly.",
    invariant:
      "Features never fabricate defaults when required columns are missing.",
  },
  {
    step: 6,
    title: "Assign Diagnostic Typology",
    module: "server/engine/typology.py",
    allowedUpTo: "D - 1",
    blocked: "Post-hoc labels",
    input: "Filter posterior + measured causal evidence features",
    transformation:
      "Separates phantom vs misplaced (hypothesis when sibling SKU uplifts) vs delisted_or_range (long run + collapsed peers).",
    output:
      "Official predicted_type in {'phantom', 'misplaced', 'delisted', ''}.",
    invariant:
      "Delisted signature protects top-20 slots from chronic range decoys.",
  },
  {
    step: 7,
    title: "Systemic Demotion, Decoy Control & Re-Ranking",
    module: "server/engine/systemic.py + optimise.py + learned.py",
    allowedUpTo: "D - 1",
    blocked: "Test labels",
    input: "Candidate pool (top 400 non-decoys with on_hand > 0 on D - 1)",
    transformation:
      "Filters chain-wide systemic SKUs (>= 67% stocking stores >= 2d), applies decoy policy, and scores via gated LightGBM + Platt.",
    output: "Deterministically ordered top-20 SKU list for day D morning walk.",
    invariant:
      "Always fills 20 slots for official R1 exports when >= 20 SKUs have D-1 stock.",
  },
  {
    step: 8,
    title: "Render Template Reason & Morning Delivery",
    module: "server/engine/reasons.py + web/app/app/page.tsx",
    allowedUpTo: "D - 1",
    blocked: "Unmeasured free-text claims",
    input: "Top-20 ranked items + measured evidence values",
    transformation:
      "Formats single-line template reason (<= 160 chars, CSV formula escaped) and displays in Today's 20 + 60-day ECharts view.",
    output: "Plain-English morning shelf check list ready at store open.",
    invariant:
      "Every shown number recomputes directly from stored causal evidence.",
  },
];

export const INSIGHT_PILLARS: InsightPillar[] = [
  {
    id: "p1",
    code: "P1",
    title: "Systemic Router",
    module: "server/engine/systemic.py",
    honestyTag: "Hypothesis when multi-store · ADR 0009",
    inputs: [
      "Per-SKU stocking stores (60d active lookback, min 3 stocking stores)",
      "< D high-suspicion streak across >= 2 stores",
    ],
    logic:
      "Flags a SKU as systemic when >= 67% of stocking stores remain silently suspicious for >= 2 consecutive days, routing it to HQ systemic_issues instead of store morning lists.",
    output:
      "Improves pre-holdout dev p@20 (+0.0015) and reduces delisted decoy noise.",
  },
  {
    id: "p2",
    code: "P2",
    title: "Onset Window & Cause Hypotheses",
    module: "server/engine/onset.py + causes.py",
    honestyTag: "Hypothesis only (never alters benchmark rank)",
    inputs: [
      "HMM posterior curve across silent stretch up to D - 1",
      "Frozen on-hand streak, delivery availability, sibling category sales",
    ],
    logic:
      "Estimates [onset_earliest, onset_latest] & most likely onset date, plus ranked causes (transposition, record_frozen, loss/damage) disabled automatically if inputs are absent.",
    output:
      "Onset metadata & evidence-backed check hints for floor associates.",
  },
  {
    id: "p3",
    code: "P3",
    title: "Detectability & Blind Spots",
    module: "server/engine/detectability.py",
    honestyTag: "Coverage statement only (not empirical recall)",
    inputs: [
      "Per-SKU expected_daily_rate, filter hazard, min listing threshold",
      "Blind-spot window limit (14 silent days)",
    ],
    logic:
      "Simulates silent-day trajectories under NegBin counts to calculate theoretical days_to_detect and assigns cycle-count cadences (7d / 14d / 30d).",
    output: "Highlights slow-movers sales data cannot catch within 14 days.",
  },
  {
    id: "p4-p5",
    code: "P4 / P5",
    title: "Fix Closure & Gated Recovery",
    module: "server/engine/closure.py + app/services/closure_service.py",
    honestyTag: "Gated >= 5 active fixes · undo window 24h",
    inputs: [
      "Append-only manager verdict (found_phantom vs false positive)",
      "Expected daily demand & configurable lead-time days",
    ],
    logic:
      "Resets filter_state & adjusts stock on confirmed phantom with audit-logged 24h undo snapshot; withholds aggregate recovery rate until >= 5 fixes accumulate.",
    output:
      "Closed-loop audit trail from morning alert to stock fix & post-fix lift.",
  },
];

export const RUNTIME_PATHS: RuntimePathSpec[] = [
  {
    id: "competition",
    badge: "PATH 1 · COMPETITION EXPORT",
    title: "Pure Offline Batch CLI",
    entrypoint: "uv run python -m cli.submit",
    databaseRequired: "None (zero SQLite / zero server)",
    audience: "Organisers & Automated Evaluator",
    howItWorks: [
      "Reads R1 Parquet & CSVs directly from RAW_DATA_DIR via _r1_io.py.",
      "Trains gated models if needed, runs store-by-store pure engine, outputs submission/R1_predictions.csv.",
      "Scored externally by unmodified data/raw/evaluate.py & verified by scripts/verify_asof.py.",
    ],
  },
  {
    id: "live-app",
    badge: "PATH 2 · LIVE WEB WORKSPACE",
    title: "FastAPI + SQLite + Next.js App",
    entrypoint: "uvicorn app.main:app + next dev / start",
    databaseRequired: "SQLite (Phase A, Alembic migrated)",
    audience: "Store Managers, Analysts & Admins",
    howItWorks: [
      "Argon2id auth issues HttpOnly pr_session cookie (hashed SHA-256 server-side).",
      "Next.js rewrites /api/* same-origin to FastAPI; Scope filters every store query.",
      "Serves Today's 20, 60-day DuckDB series, Store Analytics, and Evidence screens.",
    ],
  },
  {
    id: "snapshot",
    badge: "PATH 3 · STAGE / ZERO-BACKEND DEMO",
    title: "Static Snapshot Bundle Mode",
    entrypoint: "NEXT_PUBLIC_DATA_SOURCE=snapshot",
    databaseRequired: "None (pre-exported snapshot.json)",
    audience: "Stage Demos, CI Playwright & Reviewers",
    howItWorks: [
      "cli/export_snapshot exports dev stores, lists, 60d series, evidence, and analytics under 5 MB.",
      "SnapshotDataSource validates every read through identical Zod runtime schemas.",
      "Zero secrets, zero backend dependency; displays honest synthetic-pack demo banner.",
    ],
  },
];

export const SECURITY_LAYERS: SecurityLayerItem[] = [
  {
    layer: "1. Authentication & Sessions",
    control: "Argon2id passwords + SHA-256 hashed opaque session cookies",
    files: [
      "server/app/security/passwords.py",
      "server/app/security/sessions.py",
    ],
    detail:
      "Invite-only registration binds role & stores server-side; sessions expire by idle (30m) and absolute (12h) timeouts with lockout throttling.",
  },
  {
    layer: "2. Authorization & Store Scope",
    control: "Deny-by-default route policy + mandatory Scope object",
    files: ["server/app/security/policy.py", "server/app/domain/scope.py"],
    detail:
      "Every router declares ROUTE_POLICIES and passes validated Scope into repositories; Phase A store isolation is app-enforced (Postgres RLS is future Phase B).",
  },
  {
    layer: "3. Browser & Transport Hardening",
    control: "Origin + custom-header CSRF, restricted CORS, strict CSP",
    files: [
      "server/app/security/csrf.py",
      "server/app/security/middleware.py",
      "web/next.config.ts",
    ],
    detail:
      "Same-origin /api rewrite eliminates third-party browser CORS exposure; production CSP disables unsafe script evaluation and sets frame-ancestors 'none'.",
  },
  {
    layer: "4. Audit & Compliance Gates",
    control: "Hash-chained audit log + CI security/hygiene/contrast checks",
    files: [
      "server/app/security/audit.py",
      "scripts/check_forbidden_constructs.py",
      "scripts/check_contrast.py",
      "scripts/scan_secrets.py",
    ],
    detail:
      "CI checks AST execution safety, git history secrets, repository hygiene (no committed .env/.db/raw files), import contracts, and WCAG AA contrast.",
  },
];

export const REPO_MODULES: RepoModuleEntry[] = [
  {
    area: "engine",
    path: "server/engine/config.py",
    responsibility:
      "Single typed EngineConfig dataclass holding all pipeline defaults & switches",
  },
  {
    area: "engine",
    path: "server/engine/demand.py",
    responsibility:
      "Hierarchical shrinkage expected daily demand, weekday factors, promo lift & NegBin fitting",
  },
  {
    area: "engine",
    path: "server/engine/filter.py",
    responsibility:
      "Two-state HMM log-odds suspicion tracker (bounded + unclipped), causal stock carry-forward",
  },
  {
    area: "engine",
    path: "server/engine/features.py",
    responsibility:
      "Causal D-1 evidence feature extraction & automatic missing-input disablement",
  },
  {
    area: "engine",
    path: "server/engine/typology.py",
    responsibility:
      "Deterministic diagnostic typing (phantom, misplaced hypothesis, delisted)",
  },
  {
    area: "engine",
    path: "server/engine/reasons.py",
    responsibility:
      "Template-only plain-English reasons (<= 160 chars) & CSV safety helpers",
  },
  {
    area: "engine",
    path: "server/engine/optimise.py",
    responsibility:
      "Benchmark/business objectives, delisted decoy demotion & top-20 slot filling",
  },
  {
    area: "engine",
    path: "server/engine/learned.py",
    responsibility:
      "Gated LightGBM binary ranker + 3-class type head + Platt calibrator (40 causal features)",
  },
  {
    area: "engine",
    path: "server/engine/systemic.py",
    responsibility:
      "P1 systemic router detecting multi-store simultaneous anomalies",
  },
  {
    area: "engine",
    path: "server/engine/onset.py",
    responsibility: "P2 causal change-point onset interval estimation",
  },
  {
    area: "engine",
    path: "server/engine/causes.py",
    responsibility:
      "P2 ranked cause hypotheses with feature availability checks",
  },
  {
    area: "engine",
    path: "server/engine/detectability.py",
    responsibility:
      "P3 theoretical days-to-detect, blind-spot flagging & cadence advice",
  },
  {
    area: "engine",
    path: "server/engine/closure.py",
    responsibility:
      "P4/P5 fix closure arithmetic, reorder calc & >= 5 fix recovery gating",
  },
  {
    area: "engine",
    path: "server/engine/impact.py",
    responsibility:
      "Rupee-impact arithmetic & assumption-only Monte-Carlo simulation",
  },
  {
    area: "cli",
    path: "server/cli/submit.py",
    responsibility:
      "Offline R1 batch pipeline emitting submission/R1_predictions.csv & dev CSV",
  },
  {
    area: "cli",
    path: "server/cli/train.py",
    responsibility:
      "5-fold store-grouped CV training, adoption gate & JSON model serialization",
  },
  {
    area: "cli",
    path: "server/cli/backtest.py",
    responsibility:
      "Store-grouped backtest, ablation comparisons & list-behaviour metrics",
  },
  {
    area: "cli",
    path: "server/cli/export_snapshot.py",
    responsibility:
      "Zero-backend static demo snapshot exporter with analytics (< 5 MB)",
  },
  {
    area: "cli",
    path: "server/cli/profile.py",
    responsibility: "Read-only DuckDB dataset profiler & SHA-256 reporter",
  },
  {
    area: "app",
    path: "server/app/routers/analytics.py",
    responsibility:
      "Store-scoped read-only endpoints /v1/analytics/overview, /store, /chain",
  },
  {
    area: "app",
    path: "server/app/routers/read_api.py",
    responsibility:
      "Scoped /v1/stores, dates, daily-list, 60d series & evidence routes",
  },
  {
    area: "app",
    path: "server/app/routers/auth.py",
    responsibility:
      "Argon2id login, logout, invite registration & session validation",
  },
  {
    area: "app",
    path: "server/app/repositories/analytics_repository.py",
    responsibility:
      "mtime-cached DuckDB sales & predictions aggregation enforcing dev-only hit rates",
  },
  {
    area: "app",
    path: "server/app/security/policy.py",
    responsibility:
      "Central ROUTE_POLICIES deny-by-default authorization enforcement",
  },
  {
    area: "web",
    path: "web/components/AppShell.tsx",
    responsibility:
      "Floating collapsible left sidebar, mobile modal drawer & fit-to-window workspace",
  },
  {
    area: "web",
    path: "web/components/ThemeProvider.tsx",
    responsibility:
      "SSR cookie-backed Light / Dark / System theme toggle without inline scripts",
  },
  {
    area: "web",
    path: "web/app/app/page.tsx",
    responsibility:
      "Today's 20 daily manager workbench with store/date pickers & mobile cards",
  },
  {
    area: "web",
    path: "web/app/app/analytics/page.tsx",
    responsibility:
      "Store-by-Store Analytics, ECharts drill-downs, CSV export & chain suspects",
  },
  {
    area: "web",
    path: "web/app/app/architecture/page.tsx",
    responsibility:
      "Interactive system architecture, causal D-1 stepper & presenter checklist",
  },
  {
    area: "scripts",
    path: "scripts/verify_asof.py",
    responsibility:
      "Multi-cutoff dataset truncation proof verifying zero look-ahead leakage",
  },
  {
    area: "scripts",
    path: "scripts/check_contrast.py",
    responsibility:
      "WCAG AA contrast validator covering both Light and Dark palettes",
  },
  {
    area: "scripts",
    path: "scripts/check_forbidden_constructs.py",
    responsibility:
      "AST & web source security scanner blocking unsafe sinks & subprocesses",
  },
];

export const PRESENTER_CHECKLIST: PresenterChecklistItem[] = [
  {
    id: "chk-problem",
    order: 1,
    topic: "Invisible phantom stock-outs hurt top-line & auto-reorder",
    sayThis:
      "ERP thinks units remain on shelf, so PO generation freezes at zero sales until someone inspects the facing.",
    jumpHref: "/#problem-heading",
    jumpLabel: "Landing",
  },
  {
    id: "chk-causality",
    order: 2,
    topic: "Strict <= D-1 causality & as-of cutoff proof",
    sayThis:
      "Every prediction on morning D sees only <= D-1 history—proven by 0 differing rows across 4 truncated as-of runs.",
    jumpHref: "#how-it-happens",
    jumpLabel: "Causality",
  },
  {
    id: "chk-semantics",
    order: 3,
    topic: "Missing record != zero & stock-outs never penalize",
    sayThis:
      "4,987 outage nulls carry forward causally, 19 closed store-days add no silence, and on_hand <= 0 resets suspicion.",
    jumpHref: "#flow",
    jumpLabel: "Flow Map",
  },
  {
    id: "chk-score",
    order: 4,
    topic: "0.5872 dev precision@20 vs 0.3965 official baseline",
    sayThis:
      "Across 1,183 dev store-days we jump +0.1907 over baseline and close 67.8% of the theoretical 0.8656 ceiling.",
    jumpHref: "/app/about",
    jumpLabel: "Evidence",
  },
  {
    id: "chk-decoy",
    order: 5,
    topic: "Delisted decoy demotion & unclipped tie-breaking",
    sayThis:
      "Demoting flat silent delisted items drops wasted decoy slots from 5.20% to 0.03%, freeing top-20 slots for true phantoms.",
    jumpHref: "#how-it-happens",
    jumpLabel: "Benchmarks",
  },
  {
    id: "chk-ml-gate",
    order: 6,
    topic: "Gated LightGBM + Platt ranker trained only on dev labels",
    sayThis:
      "Our deterministic ranker beat rules by +0.0598 on held-out stores across all 3 formats before being enabled by default.",
    jumpHref: "#flow",
    jumpLabel: "Gate",
  },
  {
    id: "chk-pillars",
    order: 7,
    topic: "P1 systemic routing & honest P2-P5 workflow pillars",
    sayThis:
      "Chain-wide glitches route to HQ queues, misplaced stays labelled a hypothesis, and recovery waits for >= 5 verified fixes.",
    jumpHref: "#pillars",
    jumpLabel: "Pillars",
  },
  {
    id: "chk-manager",
    order: 8,
    topic: "Daily 20 shelf list + 60-day visual SKU proof",
    sayThis:
      "Managers open Today's 20, read template reasons from real numbers, and verify silent streaks on the 60-day ECharts plot.",
    jumpHref: "/app",
    jumpLabel: "Today's 20",
  },
  {
    id: "chk-analytics",
    order: 9,
    topic: "Store-by-Store Analytics & formula-safe CSV",
    sayThis:
      "Regional teams spot store outliers, drill into persistent SKUs, review chain hypotheses, and export formula-safe CSVs.",
    jumpHref: "/app/analytics",
    jumpLabel: "Analytics",
  },
  {
    id: "chk-impact",
    order: 10,
    topic: "Transparent rupee-impact arithmetic (INR 466k dev / 896k chain)",
    sayThis:
      "We tag every formula input DATA vs ASSUMPTION—5,000 Monte-Carlo draws show 2.09x gross/labour ROI saving 14.9 days/episode.",
    jumpHref: "#pillars",
    jumpLabel: "Impact",
  },
  {
    id: "chk-security",
    order: 11,
    topic: "Argon2id + server Scope isolation + zero CI secrets",
    sayThis:
      "Store access is isolated server-side with SHA-256 hashed sessions, CSRF checks, and automated CI contrast & secret scans.",
    jumpHref: "#security",
    jumpLabel: "Security",
  },
  {
    id: "chk-honesty",
    order: 12,
    topic: "Synthetic pack honesty & test labels strictly hidden",
    sayThis:
      "All reported metrics are on the 13 dev stores (synthetic R1 pack); the 12 test stores keep hidden labels untouched.",
    jumpHref: "/app/about",
    jumpLabel: "Limits",
  },
];
