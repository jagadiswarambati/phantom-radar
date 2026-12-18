import { gotoAwake } from "./helpers";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SAMPLE_FIXTURE_PATH = path.resolve(
  __dirname,
  "../fixtures/snapshot.sample.json",
);
const SCREENS_DIR = path.resolve(__dirname, "../../../reports/screens");

const VIEWPORTS: ReadonlyArray<{
  name: string;
  width: number;
  height: number;
}> = [
  { name: "320x640", width: 320, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "2560x1440", width: 2560, height: 1440 },
];

interface SampleInfo {
  raw: string;
  storeId: string;
  skuId: string;
  date: string;
}

function loadSampleInfo(): SampleInfo {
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

async function interceptSnapshot(page: Page, sampleRaw: string) {
  await page.route("**/demo/snapshot.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: sampleRaw,
    });
  });
}

test("analytics flow and cookie theme persistence in snapshot mode", async ({
  page,
}) => {
  const sample = loadSampleInfo();
  await interceptSnapshot(page, sample.raw);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  await gotoAwake(page, "/");
  await expect(
    page.getByRole("heading", {
      name: /Find the shelves your system thinks are full/i,
    }),
  ).toBeVisible();

  // Toggle dark theme and confirm cookie + reload persistence
  const toggle = page.getByTestId("theme-toggle");
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // Toggle back to light then continue into /app -> /app/analytics
  await page.getByTestId("theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await page.getByRole("link", { name: "Open the demo" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(
    page.getByRole("heading", { name: /Today's 20 Shelf Checks/i }),
  ).toBeVisible();

  // Keyboard navigation sanity check
  await page.keyboard.press("Tab");
  await page.getByRole("link", { name: "Analytics" }).first().click();
  await expect(page).toHaveURL(/\/app\/analytics$/);

  await expect(
    page.getByRole("heading", { name: /Store-by-Store Analytics/i }),
  ).toBeVisible();
  const storeChartGate = page.locator("[data-chart-armed]").first();
  if (await storeChartGate.count()) {
    await storeChartGate.scrollIntoViewIfNeeded();
  }
  await expect(page.getByTestId("analytics-store-chart")).toBeVisible({
    timeout: 12000,
  });
  // Scroll drill-down section into view so intent-gated ECharts mounts cleanly.
  await page
    .getByRole("heading", { name: /Store drill-down:/i })
    .scrollIntoViewIfNeeded();
  await expect(page.getByTestId("analytics-drilldown-chart")).toBeVisible();

  const storeChartBox = await page
    .getByTestId("analytics-store-chart")
    .boundingBox();
  expect(storeChartBox).not.toBeNull();
  expect(storeChartBox!.width).toBeGreaterThan(100);
  expect(storeChartBox!.height).toBeGreaterThan(100);

  // Switch store via clickable table row and confirm drill-down updates
  const rows = page.getByTestId("analytics-stores-table").locator("tbody tr");
  const secondStoreId = await rows.nth(1).locator("td").first().innerText();
  const cleanSecondId = secondStoreId.split("\n")[0]!.trim();
  await rows.nth(1).click();
  await expect(
    page.getByRole("heading", {
      name: new RegExp(`Store drill-down: ${cleanSecondId}`),
    }),
  ).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`responsive & ${theme}-theme screenshot sweep across all 7 viewports`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(120000);
    mkdirSync(SCREENS_DIR, { recursive: true });

    const sample = loadSampleInfo();
    await interceptSnapshot(page, sample.raw);

    await page.context().addCookies([
      {
        name: "theme",
        value: theme,
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);

    const routes = [
      { key: "landing", url: "/" },
      { key: "app", url: "/app" },
      { key: "analytics", url: "/app/analytics" },
      {
        key: "sku",
        url: `/app/sku?store=${encodeURIComponent(sample.storeId)}&sku=${encodeURIComponent(sample.skuId)}&date=${encodeURIComponent(sample.date)}`,
      },
    ];

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("favicon")) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of routes) {
        await gotoAwake(page, route.url, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(350);

        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Horizontal overflow on ${route.url} at ${vp.name} (${theme})`,
        ).toBeLessThanOrEqual(overflow.clientWidth);

        if (route.key === "analytics") {
          await page
            .locator("[data-chart-armed]")
            .first()
            .scrollIntoViewIfNeeded();
          const chartBox = await page
            .getByTestId("analytics-store-chart")
            .boundingBox();
          expect(chartBox).not.toBeNull();
          expect(chartBox!.width).toBeGreaterThan(100);
          expect(chartBox!.height).toBeGreaterThan(100);
        }
        if (route.key === "sku") {
          await page
            .locator("[data-chart-armed]")
            .first()
            .scrollIntoViewIfNeeded();
          const skuBox = await page.getByTestId("sku-chart").boundingBox();
          expect(skuBox).not.toBeNull();
          expect(skuBox!.width).toBeGreaterThan(100);
          expect(skuBox!.height).toBeGreaterThan(100);
        }

        if (vp.name === "320x640" || vp.name === "1440x900") {
          await page.screenshot({
            path: path.join(
              SCREENS_DIR,
              `${route.key}__${vp.name}__${theme}.png`,
            ),
            fullPage: false,
          });
        }
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });
}
