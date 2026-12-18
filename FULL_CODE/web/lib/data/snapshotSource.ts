import { DataSource, DataSourceError } from "./apiSource";
import {
  AnalyticsOverviewResponse,
  ChainAnalyticsResponse,
  DailyListResponse,
  DatesResponse,
  EvidenceResponse,
  SkuSeriesResponse,
  SnapshotPayload,
  SnapshotSchema,
  StoreAnalyticsResponse,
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

  async getAnalyticsOverview(
    dateFrom?: string,
    dateTo?: string,
  ): Promise<AnalyticsOverviewResponse> {
    const snap = await this.load();
    if (!snap.analytics) {
      throw new DataSourceError(
        "Analytics data is missing from this snapshot — please regenerate the snapshot.",
        404,
      );
    }
    const base = snap.analytics.overview;
    if (!dateFrom && !dateTo) {
      return base;
    }
    const effFrom = dateFrom ?? base.date_from;
    const effTo = dateTo ?? base.date_to;
    if (effFrom === base.date_from && effTo === base.date_to) {
      return base;
    }
    // Recompute store overview cleanly from stored daily breakdown when window is narrowed in snapshot mode.
    const storeEntries = Object.values(snap.analytics.stores);
    const updatedStores = base.stores.map((s) => {
      const detail = snap.analytics?.stores[s.store_id];
      if (!detail) return s;
      const sliced = detail.daily.filter(
        (d) => d.date >= effFrom && d.date <= effTo,
      );
      const flagged = sliced.reduce((acc, d) => acc + d.flagged_total, 0);
      const phantom = sliced.reduce((acc, d) => acc + d.phantom, 0);
      const misplaced = sliced.reduce((acc, d) => acc + d.misplaced, 0);
      const delisted = sliced.reduce((acc, d) => acc + d.delisted, 0);
      const blank = sliced.reduce((acc, d) => acc + d.blank, 0);
      const units = sliced.reduce((acc, d) => acc + d.units_sold_total, 0);
      return {
        ...s,
        flagged_total: flagged,
        phantom,
        misplaced,
        delisted,
        blank,
        units_sold_total: Number(units.toFixed(2)),
        flags_per_1000_units:
          units > 0 ? Number(((flagged / units) * 1000).toFixed(3)) : null,
      };
    });
    const phantomTotal = updatedStores.reduce((a, r) => a + r.phantom, 0);
    const misplacedTotal = updatedStores.reduce((a, r) => a + r.misplaced, 0);
    const delistedTotal = updatedStores.reduce((a, r) => a + r.delisted, 0);
    const blankTotal = updatedStores.reduce((a, r) => a + r.blank, 0);
    const totalFlags =
      phantomTotal + misplacedTotal + delistedTotal + blankTotal;
    const stabilities = storeEntries
      .map((st) => st.list_stability)
      .filter((v) => v > 0);
    return {
      ...base,
      date_from: effFrom,
      date_to: effTo,
      stores_with_flags: updatedStores.filter((r) => r.flagged_total > 0)
        .length,
      total_flags: totalFlags,
      phantom_total: phantomTotal,
      misplaced_total: misplacedTotal,
      delisted_total: delistedTotal,
      blank_total: blankTotal,
      phantom_share:
        totalFlags > 0 ? Number((phantomTotal / totalFlags).toFixed(4)) : 0,
      misplaced_share:
        totalFlags > 0 ? Number((misplacedTotal / totalFlags).toFixed(4)) : 0,
      avg_list_stability:
        stabilities.length > 0
          ? Number(
              (
                stabilities.reduce((a, b) => a + b, 0) / stabilities.length
              ).toFixed(4),
            )
          : base.avg_list_stability,
      stores: updatedStores.sort((a, b) => b.flagged_total - a.flagged_total),
    };
  }

  async getAnalyticsStore(
    storeId: string,
    dateFrom?: string,
    dateTo?: string,
  ): Promise<StoreAnalyticsResponse> {
    const snap = await this.load();
    if (!snap.analytics) {
      throw new DataSourceError(
        "Analytics data is missing from this snapshot — please regenerate the snapshot.",
        404,
      );
    }
    const detail = snap.analytics.stores[storeId];
    if (!detail) {
      throw new DataSourceError(
        `No analytics available in snapshot for store '${storeId}'.`,
        404,
      );
    }
    if (!dateFrom && !dateTo) {
      return detail;
    }
    const effFrom = dateFrom ?? detail.date_from;
    const effTo = dateTo ?? detail.date_to;
    return {
      ...detail,
      date_from: effFrom,
      date_to: effTo,
      daily: detail.daily.filter((d) => d.date >= effFrom && d.date <= effTo),
    };
  }

  async getAnalyticsChain(date?: string): Promise<ChainAnalyticsResponse> {
    const snap = await this.load();
    if (!snap.analytics) {
      throw new DataSourceError(
        "Analytics data is missing from this snapshot — please regenerate the snapshot.",
        404,
      );
    }
    const chainMap = snap.analytics.chain;
    const targetKey =
      date && chainMap[date] ? date : Object.keys(chainMap).sort().pop();
    if (!targetKey || !chainMap[targetKey]) {
      throw new DataSourceError(
        "No chain analytics entry found in snapshot — please regenerate the snapshot.",
        404,
      );
    }
    return chainMap[targetKey];
  }
}
