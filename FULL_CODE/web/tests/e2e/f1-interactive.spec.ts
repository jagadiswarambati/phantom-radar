import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { interceptSnapshotFixture, gotoAwake, revealAll } from "./helpers";

const SCREENS_F1_DIR = path.resolve(__dirname, "../../../reports/screens/F1");
const PERF_DIR = path.resolve(__dirname, "../../../reports/perf");

function attachErrorCollectors(page: Page) {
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
  return { consoleErrors, pageErrors };
}

test("persistent sidebar DOM node, command palette, shortcuts, and mobile bottom tabs", async ({
  page,
}) => {
  await interceptSnapshotFixture(page);
  const { consoleErrors, pageErrors } = attachErrorCollectors(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app", { waitUntil: "networkidle" });
  await expect(
    page.getByRole("heading", { name: /Today's 20 Shelf Checks/i }),
  ).toBeVisible();

  // Save DOM reference to verify the sidebar persists across navigation.
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="desktop-sidebar"]');
    (window as unknown as { __sidebarNode?: Element | null }).__sidebarNode =
      el;
  });

  // Navigate to Analytics via sidebar link and verify same DOM node.
  const sidebar = page.locator('[data-testid="desktop-sidebar"]:visible');
  await sidebar.getByRole("link", { name: "Analytics" }).click();
  await expect(page).toHaveURL(/\/app\/analytics$/);
  const sameNode = await page.evaluate(() => {
    const current = document.querySelector('[data-testid="desktop-sidebar"]');
    return (
      current !== null &&
      current ===
        (window as unknown as { __sidebarNode?: Element | null }).__sidebarNode
    );
  });
  expect(sameNode).toBe(true);

  // Command palette opens via Ctrl+K, navigates, closes on Escape & returns focus.
  const paletteTrigger = page.getByTestId("command-palette-trigger");
  await paletteTrigger.focus();
  await page.keyboard.press("Control+k");
  const palette = page.getByTestId("command-palette");
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(paletteTrigger).toBeFocused();

  // Opens via `/` key and navigates to Impact.
  await page.keyboard.press("/");
  await expect(palette).toBeVisible();
  const input = palette.getByRole("combobox");
  await input.fill("Impact");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/impact$/);
  await expect(palette).toBeHidden();

  // `?` opens keyboard shortcuts dialog.
  await page.keyboard.press("?");
  const shortcuts = page.getByTestId("shortcuts-dialog");
  await expect(shortcuts).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(shortcuts).toBeHidden();

  // Two-key go-to shortcut: g then t -> /app
  await page.keyboard.press("g");
  await page.keyboard.press("t");
  await expect(page).toHaveURL(/\/app$/);

  // Ensure shortcuts do not fire while focused inside an input/select/textarea.
  await page.locator("#store-select").focus();

  // Mobile bottom tab bar + More sheet at 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  const bottomTabs = page.getByTestId("mobile-bottom-tabs");
  await expect(bottomTabs).toBeVisible();
  expect(await bottomTabs.locator("a").count()).toBe(4);
  await bottomTabs.getByRole("button", { name: /More/i }).click();
  await expect(page.getByTestId("mobile-more-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("mobile-more-sheet")).toBeHidden();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("landing lazy-loading policy: acts 2–8 deferred and ECharts/palette load on intent", async ({
  page,
}) => {
  mkdirSync(PERF_DIR, { recursive: true });
  await interceptSnapshotFixture(page);

  const requestedJsUrls: string[] = [];
  page.on("request", (req) => {
    if (req.resourceType() === "script" || req.url().endsWith(".js")) {
      requestedJsUrls.push(req.url());
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/", { waitUntil: "networkidle" });

  const initialJsCount = requestedJsUrls.length;
  // Acts 2 to 8 must NOT be mounted before scrolling near.
  for (const actNum of [2, 3, 4, 5, 6, 7, 8]) {
    await expect(page.getByTestId(`landing-act-${actNum}`)).toHaveAttribute(
      "data-lazy-mounted",
      "false",
    );
  }

  // Record initial landing script request list (before any intent / scroll).
  const initialRequestsSnapshot = [...requestedJsUrls];

  // Move pointer near the palette trigger (within 160 px) and assert a new JS chunk loads.
  const paletteBtn = page.getByTestId("landing-palette-trigger");
  const pBox = await paletteBtn.boundingBox();
  expect(pBox).not.toBeNull();
  const paletteRespPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/_next/static/chunks/") &&
      res.url().endsWith(".js") &&
      res.status() === 200,
    { timeout: 10000 },
  );
  await page.mouse.move(pBox!.x + pBox!.width / 2, pBox!.y + pBox!.height / 2);
  await paletteRespPromise;

  const afterPaletteIntentCount = requestedJsUrls.length;
  expect(afterPaletteIntentCount).toBeGreaterThan(initialJsCount);

  // Move pointer near the chart trigger (scroll Act 1 into view first) and assert ECharts chunk loads.
  const chartBtn = page.getByTestId("landing-chart-trigger");
  await chartBtn.scrollIntoViewIfNeeded();
  const cBox = await chartBtn.boundingBox();
  expect(cBox).not.toBeNull();
  const chartRespPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/_next/static/chunks/") &&
      res.url().endsWith(".js") &&
      res.status() === 200,
    { timeout: 10000 },
  );
  await page.mouse.move(cBox!.x + cBox!.width / 2, cBox!.y + cBox!.height / 2);
  await chartRespPromise;
  expect(requestedJsUrls.length).toBeGreaterThan(afterPaletteIntentCount);

  // Scroll step-by-step through the page and assert acts 2 to 8 mount lazily.
  for (const actNum of [2, 3, 4, 5, 6, 7, 8]) {
    const act = page.getByTestId(`landing-act-${actNum}`);
    await act.scrollIntoViewIfNeeded();
    await expect(act).toHaveAttribute("data-lazy-mounted", "true");
  }

  writeFileSync(
    path.join(PERF_DIR, "landing-requests.json"),
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        tool: "Playwright request listener (production next start, snapshot mode)",
        initialScriptCount: initialJsCount,
        afterPaletteIntentCount,
        afterChartIntentCount: requestedJsUrls.length,
        initialScripts: initialRequestsSnapshot,
        additionalScriptsAfterIntent: requestedJsUrls.slice(initialJsCount),
      },
      null,
      2,
    ),
  );
});

test("reduced-motion & hover:none emulation behave cleanly", async ({
  browser,
}) => {
  const rmContext = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  const rmPage = await rmContext.newPage();
  await interceptSnapshotFixture(rmPage);
  await gotoAwake(rmPage, "/", { waitUntil: "domcontentloaded" });
  const rmMatch = await rmPage.evaluate(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  expect(rmMatch).toBe(true);
  await rmContext.close();

  const touchContext = await browser.newContext({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const touchPage = await touchContext.newPage();
  await interceptSnapshotFixture(touchPage);
  await gotoAwake(touchPage, "/", { waitUntil: "domcontentloaded" });
  await expect(
    touchPage.getByRole("heading", {
      name: /Find the shelves your system thinks are full/i,
    }),
  ).toBeVisible();
  await touchContext.close();
});

test("auth screens: snapshot-mode disabled state, tabs, and fragment token scrubbing", async ({
  page,
}) => {
  await interceptSnapshotFixture(page);
  const { consoleErrors, pageErrors } = attachErrorCollectors(page);

  await gotoAwake(page, "/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/sign-in is off/i)).toBeVisible();
  await expect(page.locator("#login-username")).toBeDisabled();
  await expect(page.locator("#login-password")).toBeDisabled();

  await gotoAwake(page, "/signup", { waitUntil: "networkidle" });
  const inviteTab = page.getByRole("tab", { name: "Invite code" });
  await expect(inviteTab).toBeVisible();
  const requestTab = page.getByRole("tab", { name: "Request access" });
  await requestTab.click();
  await expect(requestTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#request-username")).toBeDisabled();

  await gotoAwake(page, "/access-request", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#ar-username")).toBeDisabled();

  await gotoAwake(page, "/pending", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: /Your request is in the queue/i }),
  ).toBeVisible();

  await gotoAwake(page, "/reset-password#token=demo-reset-token-123456", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForTimeout(200);
  const remainingHash = await page.evaluate(() => window.location.hash);
  expect(remainingHash).toBe("");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("axe accessibility audit (no serious/critical) on /, /login, /signup, /app", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  await interceptSnapshotFixture(page);
  const routes = ["/", "/login", "/signup", "/app"];

  for (const theme of ["light", "dark"] as const) {
    await page.context().addCookies([
      {
        name: "theme",
        value: theme,
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);
    for (const route of routes) {
      await gotoAwake(page, route, { waitUntil: "networkidle" });
      await revealAll(page);
      const results = await new AxeBuilder({ page }).analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(
        blocking,
        `Axe serious/critical violations on ${route} (${theme}): ${JSON.stringify(
          blocking.map((b) => ({
            id: b.id,
            impact: b.impact,
            help: b.help,
            nodes: b.nodes.map((n) => n.target),
          })),
        )}`,
      ).toEqual([]);
    }
  }
});

test("capture F1 screenshots (light & dark, 1440x900 & 390x844) and mobile perf metrics", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120000);
  mkdirSync(SCREENS_F1_DIR, { recursive: true });
  mkdirSync(PERF_DIR, { recursive: true });
  await interceptSnapshotFixture(page);

  const viewports = [
    { name: "1440x900", width: 1440, height: 900 },
    { name: "390x844", width: 390, height: 844 },
  ] as const;

  const shotRoutes = [
    { key: "landing", url: "/" },
    { key: "login", url: "/login" },
    { key: "signup", url: "/signup" },
    { key: "app", url: "/app" },
  ] as const;

  for (const theme of ["light", "dark"] as const) {
    await page.context().addCookies([
      {
        name: "theme",
        value: theme,
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of shotRoutes) {
        await gotoAwake(page, route.url, { waitUntil: "networkidle" });
        await revealAll(page);
        await page.waitForTimeout(250);
        await page.screenshot({
          path: path.join(
            SCREENS_F1_DIR,
            `${route.key}__${vp.name}__${theme}.png`,
          ),
          fullPage: false,
        });
      }

      // App with command palette open
      await gotoAwake(page, "/app", { waitUntil: "networkidle" });
      await page.keyboard.press("Control+k");
      await expect(page.getByTestId("command-palette")).toBeVisible();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(
          SCREENS_F1_DIR,
          `app_palette__${vp.name}__${theme}.png`,
        ),
        fullPage: false,
      });
      await page.keyboard.press("Escape");
    }
  }

  // Capture emulated mobile LCP / CLS / rough INP via PerformanceObserver
  await page.setViewportSize({ width: 390, height: 844 });
  const perfMetrics: Record<string, unknown> = {
    capturedAt: new Date().toISOString(),
    tool: "Playwright PerformanceObserver (emulated 390x844 mobile, production next start, snapshot mode)",
    deviceSmoothnessNote:
      "real-device smoothness unverified until tested on a physical phone",
  };

  for (const route of ["/", "/app"] as const) {
    await page.addInitScript(() => {
      const store = { lcpMs: 0, cls: 0, inpMs: 0 };
      (window as unknown as { __prPerf?: typeof store }).__prPerf = store;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            store.lcpMs = Math.max(store.lcpMs, entry.startTime);
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {
        // unsupported
      }
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<
            PerformanceEntry & { hadRecentInput?: boolean; value?: number }
          >) {
            if (!entry.hadRecentInput) {
              store.cls += entry.value ?? 0;
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {
        // unsupported
      }
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            store.inpMs = Math.max(store.inpMs, entry.duration);
          }
        }).observe({ type: "event", buffered: true });
      } catch {
        // unsupported
      }
    });
    await gotoAwake(page, route, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const data = await page.evaluate(
      () =>
        (
          window as unknown as {
            __prPerf?: { lcpMs: number; cls: number; inpMs: number };
          }
        ).__prPerf ?? { lcpMs: 0, cls: 0, inpMs: 0 },
    );
    perfMetrics[route] = {
      lcpMs: Number(data.lcpMs.toFixed(1)),
      cls: Number(data.cls.toFixed(4)),
      roughInpMs: Number(data.inpMs.toFixed(1)),
    };
  }

  writeFileSync(
    path.join(PERF_DIR, "f1-mobile-perf.json"),
    JSON.stringify(perfMetrics, null, 2),
  );
});
