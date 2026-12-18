import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";

export const SAMPLE_FIXTURE_PATH = path.resolve(
  __dirname,
  "../fixtures/snapshot.sample.json",
);

export interface SampleFixtureMeta {
  raw: string;
  storeId: string;
  skuId: string;
  date: string;
}

export function loadSampleFixture(): SampleFixtureMeta {
  const raw = readFileSync(SAMPLE_FIXTURE_PATH, "utf-8");
  const parsed = JSON.parse(raw) as {
    stores: Array<{ store_id: string }>;
    dates_by_store: Record<string, string[]>;
    lists: Record<string, Record<string, { items: Array<{ sku_id: string }> }>>;
  };
  const storeId = parsed.stores[0]!.store_id;
  const date = parsed.dates_by_store[storeId]![0]!;
  const skuId = parsed.lists[storeId]![date]!.items[0]!.sku_id;
  return { raw, storeId, skuId, date };
}

export async function interceptSnapshotFixture(
  page: Page,
  rawJson?: string,
): Promise<SampleFixtureMeta> {
  const meta = loadSampleFixture();
  const body = rawJson ?? meta.raw;
  await page.route("**/demo/snapshot.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body,
    });
  });
  return meta;
}
