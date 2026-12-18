import { z } from "zod";

export const UserProfileSchema = z.object({
  user_id: z.string().min(1),
  username: z.string().min(1),
  role: z.string().min(1),
  store_ids: z.array(z.string()),
});

export const StoreSummarySchema = z.object({
  store_id: z.string().min(1),
  name: z.string().min(1),
  store_format: z.string().min(1),
  region: z.string().min(1),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  label_split: z.string().nullable().optional(),
  source: z.string().min(1),
});

export const StoresResponseSchema = z.object({
  stores: z.array(StoreSummarySchema),
});

export const DatesResponseSchema = z.object({
  store_id: z.string().min(1),
  dates: z.array(z.string().min(1)),
});

export const ListItemSchema = z.object({
  rank: z.number().int().min(1),
  sku_id: z.string().min(1),
  sku_name: z.string().min(1),
  category: z.string().nullable().optional(),
  predicted_type: z.string(),
  confidence: z.number(),
  reason: z.string().min(1),
  known_label: z.string().nullable().optional(),
});

export const DailyListResponseSchema = z.object({
  store_id: z.string().min(1),
  date: z.string().min(1),
  label_split: z.string().nullable().optional(),
  items: z.array(ListItemSchema).max(20),
});

export const SeriesPointSchema = z.object({
  date: z.string().min(1),
  units_sold: z.number().nullable(),
  on_hand_eod: z.number().nullable(),
  on_promo: z.boolean(),
});

export const SkuSeriesResponseSchema = z.object({
  store_id: z.string().min(1),
  sku_id: z.string().min(1),
  end_date: z.string().min(1),
  usual_rate_28d: z.number().nullable(),
  silent_run_days: z.number().int().min(0),
  rows: z.array(SeriesPointSchema),
});

export const EvidenceResponseSchema = z.object({
  file_date: z.string().min(1),
  report: z.record(z.string(), z.unknown()),
});

export const StoreOverviewRowSchema = z.object({
  store_id: z.string().min(1),
  name: z.string().min(1),
  store_format: z.string().min(1),
  region: z.string().min(1),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  label_split: z.string().nullable().optional(),
  flagged_total: z.number().int().min(0),
  phantom: z.number().int().min(0),
  misplaced: z.number().int().min(0),
  delisted: z.number().int().min(0),
  blank: z.number().int().min(0),
  mean_confidence: z.number(),
  units_sold_total: z.number(),
  flags_per_1000_units: z.number().nullable().optional(),
  dev_hit_rate: z.number().nullable().optional(),
});

export const AnalyticsOverviewResponseSchema = z.object({
  date_from: z.string().min(1),
  date_to: z.string().min(1),
  available_min_date: z.string().min(1),
  available_max_date: z.string().min(1),
  stores_with_flags: z.number().int().min(0),
  total_flags: z.number().int().min(0),
  phantom_total: z.number().int().min(0),
  misplaced_total: z.number().int().min(0),
  delisted_total: z.number().int().min(0),
  blank_total: z.number().int().min(0),
  phantom_share: z.number(),
  misplaced_share: z.number(),
  avg_list_stability: z.number(),
  stores: z.array(StoreOverviewRowSchema),
});

export const StoreDailyPointSchema = z.object({
  date: z.string().min(1),
  units_sold_total: z.number(),
  flagged_total: z.number().int().min(0),
  phantom: z.number().int().min(0),
  misplaced: z.number().int().min(0),
  delisted: z.number().int().min(0),
  blank: z.number().int().min(0),
  list_stability: z.number().nullable().optional(),
});

export const CategoryFlagSchema = z.object({
  category: z.string().min(1),
  flagged_total: z.number().int().min(0),
  phantom: z.number().int().min(0),
  misplaced: z.number().int().min(0),
  delisted: z.number().int().min(0),
});

export const PersistentSkuSchema = z.object({
  sku_id: z.string().min(1),
  sku_name: z.string().min(1),
  category: z.string().nullable().optional(),
  days_listed: z.number().int().min(0),
  mean_confidence: z.number(),
  latest_type: z.string(),
});

export const StoreAnalyticsResponseSchema = z.object({
  store_id: z.string().min(1),
  name: z.string().min(1),
  store_format: z.string().min(1),
  region: z.string().min(1),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  label_split: z.string().nullable().optional(),
  date_from: z.string().min(1),
  date_to: z.string().min(1),
  available_min_date: z.string().min(1),
  available_max_date: z.string().min(1),
  list_stability: z.number(),
  dev_hit_rate: z.number().nullable().optional(),
  daily: z.array(StoreDailyPointSchema),
  top_categories: z.array(CategoryFlagSchema),
  persistent_skus: z.array(PersistentSkuSchema),
});

export const ChainMultiStoreSkuSchema = z.object({
  sku_id: z.string().min(1),
  sku_name: z.string().min(1),
  category: z.string().nullable().optional(),
  store_count: z.number().int().min(0),
  store_ids: z.array(z.string()),
  mean_confidence: z.number(),
  hypothesis_label: z.string().min(1),
});

export const GroupTotalsSchema = z.object({
  group_name: z.string().min(1),
  store_count: z.number().int().min(0),
  flagged_total: z.number().int().min(0),
  phantom: z.number().int().min(0),
  misplaced: z.number().int().min(0),
  delisted: z.number().int().min(0),
  units_sold_total: z.number(),
});

export const ChainAnalyticsResponseSchema = z.object({
  date: z.string().min(1),
  available_min_date: z.string().min(1),
  available_max_date: z.string().min(1),
  multi_store_skus: z.array(ChainMultiStoreSkuSchema),
  by_format: z.array(GroupTotalsSchema),
  by_region: z.array(GroupTotalsSchema),
});

export const SnapshotAnalyticsSchema = z.object({
  overview: AnalyticsOverviewResponseSchema,
  stores: z.record(z.string(), StoreAnalyticsResponseSchema),
  chain: z.record(z.string(), ChainAnalyticsResponseSchema),
});

export const SnapshotSchema = z.object({
  source: z.string().min(1),
  stores: z.array(StoreSummarySchema).min(1),
  dates_by_store: z.record(z.string(), z.array(z.string())),
  lists: z.record(z.string(), z.record(z.string(), DailyListResponseSchema)),
  series: z.record(z.string(), SkuSeriesResponseSchema),
  evidence: EvidenceResponseSchema.nullable().optional(),
  analytics: SnapshotAnalyticsSchema.nullable().optional(),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;
export type StoreSummary = z.infer<typeof StoreSummarySchema>;
export type StoresResponse = z.infer<typeof StoresResponseSchema>;
export type DatesResponse = z.infer<typeof DatesResponseSchema>;
export type ListItem = z.infer<typeof ListItemSchema>;
export type DailyListResponse = z.infer<typeof DailyListResponseSchema>;
export type SeriesPoint = z.infer<typeof SeriesPointSchema>;
export type SkuSeriesResponse = z.infer<typeof SkuSeriesResponseSchema>;
export type EvidenceResponse = z.infer<typeof EvidenceResponseSchema>;
export type StoreOverviewRow = z.infer<typeof StoreOverviewRowSchema>;
export type AnalyticsOverviewResponse = z.infer<
  typeof AnalyticsOverviewResponseSchema
>;
export type StoreDailyPoint = z.infer<typeof StoreDailyPointSchema>;
export type CategoryFlag = z.infer<typeof CategoryFlagSchema>;
export type PersistentSku = z.infer<typeof PersistentSkuSchema>;
export type StoreAnalyticsResponse = z.infer<
  typeof StoreAnalyticsResponseSchema
>;
export type ChainMultiStoreSku = z.infer<typeof ChainMultiStoreSkuSchema>;
export type GroupTotals = z.infer<typeof GroupTotalsSchema>;
export type ChainAnalyticsResponse = z.infer<
  typeof ChainAnalyticsResponseSchema
>;
export type SnapshotPayload = z.infer<typeof SnapshotSchema>;
