/**
 * Zod schemas derived strictly from `docs/openapi.json` (Prompt F2).
 * Never invent fields not declared by the backend API contract.
 */
import { z } from "zod";

export const VerdictReasonCodeSchema = z.enum([
  "found_phantom",
  "shelf_fine",
  "misplaced",
  "delisted",
  "skipped",
]);

export const VerdictItemSchema = z.object({
  verdict_id: z.string(),
  store_id: z.string(),
  sku_id: z.string(),
  verdict_date: z.string(),
  reason_code: z.string(),
  user_id: z.string(),
  notes: z.string().nullable().optional(),
  idempotency_key: z.string(),
  created_at: z.string(),
});

export const VerdictListResponseSchema = z.object({
  store_id: z.string(),
  items: z.array(VerdictItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const VerdictCreateResponseSchema = z.object({
  verdict_id: z.string(),
  store_id: z.string(),
  sku_id: z.string(),
  verdict_date: z.string(),
  reason_code: z.string(),
  notes: z.string().nullable().optional(),
  idempotency_key: z.string(),
  idempotent_replay: z.boolean(),
  superseded_by_conflict: z.boolean(),
  effective_verdict_id: z.string().nullable().optional(),
  state_reset_queued: z.boolean(),
  stock_adjustment: z.unknown().nullable().optional(),
  reorder_suggestion: z.unknown().nullable().optional(),
  created_at: z.string(),
});

export const VerdictUndoResponseSchema = z.object({
  verdict_id: z.string(),
  filter_state_restored: z.boolean(),
  reverted_adjustment: z.unknown().nullable().optional(),
});

export const SystemicIssueItemSchema = z.object({
  issue_id: z.string(),
  issue_date: z.string(),
  sku_id: z.string(),
  onset_date: z.string().nullable().optional(),
  affected_store_count: z.number().int(),
  affected_store_ids: z.array(z.string()),
  estimated_lost_units: z.number(),
  summary: z.string(),
});

export const SystemicQueueResponseSchema = z.object({
  items: z.array(SystemicIssueItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const BlindSpotItemSchema = z.object({
  record_id: z.string(),
  store_id: z.string(),
  sku_id: z.string(),
  expected_daily_demand: z.number(),
  days_to_detect: z.number().int().nullable().optional(),
  is_blind_spot: z.boolean(),
  cycle_count_cadence_days: z.number().int().nullable().optional(),
});

export const BlindSpotMapResponseSchema = z.object({
  blind_spot_count: z.number().int(),
  total_returned: z.number().int(),
  items: z.array(BlindSpotItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const StoreHealthWeekSchema = z.object({
  health_id: z.string(),
  store_id: z.string(),
  week_start: z.string(),
  phantom_rate_estimate: z.number(),
  phantom_rate_ci_low: z.number(),
  phantom_rate_ci_high: z.number(),
  trend_delta: z.number(),
  cause_mix: z.record(z.string(), z.unknown()),
  blind_spot_count: z.number().int(),
});

export const StoreHealthResponseSchema = z.object({
  store_id: z.string(),
  weeks: z.array(StoreHealthWeekSchema),
  digest_lines: z.array(z.string()),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const FixCardItemSchema = z.object({
  verdict_id: z.string(),
  store_id: z.string(),
  sku_id: z.string(),
  verdict_date: z.string(),
  previous_on_hand: z.number().nullable().optional(),
  new_on_hand: z.number().nullable().optional(),
  suggested_reorder_qty: z.number().nullable().optional(),
  lead_time_days: z.number().int().nullable().optional(),
  is_reverted: z.boolean(),
});

export const FixCardsResponseSchema = z.object({
  store_id: z.string(),
  cards: z.array(FixCardItemSchema),
  recovery: z.record(z.string(), z.unknown()),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const ImpactReportResponseSchema = z.object({
  dataset_name: z.string(),
  dataset_sha256: z.string(),
  formula: z.record(z.string(), z.unknown()),
  tagged_inputs: z.array(z.record(z.string(), z.unknown())),
  dev_stores_summary: z.record(z.string(), z.unknown()),
  chain_scaled_summary: z.record(z.string(), z.unknown()),
  dev_monte_carlo: z.record(z.string(), z.unknown()),
  chain_monte_carlo: z.record(z.string(), z.unknown()),
  sensitivity_table: z.array(z.record(z.string(), z.unknown())),
  benchmark_comparison: z.array(z.record(z.string(), z.unknown())),
  methodology_notes: z.array(z.string()),
});

export const ImpactRecalculateRequestSchema = z.object({
  scope_mode: z.enum(["chain", "dev"]),
  checks_per_store_per_year: z.number().nullable().optional(),
  minutes_per_check: z.number().nullable().optional(),
  wage_per_hour_inr: z.number().nullable().optional(),
  substitution_rate: z.number().nullable().optional(),
  recovery_rate: z.number().nullable().optional(),
  store_similarity_scale: z.number().nullable().optional(),
});

export const ImpactRecalculateResponseSchema = z.object({
  scope_mode: z.string(),
  assumptions: z.record(z.string(), z.unknown()),
  summary: z.record(z.string(), z.unknown()),
});

export const ModelLabSummaryResponseSchema = z.object({
  latest_backtest: z.record(z.string(), z.unknown()).nullable().optional(),
  dev_score: z.record(z.string(), z.unknown()).nullable().optional(),
  learned_validation: z.record(z.string(), z.unknown()).nullable().optional(),
  asof_check: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const AdminUserItemSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  role: z.string(),
  store_ids: z.array(z.string()),
  is_active: z.boolean(),
  created_at: z.string(),
});

export const AdminUserListResponseSchema = z.object({
  items: z.array(AdminUserItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const AdminInviteItemSchema = z.object({
  invite_id: z.string(),
  role: z.string(),
  store_ids: z.array(z.string()),
  created_by: z.string(),
  expires_at: z.string(),
  is_used: z.boolean(),
  used_at: z.string().nullable().optional(),
  created_at: z.string(),
});

export const AdminInviteListResponseSchema = z.object({
  items: z.array(AdminInviteItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const InviteCreateResponseSchema = z.object({
  invite_id: z.string(),
  invite_code: z.string(),
  role: z.string(),
  store_ids: z.array(z.string()),
  expires_at: z.string(),
});

export const AdminAccessRequestItemSchema = z.object({
  request_id: z.string(),
  username: z.string(),
  note: z.string(),
  status: z.string(),
  assigned_role: z.string().nullable().optional(),
  assigned_store_ids: z.array(z.string()),
  reviewed_by: z.string().nullable().optional(),
  reviewed_at: z.string().nullable().optional(),
  created_at: z.string(),
});

export const AdminAccessRequestListResponseSchema = z.object({
  items: z.array(AdminAccessRequestItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const AccessRequestApprovedResponseSchema = z.object({
  request_id: z.string(),
  username: z.string(),
  status: z.string(),
  user_id: z.string(),
  role: z.string(),
  store_ids: z.array(z.string()),
  reset_token: z.string(),
});

export const AdminConfigItemSchema = z.object({
  config_id: z.string(),
  version: z.number().int(),
  created_by: z.string(),
  payload: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});

export const AdminConfigListResponseSchema = z.object({
  items: z.array(AdminConfigItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const AdminAuditItemSchema = z.object({
  audit_id: z.string(),
  seq: z.number().int(),
  action: z.string(),
  actor_user_id: z.string().nullable().optional(),
  target_type: z.string(),
  target_id: z.string(),
  details: z.record(z.string(), z.unknown()),
  entry_hash: z.string(),
  created_at: z.string(),
});

export const AdminAuditListResponseSchema = z.object({
  chain_valid: z.boolean(),
  entries_checked: z.number().int(),
  items: z.array(AdminAuditItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const AdminDataHealthResponseSchema = z.object({
  artifacts_present: z.record(z.string(), z.unknown()),
  audit_chain_valid: z.boolean(),
  latest_ingest: z.unknown().nullable().optional(),
  table_counts: z.record(z.string(), z.unknown()),
});

export const AdminJobDurationsSchema = z.object({
  count: z.number().int(),
  avg_ms: z.number(),
  max_ms: z.number(),
  total_ms: z.number(),
  last_ms: z.number().nullable().optional(),
});

export const AdminQuarantineRateSchema = z.object({
  ingest_runs_count: z.number().int(),
  total_rows_in: z.number().int(),
  total_rows_quarantined: z.number().int(),
  overall_rate: z.number(),
  latest_rate: z.number().nullable().optional(),
});

export const AdminOperationalHealthResponseSchema = z.object({
  requests: z.number().int(),
  failures: z.number().int(),
  auth_failures: z.number().int(),
  quarantine_rate: AdminQuarantineRateSchema,
  job_durations: AdminJobDurationsSchema,
});

export const AdminJobItemSchema = z.object({
  job_id: z.string(),
  job_type: z.string(),
  status: z.string(),
  idempotency_key: z.string(),
  checkpoint: z.record(z.string(), z.unknown()),
  error_message: z.string().nullable().optional(),
  source: z.string(),
  started_at: z.string(),
  updated_at: z.string(),
  finished_at: z.string().nullable().optional(),
});

export const AdminJobListResponseSchema = z.object({
  items: z.array(AdminJobItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const AdminRunDetectResponseSchema = z.object({
  job_id: z.string(),
  status: z.string(),
  candidates_written: z.number().int(),
  chart_points_written: z.number().int(),
  source: z.string(),
});

export const DatasetSummarySchema = z.object({
  dataset_id: z.string(),
  name: z.string(),
  sha256: z.string(),
  byte_size: z.number().int(),
  status: z.string(),
  schema_map_version: z.number().int(),
  row_count: z.number().int(),
  store_count: z.number().int(),
  sku_count: z.number().int(),
  date_min: z.string().nullable().optional(),
  date_max: z.string().nullable().optional(),
  has_labels: z.boolean(),
  uploaded_by: z.string(),
  validation_report_path: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()),
  idempotent_replay: z.boolean(),
  created_at: z.string(),
});

export const DatasetListResponseSchema = z.object({
  items: z.array(DatasetSummarySchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export const DatasetRunSummarySchema = z.object({
  run_id: z.string(),
  dataset_id: z.string(),
  config_name: z.string(),
  config_hash: z.string(),
  code_version: z.string(),
  as_of_from: z.string().nullable().optional(),
  as_of_to: z.string().nullable().optional(),
  status: z.string(),
  progress: z.number(),
  result_hash: z.string().nullable().optional(),
  accuracy_status: z.string(),
  precision_at_20: z.number().nullable().optional(),
  report_path: z.string().nullable().optional(),
  summary: z.record(z.string(), z.unknown()),
  idempotent_replay: z.boolean(),
  started_at: z.string(),
  finished_at: z.string().nullable().optional(),
});

export const DatasetDetailResponseSchema = z.object({
  dataset: DatasetSummarySchema,
  runs: z.array(DatasetRunSummarySchema),
});

export const DatasetRunResultItemSchema = z.object({
  result_id: z.string(),
  run_id: z.string(),
  date: z.string(),
  store_id: z.string(),
  sku_id: z.string(),
  rank: z.number().int(),
  score: z.number(),
  predicted_type: z.string(),
  evidence_status: z.string(),
  reason: z.string(),
  evidence: z.record(z.string(), z.unknown()),
});

export const DatasetRunListsResponseSchema = z.object({
  run_id: z.string(),
  status: z.string(),
  accuracy_status: z.string(),
  precision_at_20: z.number().nullable().optional(),
  items: z.array(DatasetRunResultItemSchema),
  limit: z.number().int(),
  offset: z.number().int(),
});

export type VerdictItem = z.infer<typeof VerdictItemSchema>;
export type VerdictListResponse = z.infer<typeof VerdictListResponseSchema>;
export type VerdictCreateResponse = z.infer<typeof VerdictCreateResponseSchema>;
export type VerdictUndoResponse = z.infer<typeof VerdictUndoResponseSchema>;
export type SystemicIssueItem = z.infer<typeof SystemicIssueItemSchema>;
export type SystemicQueueResponse = z.infer<typeof SystemicQueueResponseSchema>;
export type BlindSpotItem = z.infer<typeof BlindSpotItemSchema>;
export type BlindSpotMapResponse = z.infer<typeof BlindSpotMapResponseSchema>;
export type StoreHealthWeek = z.infer<typeof StoreHealthWeekSchema>;
export type StoreHealthResponse = z.infer<typeof StoreHealthResponseSchema>;
export type FixCardItem = z.infer<typeof FixCardItemSchema>;
export type FixCardsResponse = z.infer<typeof FixCardsResponseSchema>;
export type ImpactReportResponse = z.infer<typeof ImpactReportResponseSchema>;
export type ImpactRecalculateRequest = z.infer<
  typeof ImpactRecalculateRequestSchema
>;
export type ImpactRecalculateResponse = z.infer<
  typeof ImpactRecalculateResponseSchema
>;
export type ModelLabSummaryResponse = z.infer<
  typeof ModelLabSummaryResponseSchema
>;
export type AdminUserItem = z.infer<typeof AdminUserItemSchema>;
export type AdminUserListResponse = z.infer<typeof AdminUserListResponseSchema>;
export type AdminInviteItem = z.infer<typeof AdminInviteItemSchema>;
export type AdminInviteListResponse = z.infer<
  typeof AdminInviteListResponseSchema
>;
export type InviteCreateResponse = z.infer<typeof InviteCreateResponseSchema>;
export type AdminAccessRequestItem = z.infer<
  typeof AdminAccessRequestItemSchema
>;
export type AdminAccessRequestListResponse = z.infer<
  typeof AdminAccessRequestListResponseSchema
>;
export type AccessRequestApprovedResponse = z.infer<
  typeof AccessRequestApprovedResponseSchema
>;
export type AdminConfigItem = z.infer<typeof AdminConfigItemSchema>;
export type AdminConfigListResponse = z.infer<
  typeof AdminConfigListResponseSchema
>;
export type AdminAuditItem = z.infer<typeof AdminAuditItemSchema>;
export type AdminAuditListResponse = z.infer<
  typeof AdminAuditListResponseSchema
>;
export type AdminDataHealthResponse = z.infer<
  typeof AdminDataHealthResponseSchema
>;
export type AdminOperationalHealthResponse = z.infer<
  typeof AdminOperationalHealthResponseSchema
>;
export type AdminJobItem = z.infer<typeof AdminJobItemSchema>;
export type AdminJobListResponse = z.infer<typeof AdminJobListResponseSchema>;
export type AdminRunDetectResponse = z.infer<
  typeof AdminRunDetectResponseSchema
>;
export type DatasetSummary = z.infer<typeof DatasetSummarySchema>;
export type DatasetListResponse = z.infer<typeof DatasetListResponseSchema>;
export type DatasetRunSummary = z.infer<typeof DatasetRunSummarySchema>;
export type DatasetDetailResponse = z.infer<typeof DatasetDetailResponseSchema>;
export type DatasetRunListsResponse = z.infer<
  typeof DatasetRunListsResponseSchema
>;
