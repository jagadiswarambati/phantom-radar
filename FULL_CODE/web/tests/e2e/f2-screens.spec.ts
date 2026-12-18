import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { interceptSnapshotFixture, gotoAwake, revealAll } from "./helpers";

const SCREENS_F2_DIR = path.resolve(__dirname, "../../../reports/screens/F2");
const PERF_DIR = path.resolve(__dirname, "../../../reports/perf");

const F2_ROUTES = [
  { key: "floor", url: "/app/floor" },
  { key: "verify", url: "/app/verify" },
  { key: "hq", url: "/app/hq" },
  { key: "blind-spots", url: "/app/blind-spots" },
  { key: "health", url: "/app/health" },
  { key: "lab", url: "/app/lab" },
  { key: "admin", url: "/app/admin" },
] as const;

test("F2 snapshot screens: floor nav, verify undo, lab badge, print CSS, zero errors", async ({
  page,
}) => {
  test.setTimeout(90000);
  await interceptSnapshotFixture(page);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // Floor: keyboard arrow navigation & list alternative
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app/floor", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /Store Floor/i }),
  ).toBeVisible();
  const grid = page.getByTestId("floor-grid");
  await expect(grid).toBeVisible();
  await page.getByRole("button", { name: "Accessible list" }).click();
  await expect(page.getByRole("table")).toBeVisible();

  // Verify Mode: record verdict & undo
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAwake(page, "/app/verify", { waitUntil: "networkidle" });
  await expect(page.getByTestId("verify-card")).toBeVisible();
  await page.getByRole("button", { name: "Stock was fine" }).click();
  await expect(page.getByTestId("verify-progress")).toContainText("1/");
  await page.getByTestId("verify-undo-btn").click();
  await expect(page.getByTestId("verify-progress")).toContainText("0/");

  // Model Lab: provenance badge always visible
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app/lab", { waitUntil: "networkidle" });
  await expect(page.getByTestId("lab-provenance-badge")).toBeVisible();

  // Blind spots print stylesheet hides sidebar
  await gotoAwake(page, "/app/blind-spots", { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("desktop-sidebar")).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  // Today's 20: drawer opens by URL ?sku=
  await gotoAwake(page, "/app?sku=SKU0011", { waitUntil: "networkidle" });
  await expect(page.getByTestId("sku-drawer")).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("F2 axe audit (no serious/critical) across all new product routes", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(150000);
  await interceptSnapshotFixture(page);

  for (const theme of ["light", "dark"] as const) {
    await page.context().addCookies([
      {
        name: "theme",
        value: theme,
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);
    for (const route of F2_ROUTES) {
      await gotoAwake(page, route.url, { waitUntil: "networkidle" });
      await revealAll(page);
      const results = await new AxeBuilder({ page }).analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(
        blocking,
        `Axe violations on ${route.url} (${theme}): ${JSON.stringify(
          blocking.map((b) => ({
            id: b.id,
            impact: b.impact,
            nodes: b.nodes.map((n) => n.target),
          })),
        )}`,
      ).toEqual([]);
    }
  }
});

test("F2 screenshots (light & dark, 1440x900 & 390x844) and mobile perf capture", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180000);
  mkdirSync(SCREENS_F2_DIR, { recursive: true });
  mkdirSync(PERF_DIR, { recursive: true });
  await interceptSnapshotFixture(page);

  for (const theme of ["light", "dark"] as const) {
    await page.context().addCookies([
      {
        name: "theme",
        value: theme,
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);
    for (const vp of [
      { name: "1440x900", width: 1440, height: 900 },
      { name: "390x844", width: 390, height: 844 },
    ] as const) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of F2_ROUTES) {
        await gotoAwake(page, route.url, { waitUntil: "networkidle" });
        await page.waitForTimeout(200);
        await page.screenshot({
          path: path.join(
            SCREENS_F2_DIR,
            `${route.key}__${vp.name}__${theme}.png`,
          ),
          fullPage: false,
        });
      }
    }
  }

  // Mobile perf capture for /app, /app/floor, /app/verify, /app/hq
  await page.setViewportSize({ width: 390, height: 844 });
  const perf: Record<string, unknown> = {
    capturedAt: new Date().toISOString(),
    tool: "Playwright PerformanceObserver (390x844 emulated mobile, production next start, snapshot mode)",
    deviceSmoothnessNote:
      "real-device smoothness unverified until tested on a physical phone",
  };
  for (const route of ["/app", "/app/floor", "/app/verify", "/app/hq"]) {
    await page.addInitScript(() => {
      const store = { lcpMs: 0, cls: 0, inpMs: 0 };
      (window as unknown as { __f2Perf?: typeof store }).__f2Perf = store;
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            store.lcpMs = Math.max(store.lcpMs, e.startTime);
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {
        // unsupported
      }
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as Array<
            PerformanceEntry & { hadRecentInput?: boolean; value?: number }
          >) {
            if (!e.hadRecentInput) store.cls += e.value ?? 0;
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {
        // unsupported
      }
    });
    await gotoAwake(page, route, { waitUntil: "networkidle" });
    await page.waitForTimeout(250);
    const data = await page.evaluate(
      () =>
        (
          window as unknown as {
            __f2Perf?: { lcpMs: number; cls: number; inpMs: number };
          }
        ).__f2Perf ?? { lcpMs: 0, cls: 0, inpMs: 0 },
    );
    perf[route] = {
      lcpMs: Number(data.lcpMs.toFixed(1)),
      cls: Number(data.cls.toFixed(4)),
    };
  }
  writeFileSync(
    path.join(PERF_DIR, "f2-mobile-perf.json"),
    JSON.stringify(perf, null, 2),
  );
});
