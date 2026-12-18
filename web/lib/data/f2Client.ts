/**
 * Typed F2 product API client supporting both live `api` mode (CSRF header +
 * cookies + Zod validation) and synthetic in-memory `snapshot` demo mode
 * ("demo, not saved", zero network calls for writes).
 */
import { z } from "zod";
import {
  BASE_ASSUMPTIONS,
  BASE_DATA_INPUTS,
  BENCHMARK_IMPACT_COMPARISON,
  CHAIN_MONTE_CARLO_BAND,
  CHAIN_SCALED_BASELINE_SUMMARY,
  DEV_MONTE_CARLO_BAND,
  DEV_STORES_BASELINE_SUMMARY,
  IMPACT_PROVENANCE,
  IMPACT_TAGGED_INPUTS,
  SENSITIVITY_TABLE,
  computeScenarioImpact,
} from "../impactData";
import { CV_GATE_FACTS, DEV_SCORE_COMPARISON } from "../architectureData";
import type { QueuedVerdictPayload } from "../offlineQueue";
import { DataSourceError } from "./apiSource";
import { getDataMode } from "./mode";
import {
  AccessRequestApprovedResponseSchema,
  AdminAccessRequestListResponseSchema,
  AdminAuditListResponseSchema,
  AdminConfigItemSchema,
  AdminConfigListResponseSchema,
  AdminDataHealthResponseSchema,
  AdminInviteListResponseSchema,
  AdminJobListResponseSchema,
  AdminOperationalHealthResponseSchema,
  AdminRunDetectResponseSchema,
  AdminUserListResponseSchema,
  BlindSpotMapResponseSchema,
  DatasetDetailResponseSchema,
  DatasetListResponseSchema,
  DatasetRunListsResponseSchema,
  DatasetRunSummarySchema,
  DatasetSummarySchema,
  FixCardsResponseSchema,
  ImpactRecalculateResponseSchema,
  ImpactReportResponseSchema,
  InviteCreateResponseSchema,
  ModelLabSummaryResponseSchema,
  StoreHealthResponseSchema,
  SystemicQueueResponseSchema,
  VerdictCreateResponseSchema,
  VerdictListResponseSchema,
  VerdictUndoResponseSchema,
  type AccessRequestApprovedResponse,
  type AdminAccessRequestListResponse,
  type AdminAuditListResponse,
  type AdminConfigItem,
  type AdminConfigListResponse,
  type AdminDataHealthResponse,
  type AdminInviteListResponse,
  type AdminJobListResponse,
  type AdminOperationalHealthResponse,
  type AdminRunDetectResponse,
  type AdminUserListResponse,
  type BlindSpotMapResponse,
  type DatasetDetailResponse,
  type DatasetListResponse,
  type DatasetRunListsResponse,
  type DatasetRunSummary,
  type DatasetSummary,
  type FixCardItem,
  type FixCardsResponse,
  type ImpactRecalculateRequest,
  type ImpactRecalculateResponse,
  type ImpactReportResponse,
  type InviteCreateResponse,
  type ModelLabSummaryResponse,
  type StoreHealthResponse,
  type SystemicQueueResponse,
  type VerdictCreateResponse,
  type VerdictItem,
  type VerdictListResponse,
  type VerdictUndoResponse,
} from "./f2Schemas";

async function apiJson<T>(
  url: string,
  schema: z.ZodType<T>,
  init: RequestInit = {},
): Promise<T> {
  const isMutating =
    init.method && !["GET", "HEAD"].includes(init.method.toUpperCase());
  const headers = new Headers(init.headers);
  if (isMutating) {
    headers.set("X-Requested-With", "XMLHttpRequest");
    if (!headers.has("Content-Type") && typeof init.body === "string") {
      headers.set("Content-Type", "application/json");
    }
  }
  const res = await fetch(url, {
    ...init,
    credentials: "include",
    headers,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      detail?: string;
    } | null;
    throw new DataSourceError(
      body?.detail ?? `Request failed (HTTP ${res.status})`,
      res.status,
    );
  }
  const raw: unknown = await res.json();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new DataSourceError(
      `Invalid API payload from ${url}: ${parsed.error.issues[0]?.message ?? "schema mismatch"}`,
      502,
    );
  }
  return parsed.data;
}

// ── In-memory synthetic demo state (snapshot mode; never hits network) ──
const demoVerdicts: VerdictItem[] = [];
const demoFixCards: FixCardItem[] = [];
const demoConfigs: AdminConfigItem[] = [
  {
    config_id: "cfg-demo-v1",
    version: 1,
    created_by: "demo-admin",
    created_at: "2026-12-16T06:00:00Z",
    payload: {
      min_confidence: 0.45,
      recheck_days: 7,
      lead_time_days: 4,
      ranker: "learned",
    },
  },
];

function demoDelay(): Promise<void> {
  return Promise.resolve();
}

export async function fetchVerdicts(
  storeId: string,
  skuId?: string,
): Promise<VerdictListResponse> {
  if (getDataMode() === "snapshot") {
    await demoDelay();
    const items = demoVerdicts.filter(
      (v) => v.store_id === storeId && (!skuId || v.sku_id === skuId),
    );
    return { store_id: storeId, items, limit: 50, offset: 0 };
  }
  const qs = new URLSearchParams({ limit: "100" });
  if (skuId) qs.set("sku_id", skuId);
  return apiJson(
    `/api/v1/stores/${encodeURIComponent(storeId)}/verdicts?${qs.toString()}`,
    VerdictListResponseSchema,
  );
}

export async function postVerdict(
  payload: QueuedVerdictPayload,
): Promise<VerdictCreateResponse> {
  if (getDataMode() === "snapshot") {
    await demoDelay();
    const existing = demoVerdicts.find(
      (v) => v.idempotency_key === payload.idempotency_key,
    );
    if (existing) {
      return {
        verdict_id: existing.verdict_id,
        store_id: existing.store_id,
        sku_id: existing.sku_id,
        verdict_date: existing.verdict_date,
        reason_code: existing.reason_code,
        notes: existing.notes,
        idempotency_key: existing.idempotency_key,
        idempotent_replay: true,
        superseded_by_conflict: false,
        effective_verdict_id: existing.verdict_id,
        state_reset_queued: false,
        created_at: existing.created_at,
      };
    }
    const id = `demo-v-${demoVerdicts.length + 1}`;
    const createdAt = new Date().toISOString();
    demoVerdicts.unshift({
      verdict_id: id,
      store_id: payload.store_id,
      sku_id: payload.sku_id,
      verdict_date: payload.verdict_date,
      reason_code: payload.reason_code,
      user_id: "demo-user",
      notes: payload.notes ?? null,
      idempotency_key: payload.idempotency_key,
      created_at: createdAt,
    });
    if (payload.reason_code === "found_phantom") {
      const demand = payload.expected_daily_demand ?? 2.1;
      const lead = payload.lead_time_days ?? 4;
      demoFixCards.unshift({
        verdict_id: id,
        store_id: payload.store_id,
        sku_id: payload.sku_id,
        verdict_date: payload.verdict_date,
        previous_on_hand: payload.previous_on_hand,
        new_on_hand: payload.new_on_hand ?? 0,
        suggested_reorder_qty: Math.ceil(demand * lead),
        lead_time_days: lead,
        is_reverted: false,
      });
    }
    return {
      verdict_id: id,
      store_id: payload.store_id,
      sku_id: payload.sku_id,
      verdict_date: payload.verdict_date,
      reason_code: payload.reason_code,
      notes: payload.notes ?? null,
      idempotency_key: payload.idempotency_key,
      idempotent_replay: false,
      superseded_by_conflict: false,
      effective_verdict_id: id,
      state_reset_queued: true,
      stock_adjustment:
        payload.reason_code === "found_phantom"
          ? {
              previous_on_hand: payload.previous_on_hand,
              new_on_hand: payload.new_on_hand ?? 0,
            }
          : null,
      reorder_suggestion:
        payload.reason_code === "found_phantom"
          ? {
              qty: Math.ceil((payload.expected_daily_demand ?? 2.1) * 4),
              lead_time_days: payload.lead_time_days ?? 4,
            }
          : null,
      created_at: createdAt,
    };
  }
  const { store_id, ...body } = payload;
  return apiJson(
    `/api/v1/stores/${encodeURIComponent(store_id)}/verdicts`,
    VerdictCreateResponseSchema,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export async function undoVerdict(
  storeId: string,
  verdictId: string,
): Promise<VerdictUndoResponse> {
  if (getDataMode() === "snapshot") {
    await demoDelay();
    const idx = demoVerdicts.findIndex((v) => v.verdict_id === verdictId);
    if (idx >= 0) demoVerdicts.splice(idx, 1);
    const fix = demoFixCards.find((c) => c.verdict_id === verdictId);
    if (fix) fix.is_reverted = true;
    return {
      verdict_id: verdictId,
      filter_state_restored: true,
      reverted_adjustment: fix ? { new_on_hand: fix.previous_on_hand } : null,
    };
  }
  return apiJson(
    `/api/v1/stores/${encodeURIComponent(storeId)}/verdicts/${encodeURIComponent(verdictId)}/undo`,
    VerdictUndoResponseSchema,
    { method: "POST" },
  );
}

export async function fetchSystemicQueue(
  date?: string,
): Promise<SystemicQueueResponse> {
  if (getDataMode() === "snapshot") {
    return {
      limit: 50,
      offset: 0,
      items: [
        {
          issue_id: "sys-demo-1",
          issue_date: date ?? "2026-12-16",
          sku_id: "SKU0011",
          onset_date: "2026-12-09",
          affected_store_count: 3,
          affected_store_ids: ["S001", "S002", "S003"],
          estimated_lost_units: 42.5,
          summary:
            "Synthetic demo: SKU0011 went silent across all 3 sample stores simultaneously (feed/supply check suggested).",
        },
        {
          issue_id: "sys-demo-2",
          issue_date: date ?? "2026-12-16",
          sku_id: "SKU0026",
          onset_date: "2026-12-11",
          affected_store_count: 2,
          affected_store_ids: ["S001", "S003"],
          estimated_lost_units: 18.0,
          summary:
            "Synthetic demo: SKU0026 dropped to 0 sales in 2 sample stores with frozen on-hand.",
        },
      ],
    };
  }
  const qs = new URLSearchParams({ limit: "100" });
  if (date) qs.set("date", date);
  return apiJson(
    `/api/v1/insights/systemic-queue?${qs.toString()}`,
    SystemicQueueResponseSchema,
  );
}

export async function fetchBlindSpots(params?: {
  storeId?: string;
  blindSpotsOnly?: boolean;
}): Promise<BlindSpotMapResponse> {
  if (getDataMode() === "snapshot") {
    const stores = params?.storeId
      ? [params.storeId]
      : ["S001", "S002", "S003"];
    const skus = [
      "SKU0011",
      "SKU0026",
      "SKU0043",
      "SKU0087",
      "SKU0105",
      "SKU0122",
    ];
    const items = stores.flatMap((st, si) =>
      skus.map((sku, ki) => {
        const demand = Number((0.2 + ((si + ki) % 5) * 0.65).toFixed(2));
        const isBlind = demand < 0.7;
        return {
          record_id: `bs-${st}-${sku}`,
          store_id: st,
          sku_id: sku,
          expected_daily_demand: demand,
          days_to_detect: isBlind
            ? null
            : Math.max(3, 14 - Math.round(demand * 3)),
          is_blind_spot: isBlind,
          cycle_count_cadence_days: isBlind ? 14 : 30,
        };
      }),
    );
    const filtered = params?.blindSpotsOnly
      ? items.filter((i) => i.is_blind_spot)
      : items;
    return {
      blind_spot_count: items.filter((i) => i.is_blind_spot).length,
      total_returned: filtered.length,
      items: filtered,
      limit: 200,
      offset: 0,
    };
  }
  const qs = new URLSearchParams({ limit: "200" });
  if (params?.storeId) qs.set("store_id", params.storeId);
  if (params?.blindSpotsOnly) qs.set("blind_spots_only", "true");
  return apiJson(
    `/api/v1/insights/blind-spots?${qs.toString()}`,
    BlindSpotMapResponseSchema,
  );
}

export async function fetchStoreHealth(
  storeId: string,
): Promise<StoreHealthResponse> {
  if (getDataMode() === "snapshot") {
    return {
      store_id: storeId,
      limit: 20,
      offset: 0,
      digest_lines: [
        `SYNTHETIC weekly digest for ${storeId}`,
        "Estimated phantom rate held near 3.2% (uncertainty band 2.4%–4.2%, ESTIMATE).",
        "Top category needing morning walk: Staples & Bakery.",
      ],
      weeks: [
        {
          health_id: `${storeId}-w1`,
          store_id: storeId,
          week_start: "2026-11-23",
          phantom_rate_estimate: 0.036,
          phantom_rate_ci_low: 0.027,
          phantom_rate_ci_high: 0.047,
          trend_delta: 0.004,
          cause_mix: { receiving_error: 0.42, damage: 0.28, misplaced: 0.3 },
          blind_spot_count: 6,
        },
        {
          health_id: `${storeId}-w2`,
          store_id: storeId,
          week_start: "2026-11-30",
          phantom_rate_estimate: 0.033,
          phantom_rate_ci_low: 0.025,
          phantom_rate_ci_high: 0.043,
          trend_delta: -0.003,
          cause_mix: { receiving_error: 0.4, damage: 0.25, misplaced: 0.35 },
          blind_spot_count: 5,
        },
        {
          health_id: `${storeId}-w3`,
          store_id: storeId,
          week_start: "2026-12-07",
          phantom_rate_estimate: 0.032,
          phantom_rate_ci_low: 0.024,
          phantom_rate_ci_high: 0.042,
          trend_delta: -0.001,
          cause_mix: { receiving_error: 0.38, damage: 0.27, misplaced: 0.35 },
          blind_spot_count: 4,
        },
      ],
    };
  }
  return apiJson(
    `/api/v1/insights/stores/${encodeURIComponent(storeId)}/health`,
    StoreHealthResponseSchema,
  );
}

export async function fetchFixCards(
  storeId: string,
): Promise<FixCardsResponse> {
  if (getDataMode() === "snapshot") {
    const cards = demoFixCards.filter((c) => c.store_id === storeId);
    const activeCount = cards.filter((c) => !c.is_reverted).length;
    return {
      store_id: storeId,
      cards,
      recovery: {
        confirmed_fixes: activeCount,
        min_required_fixes: 5,
        enough_data: activeCount >= 5,
        recovered_margin_estimate_inr:
          activeCount >= 5 ? activeCount * 380 : null,
      },
      limit: 50,
      offset: 0,
    };
  }
  return apiJson(
    `/api/v1/insights/stores/${encodeURIComponent(storeId)}/fix-cards`,
    FixCardsResponseSchema,
  );
}

export async function fetchImpactReport(): Promise<ImpactReportResponse> {
  if (getDataMode() === "snapshot") {
    return {
      dataset_name: IMPACT_PROVENANCE.datasetName,
      dataset_sha256: IMPACT_PROVENANCE.datasetSha256,
      formula: {
        net_recovered_inr: "recovered_margin_inr - verification_cost_inr",
      },
      tagged_inputs: IMPACT_TAGGED_INPUTS as unknown as Array<
        Record<string, unknown>
      >,
      dev_stores_summary: DEV_STORES_BASELINE_SUMMARY as unknown as Record<
        string,
        unknown
      >,
      chain_scaled_summary: CHAIN_SCALED_BASELINE_SUMMARY as unknown as Record<
        string,
        unknown
      >,
      dev_monte_carlo: DEV_MONTE_CARLO_BAND as unknown as Record<
        string,
        unknown
      >,
      chain_monte_carlo: CHAIN_MONTE_CARLO_BAND as unknown as Record<
        string,
        unknown
      >,
      sensitivity_table: SENSITIVITY_TABLE as unknown as Array<
        Record<string, unknown>
      >,
      benchmark_comparison: BENCHMARK_IMPACT_COMPARISON as unknown as Array<
        Record<string, unknown>
      >,
      methodology_notes: [IMPACT_PROVENANCE.scopeCaveat],
    };
  }
  return apiJson("/api/v1/impact", ImpactReportResponseSchema);
}

export async function recalculateImpact(
  body: ImpactRecalculateRequest,
  signal?: AbortSignal,
): Promise<ImpactRecalculateResponse> {
  if (getDataMode() === "snapshot") {
    const nStores =
      body.scope_mode === "dev"
        ? BASE_DATA_INPUTS.devLabelledStores
        : BASE_DATA_INPUTS.totalChainStores;
    const summary = computeScenarioImpact(
      BASE_DATA_INPUTS,
      {
        checksPerStorePerYear:
          body.checks_per_store_per_year ??
          BASE_ASSUMPTIONS.checksPerStorePerYear,
        minutesPerCheck:
          body.minutes_per_check ?? BASE_ASSUMPTIONS.minutesPerCheck,
        wagePerHourInr:
          body.wage_per_hour_inr ?? BASE_ASSUMPTIONS.wagePerHourInr,
        substitutionRate:
          body.substitution_rate ?? BASE_ASSUMPTIONS.substitutionRate,
        recoveryRate: body.recovery_rate ?? BASE_ASSUMPTIONS.recoveryRate,
        storeSimilarityScale:
          body.store_similarity_scale ?? BASE_ASSUMPTIONS.storeSimilarityScale,
      },
      {
        nStores,
        applySimilarityScale: body.scope_mode === "chain",
        scopeLabel: `${nStores} stores (demo local math)`,
      },
    );
    return {
      scope_mode: body.scope_mode,
      assumptions: { ...BASE_ASSUMPTIONS, ...body },
      summary: summary as unknown as Record<string, unknown>,
    };
  }
  return apiJson(
    "/api/v1/impact/recalculate",
    ImpactRecalculateResponseSchema,
    {
      method: "POST",
      body: JSON.stringify(body),
      signal,
    },
  );
}

export async function fetchModelLabSummary(): Promise<ModelLabSummaryResponse> {
  if (getDataMode() === "snapshot") {
    return {
      dev_score: {
        dataset: "dev labels, synthetic pack",
        primary_score: 0.5872,
        ceiling_precision_at_20: 0.8656,
        row_recall: 0.5999,
        episode_recall: 0.3351,
        delisted_share: 0.0003,
        calibration_available: false,
      },
      learned_validation: {
        rules_precision: CV_GATE_FACTS.rulesPrecision,
        learned_precision: CV_GATE_FACTS.learnedPrecision,
        dev_type_accuracy: CV_GATE_FACTS.devTypeAccuracy,
        folds: 5,
        variants: DEV_SCORE_COMPARISON,
        ci_low: 0.4523,
        ci_high: 0.5649,
      },
      latest_backtest: {
        source: "synthetic",
        official_repeat_policy: {
          precision_at_20: 0.4344,
          yesterday_overlap: 0.8452,
          distinct_shelves_week: 35.41,
        },
        product_repeat_policy: {
          precision_at_20: 0.5507,
          yesterday_overlap: 0.5494,
          distinct_shelves_week: 69.09,
        },
      },
      asof_check: { passed: true, checked_dates: 28 },
    };
  }
  return apiJson("/api/v1/model-lab/summary", ModelLabSummaryResponseSchema);
}

// ── Admin Console ───────────────────────────────────────────────────────
export async function fetchAdminDataHealth(): Promise<AdminDataHealthResponse> {
  if (getDataMode() === "snapshot") {
    return {
      artifacts_present: {
        dev_score: true,
        impact_report: true,
        learned_ranker: true,
      },
      audit_chain_valid: true,
      latest_ingest: { status: "completed", rows_quarantined: 0 },
      table_counts: {
        stores: 3,
        verdicts: demoVerdicts.length,
        configs: demoConfigs.length,
      },
    };
  }
  return apiJson("/api/v1/admin/data-health", AdminDataHealthResponseSchema);
}

export async function fetchAdminOpHealth(): Promise<AdminOperationalHealthResponse> {
  if (getDataMode() === "snapshot") {
    return {
      requests: 128,
      failures: 0,
      auth_failures: 0,
      quarantine_rate: {
        ingest_runs_count: 1,
        total_rows_in: 1200,
        total_rows_quarantined: 0,
        overall_rate: 0,
        latest_rate: 0,
      },
      job_durations: {
        count: 1,
        avg_ms: 420,
        max_ms: 420,
        total_ms: 420,
        last_ms: 420,
      },
    };
  }
  return apiJson("/api/v1/admin/health", AdminOperationalHealthResponseSchema);
}

export async function fetchAdminUsers(): Promise<AdminUserListResponse> {
  if (getDataMode() === "snapshot") {
    return {
      limit: 50,
      offset: 0,
      items: [
        {
          user_id: "demo-u1",
          username: "demo-admin",
          role: "admin",
          store_ids: [],
          is_active: true,
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
    };
  }
  return apiJson("/api/v1/admin/users", AdminUserListResponseSchema);
}

export async function fetchAdminInvites(): Promise<AdminInviteListResponse> {
  if (getDataMode() === "snapshot") {
    return { limit: 50, offset: 0, items: [] };
  }
  return apiJson("/api/v1/admin/invites", AdminInviteListResponseSchema);
}

export async function createAdminInvite(input: {
  role: string;
  store_ids: string[];
  ttl_hours: number;
}): Promise<InviteCreateResponse> {
  if (getDataMode() === "snapshot") {
    return {
      invite_id: `demo-inv-${Date.now()}`,
      invite_code: "DEMO-ONLY-NOT-REAL",
      role: input.role,
      store_ids: input.store_ids,
      expires_at: new Date(
        Date.now() + input.ttl_hours * 3600_000,
      ).toISOString(),
    };
  }
  return apiJson("/api/v1/auth/invites", InviteCreateResponseSchema, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchAdminAccessRequests(): Promise<AdminAccessRequestListResponse> {
  if (getDataMode() === "snapshot") {
    return { limit: 50, offset: 0, items: [] };
  }
  return apiJson(
    "/api/v1/admin/access-requests",
    AdminAccessRequestListResponseSchema,
  );
}

export async function approveAccessRequest(
  requestId: string,
  role: string,
  storeIds: string[],
): Promise<AccessRequestApprovedResponse> {
  return apiJson(
    `/api/v1/auth/access-requests/${encodeURIComponent(requestId)}/approve`,
    AccessRequestApprovedResponseSchema,
    {
      method: "POST",
      body: JSON.stringify({ role, store_ids: storeIds }),
    },
  );
}

export async function denyAccessRequest(requestId: string): Promise<void> {
  await apiJson(
    `/api/v1/auth/access-requests/${encodeURIComponent(requestId)}/deny`,
    z.object({
      request_id: z.string(),
      status: z.string(),
      username: z.string(),
    }),
    { method: "POST" },
  );
}

export async function fetchAdminConfigs(): Promise<AdminConfigListResponse> {
  if (getDataMode() === "snapshot") {
    return { limit: 50, offset: 0, items: [...demoConfigs] };
  }
  return apiJson(
    "/api/v1/admin/config-versions",
    AdminConfigListResponseSchema,
  );
}

export async function createAdminConfig(
  payload: Record<string, unknown>,
): Promise<AdminConfigItem> {
  if (getDataMode() === "snapshot") {
    const next: AdminConfigItem = {
      config_id: `cfg-demo-v${demoConfigs.length + 1}`,
      version: demoConfigs.length + 1,
      created_by: "demo-admin",
      created_at: new Date().toISOString(),
      payload,
    };
    demoConfigs.unshift(next);
    return next;
  }
  return apiJson("/api/v1/admin/config-versions", AdminConfigItemSchema, {
    method: "POST",
    body: JSON.stringify({ payload }),
  });
}

export async function fetchAdminAudit(): Promise<AdminAuditListResponse> {
  if (getDataMode() === "snapshot") {
    return {
      chain_valid: true,
      entries_checked: 1,
      limit: 50,
      offset: 0,
      items: [
        {
          audit_id: "aud-demo-1",
          seq: 1,
          action: "demo.snapshot_loaded",
          actor_user_id: null,
          target_type: "system",
          target_id: "snapshot",
          details: { note: "synthetic demo only" },
          entry_hash: "0".repeat(64),
          created_at: "2026-12-16T06:00:00Z",
        },
      ],
    };
  }
  return apiJson("/api/v1/admin/audit", AdminAuditListResponseSchema);
}

export async function fetchAdminJobs(): Promise<AdminJobListResponse> {
  if (getDataMode() === "snapshot") {
    return { limit: 50, offset: 0, items: [] };
  }
  return apiJson("/api/v1/admin/jobs", AdminJobListResponseSchema);
}

export async function triggerRunDetectNow(input: {
  store_id?: string | null;
  target_date?: string | null;
  use_sample?: boolean;
}): Promise<AdminRunDetectResponse> {
  if (getDataMode() === "snapshot") {
    return {
      job_id: "demo-job-1",
      status: "demo_skipped",
      candidates_written: 0,
      chart_points_written: 0,
      source: "synthetic",
    };
  }
  return apiJson("/api/v1/admin/run-detect-now", AdminRunDetectResponseSchema, {
    method: "POST",
    body: JSON.stringify({
      background: false,
      store_id: input.store_id ?? null,
      target_date: input.target_date ?? null,
      use_sample: Boolean(input.use_sample),
      timeout_seconds: 60,
    }),
  });
}

// ── Datasets & Runs ─────────────────────────────────────────────────────
export async function fetchDatasets(): Promise<DatasetListResponse> {
  if (getDataMode() === "snapshot") {
    return { limit: 50, offset: 0, items: [] };
  }
  return apiJson("/api/v1/datasets", DatasetListResponseSchema);
}

export async function fetchDatasetDetail(
  datasetId: string,
): Promise<DatasetDetailResponse> {
  return apiJson(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}`,
    DatasetDetailResponseSchema,
  );
}

export function uploadDatasetWithProgress(
  formData: FormData,
  onProgress: (percent: number) => void,
): Promise<DatasetSummary> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/datasets", true);
    xhr.withCredentials = true;
    xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // leave null
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const parsed = DatasetSummarySchema.safeParse(body);
        if (parsed.success) {
          resolve(parsed.data);
        } else {
          reject(
            new DataSourceError(
              `Invalid upload response: ${parsed.error.issues[0]?.message ?? "schema mismatch"}`,
              502,
            ),
          );
        }
      } else {
        const detail =
          body && typeof body === "object" && "detail" in body
            ? String((body as { detail: unknown }).detail)
            : `Upload rejected (HTTP ${xhr.status})`;
        reject(new DataSourceError(detail, xhr.status));
      }
    };
    xhr.onerror = () =>
      reject(new DataSourceError("Network error during dataset upload.", 0));
    xhr.send(formData);
  });
}

export async function startDatasetRun(
  datasetId: string,
  input: {
    config_name: string;
    as_of_from?: string | null;
    as_of_to?: string | null;
    background?: boolean;
  },
): Promise<DatasetRunSummary> {
  return apiJson(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/runs`,
    DatasetRunSummarySchema,
    {
      method: "POST",
      body: JSON.stringify({
        config_name: input.config_name,
        as_of_from: input.as_of_from ?? null,
        as_of_to: input.as_of_to ?? null,
        background: input.background ?? true,
      }),
    },
  );
}

export async function fetchRunStatus(
  runId: string,
): Promise<DatasetRunSummary> {
  return apiJson(
    `/api/v1/runs/${encodeURIComponent(runId)}`,
    DatasetRunSummarySchema,
  );
}

export async function fetchRunLists(
  runId: string,
  storeId?: string,
  date?: string,
): Promise<DatasetRunListsResponse> {
  const qs = new URLSearchParams({ limit: "50" });
  if (storeId) qs.set("store_id", storeId);
  if (date) qs.set("date", date);
  return apiJson(
    `/api/v1/runs/${encodeURIComponent(runId)}/lists?${qs.toString()}`,
    DatasetRunListsResponseSchema,
  );
}

export async function cancelDatasetRun(
  runId: string,
): Promise<DatasetRunSummary> {
  return apiJson(
    `/api/v1/runs/${encodeURIComponent(runId)}/cancel`,
    DatasetRunSummarySchema,
    { method: "POST" },
  );
}
