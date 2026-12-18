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

export const SnapshotSchema = z.object({
  source: z.string().min(1),
  stores: z.array(StoreSummarySchema).min(1),
  dates_by_store: z.record(z.string(), z.array(z.string())),
  lists: z.record(z.string(), z.record(z.string(), DailyListResponseSchema)),
  series: z.record(z.string(), SkuSeriesResponseSchema),
  evidence: EvidenceResponseSchema.nullable().optional(),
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
export type SnapshotPayload = z.infer<typeof SnapshotSchema>;
