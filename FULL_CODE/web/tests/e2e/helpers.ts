import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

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

/** Perform real pointer moves (>= 40 px) once hydrated and assert `<html data-wake="awake">`. */
export async function wakeUi(page: Page): Promise<void> {
  let step = 0;
  await expect(async () => {
    const x1 = 40 + (step % 3) * 12;
    const x2 = 100 + (step % 3) * 12;
    step += 1;
    await page.mouse.move(x1, 40);
    await page.mouse.move(x2, 100);
    await expect(page.locator("html")).toHaveAttribute("data-wake", "awake", {
      timeout: 600,
    });
  }).toPass({ timeout: 8000 });
}

/** Navigate to `url` and wake the UI immediately so interactions work. */
export async function gotoAwake(
  page: Page,
  url: string,
  options?: Parameters<Page["goto"]>[1],
): Promise<void> {
  await page.goto(url, options);
  await wakeUi(page);
}

/** Step-scroll down the page so all `[data-reveal]` and `[data-lazy-mounted]` units reveal. */
export async function revealAll(page: Page): Promise<void> {
  await wakeUi(page);
  await page.evaluate(async () => {
    const step = Math.max(300, Math.floor(window.innerHeight * 0.7));
    for (let pass = 0; pass < 4; pass++) {
      let y = 0;
      while (y < document.documentElement.scrollHeight) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 80));
        y += step;
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((r) => setTimeout(r, 120));
      if (document.querySelectorAll('[data-revealed="false"]').length === 0) {
        break;
      }
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 80));
  });
}
