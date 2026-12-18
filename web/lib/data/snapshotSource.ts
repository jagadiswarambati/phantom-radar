import { DataSource, DataSourceError } from "./apiSource";
import {
  DailyListResponse,
  DatesResponse,
  EvidenceResponse,
  SkuSeriesResponse,
  SnapshotPayload,
  SnapshotSchema,
  StoresResponse,
} from "./schemas";

export class SnapshotDataSource implements DataSource {
  readonly mode = "snapshot" as const;
  private cached: SnapshotPayload | null = null;
  private readonly url: string;
  private readonly injected?: unknown;

  constructor(options?: { url?: string; data?: unknown }) {
    this.url = options?.url ?? "/demo/snapshot.json";
    this.injected = options?.data;
  }

  private async load(): Promise<SnapshotPayload> {
    if (this.cached) {
      return this.cached;
    }
    let raw: unknown = this.injected;
    if (raw === undefined) {
      const res = await fetch(this.url, { cache: "no-store" });
      if (!res.ok) {
        throw new DataSourceError(
          `Snapshot file not available (HTTP ${res.status}). Run cli.export_snapshot first.`,
          res.status,
        );
      }
      raw = await res.json();
    }
    const parsed = SnapshotSchema.safeParse(raw);
    if (!parsed.success) {
      throw new DataSourceError(
        `Snapshot failed schema validation: ${parsed.error.issues[0]?.message ?? "invalid JSON"}`,
        502,
      );
    }
    this.cached = parsed.data;
    return parsed.data;
  }

  async getBannerText(): Promise<string | null> {
    const snap = await this.load();
    return `Demo data: ${snap.source}`;
  }

  async getStores(): Promise<StoresResponse> {
    const snap = await this.load();
    return { stores: snap.stores };
  }

  async getDates(storeId: string): Promise<DatesResponse> {
    const snap = await this.load();
    const dates = snap.dates_by_store[storeId];
    if (!dates) {
      throw new DataSourceError(
        `No snapshot dates for store '${storeId}'.`,
        404,
      );
    }
    return { store_id: storeId, dates };
  }

  async getList(storeId: string, date: string): Promise<DailyListResponse> {
    const snap = await this.load();
    const daily = snap.lists[storeId]?.[date];
    if (!daily) {
      throw new DataSourceError(
        `No snapshot list for store '${storeId}' on ${date}.`,
        404,
      );
    }
    return daily;
  }

  async getSeries(
    storeId: string,
    skuId: string,
    endDate: string,
    days = 60,
  ): Promise<SkuSeriesResponse> {
    const snap = await this.load();
    const exact = snap.series[`${storeId}|${skuId}|${endDate}`];
    if (!exact) {
      throw new DataSourceError(
        `No snapshot chart series for ${storeId}/${skuId} on ${endDate}.`,
        404,
      );
    }
    return {
      ...exact,
      rows: exact.rows.slice(-Math.max(1, days)),
    };
  }

  async getEvidence(): Promise<EvidenceResponse | null> {
    const snap = await this.load();
    return snap.evidence ?? null;
  }
}
