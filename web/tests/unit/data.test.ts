import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiDataSource,
  DataSourceError,
  DailyListResponseSchema,
  SnapshotDataSource,
  SnapshotSchema,
} from "../../lib/data";

function loadSampleFixture(): unknown {
  const fixturePath = path.resolve(
    __dirname,
    "../fixtures/snapshot.sample.json",
  );
  return JSON.parse(readFileSync(fixturePath, "utf-8"));
}

describe("Zod schemas and data sources", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses committed sample snapshot fixture cleanly", async () => {
    const raw = loadSampleFixture();
    const parsed = SnapshotSchema.safeParse(raw);
    expect(parsed.success).toBe(true);

    const ds = new SnapshotDataSource({ data: raw });
    expect(await ds.getBannerText()).toContain("Demo data:");

    const { stores } = await ds.getStores();
    expect(stores.length).toBeGreaterThan(0);

    const storeId = stores[0]!.store_id;
    const { dates } = await ds.getDates(storeId);
    expect(dates.length).toBeGreaterThan(0);

    const list = await ds.getList(storeId, dates[0]!);
    expect(list.items.length).toBeGreaterThan(0);
    expect(list.items.length).toBeLessThanOrEqual(20);

    const series = await ds.getSeries(
      storeId,
      list.items[0]!.sku_id,
      dates[0]!,
      60,
    );
    expect(series.rows.length).toBeGreaterThan(0);
    expect(await ds.getEvidence()).toBeNull();
  });

  it("rejects malformed API response with DataSourceError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ unexpected: true }),
      })),
    );
    const api = new ApiDataSource();
    await expect(api.getStores()).rejects.toBeInstanceOf(DataSourceError);
  });

  it("parses valid API list responses and maps 404 evidence to null", async () => {
    const sample = SnapshotSchema.parse(loadSampleFixture());
    const sid = sample.stores[0]!.store_id;
    const day = sample.dates_by_store[sid]![0]!;
    const daily = sample.lists[sid]![day]!;
    expect(DailyListResponseSchema.safeParse(daily).success).toBe(true);

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => daily,
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ detail: "missing" }),
      });
    vi.stubGlobal("fetch", mockFetch);

    const api = new ApiDataSource();
    const resList = await api.getList(sid, day);
    expect(resList.items.length).toBe(daily.items.length);
    expect(await api.getEvidence()).toBeNull();
  });
});
