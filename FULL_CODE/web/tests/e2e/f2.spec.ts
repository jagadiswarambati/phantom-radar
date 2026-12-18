import { gotoAwake, wakeUi } from "./helpers";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SAMPLE_FIXTURE_PATH = path.resolve(
  __dirname,
  "../fixtures/snapshot.sample.json",
);
const SCREENS_DIR = path.resolve(__dirname, "../../../reports/screens");

const VIEWPORTS_ALL: ReadonlyArray<{
  name: string;
  width: number;
  height: number;
}> = [
  { name: "320x640", width: 320, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1280x720", width: 1280, height: 720 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1440x900", width: 1440, height: 900 },
  { name: "1536x864", width: 1536, height: 864 },
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "2560x1440", width: 2560, height: 1440 },
];

async function mockSnapshot(page: Page) {
  const raw = readFileSync(SAMPLE_FIXTURE_PATH, "utf-8");
  await page.route("**/demo/snapshot.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: raw,
    });
  });
}

test.use({ deviceScaleFactor: 1 });

test("floating sidebar navigation, collapse widens workspace, and mobile drawer behavior", async ({
  page,
}) => {
  mkdirSync(SCREENS_DIR, { recursive: true });
  await mockSnapshot(page);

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

  // 1) Laptop 1536x864 (100% browser zoom on 1080p @ 125% Windows scaling)
  await page.setViewportSize({ width: 1536, height: 864 });
  await gotoAwake(page, "/app", { waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: /Today's 20 Shelf Checks/i }),
  ).toBeVisible();

  const sidebar = page.locator('[data-testid="desktop-sidebar"]:visible');
  await expect(sidebar).toBeVisible();
  await expect(sidebar).toHaveAttribute("data-collapsed", "false");
  await expect(sidebar.getByRole("link", { name: "Today's 20" })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Analytics" })).toBeVisible();
  await expect(
    sidebar.getByRole("link", { name: "How it works & Evidence" }),
  ).toBeVisible();
  await expect(
    sidebar.getByRole("link", { name: "Architecture" }),
  ).toBeVisible();

  await page.screenshot({
    path: path.join(SCREENS_DIR, "sidebar_today_1536x864.png"),
  });

  // Navigate to Analytics & assert workspace width increases when sidebar collapses
  await sidebar.getByRole("link", { name: "Analytics" }).click();
  await expect(page).toHaveURL(/\/app\/analytics$/);
  await expect(page.getByTestId("analytics-store-chart")).toBeVisible();
  await page.waitForTimeout(300);

  await page.screenshot({
    path: path.join(SCREENS_DIR, "sidebar_analytics_1536x864.png"),
  });

  const mainArea = page.locator('[data-testid="app-main-workspace"]:visible');
  const expandedBox = await mainArea.boundingBox();
  expect(expandedBox).not.toBeNull();

  await sidebar.getByTestId("sidebar-collapse-toggle").click();
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  await page.waitForTimeout(300);

  const collapsedBox = await mainArea.boundingBox();
  expect(collapsedBox).not.toBeNull();
  expect(collapsedBox!.width).toBeGreaterThan(expandedBox!.width + 100);

  // Expand back before testing 1280x720 & 1366x768 dock clipping
  await sidebar.getByTestId("sidebar-collapse-toggle").click();
  await expect(sidebar).toHaveAttribute("data-collapsed", "false");
  await page.waitForTimeout(300);

  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(250);
    const toggleBox = await sidebar.getByTestId("theme-toggle").boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.y).toBeGreaterThanOrEqual(0);
    expect(toggleBox!.y + toggleBox!.height).toBeLessThanOrEqual(vp.height);
    expect(toggleBox!.x).toBeGreaterThanOrEqual(0);

    if (vp.width === 1280) {
      await page.screenshot({
        path: path.join(SCREENS_DIR, "sidebar_analytics_1280x720.png"),
      });
    }
  }

  // Mobile 390x844 drawer test (backdrop + Escape close)
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileMenuBtn = page.locator(
    '[data-testid="mobile-menu-button"]:visible',
  );
  await mobileMenuBtn.click();
  const dialog = page.getByRole("dialog", { name: "Workspace navigation" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await mobileMenuBtn.click();
  await expect(dialog).toBeVisible();
  await page
    .getByTestId("mobile-drawer-backdrop")
    .click({ position: { x: 350, y: 400 } });
  await expect(dialog).toBeHidden();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("/app/architecture interactive controls, Presenter Mode, checklist, repo map, and screenshots", async ({
  page,
  baseURL,
}) => {
  mkdirSync(SCREENS_DIR, { recursive: true });
  await mockSnapshot(page);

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

  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAwake(page, "/app/architecture", { waitUntil: "load" });
  await expect(
    page.getByRole("heading", {
      name: /System Architecture & End-to-End Workflow/i,
    }),
  ).toBeVisible();
  await page.waitForTimeout(200);

  // Stage node click updates detail inspector
  await page.getByTestId("pipeline-node-optimiser-gate").click();
  await expect(page.getByTestId("stage-inspector")).toContainText("0.5872");

  // Causal trace stepper Next & step 4 click
  await page
    .getByTestId("trace-step-panel")
    .getByRole("button", { name: "Next" })
    .click();
  await expect(page.getByTestId("trace-step-panel")).toContainText("Step 02:");
  await page.getByTestId("trace-step-btn-4").click();
  await expect(page.getByTestId("trace-step-panel")).toContainText(
    "Update Two-State HMM Suspicion Filter",
  );

  // Repo map filter
  await page.getByTestId("repo-filter-engine").click();
  await expect(page.getByTestId("repo-map-table")).toContainText(
    "server/engine/optimise.py",
  );
  await expect(page.getByTestId("repo-map-table")).not.toContainText(
    "server/cli/submit.py",
  );
  await page.getByTestId("repo-filter-all").click();

  // Presenter mode & checklist ticks
  await page.getByTestId("presenter-mode-toggle").click();
  await expect(page.getByTestId("presenter-mode-toggle")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const checkboxes = page.locator('#checklist input[type="checkbox"]');
  await checkboxes.nth(0).check();
  await checkboxes.nth(1).check();
  await expect(page.getByTestId("checklist-progress-pill")).toHaveText(
    "2 / 12 covered",
  );

  // Collapse widens workspace on /app/architecture too
  const mainArea = page.locator('[data-testid="app-main-workspace"]:visible');
  const archExp = await mainArea.boundingBox();
  await page.getByTestId("sidebar-collapse-toggle").click();
  await page.waitForTimeout(260);
  const archCol = await mainArea.boundingBox();
  expect(archCol!.width).toBeGreaterThan(archExp!.width + 100);
  await page.getByTestId("sidebar-collapse-toggle").click();
  await page.waitForTimeout(260);

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);

  // Screenshot: light 1440x900
  await page.screenshot({
    path: path.join(SCREENS_DIR, "architecture_desktop_1440x900.png"),
  });

  // Switch to dark cookie for dark 1440x900 screenshot
  await page.context().addCookies([
    {
      name: "theme",
      value: "dark",
      url: baseURL ?? "http://127.0.0.1:3000",
    },
  ]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await wakeUi(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: path.join(SCREENS_DIR, "architecture_dark_1440x900.png"),
  });

  // Switch back to light for collapsed 1280x720 and mobile 390x844
  await page.context().addCookies([
    {
      name: "theme",
      value: "light",
      url: baseURL ?? "http://127.0.0.1:3000",
    },
  ]);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await wakeUi(page);
  await page.getByTestId("sidebar-collapse-toggle").click();
  await page.waitForTimeout(260);
  await page.screenshot({
    path: path.join(SCREENS_DIR, "architecture_collapsed_1280x720.png"),
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(SCREENS_DIR, "architecture_mobile_390x844.png"),
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`10-viewport fit-to-window & zero horizontal overflow sweep (${theme})`, async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(150000);
    await mockSnapshot(page);

    await page.context().addCookies([
      {
        name: "theme",
        value: theme,
        url: baseURL ?? "http://127.0.0.1:3000",
      },
    ]);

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

    for (const vp of VIEWPORTS_ALL) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ["/app", "/app/analytics", "/app/architecture"]) {
        await gotoAwake(page, route, { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(220);

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          overflow.scrollWidth,
          `Overflow on ${route} at ${vp.name} (${theme})`,
        ).toBeLessThanOrEqual(overflow.clientWidth);
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });
}
