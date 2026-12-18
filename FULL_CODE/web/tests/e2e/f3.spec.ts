import { gotoAwake } from "./helpers";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SAMPLE_FIXTURE_PATH = path.resolve(
  __dirname,
  "../fixtures/snapshot.sample.json",
);
const SCREENS_DIR = path.resolve(__dirname, "../../../reports/screens");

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

test("/app/impact sliders, scope toggle, sidebar link, dock bounds & Light/Dark screenshots", async ({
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

  await page.setViewportSize({ width: 1536, height: 864 });
  await gotoAwake(page, "/app/impact", { waitUntil: "load" });
  await expect(
    page.getByRole("heading", { name: /Annual Rupee Impact & Arithmetic/i }),
  ).toBeVisible();

  const sidebar = page.locator('[data-testid="desktop-sidebar"]:visible');
  const impactLink = sidebar.getByRole("link", { name: "Impact (₹)" });
  const todayLink = sidebar.getByRole("link", { name: "Today's 20" });
  await expect(impactLink).toHaveAttribute("aria-current", "page");
  await expect(todayLink).not.toHaveAttribute("aria-current", "page");

  const initialNetText = await page
    .getByTestId("impact-headline-net")
    .innerText();
  expect(initialNetText).toContain("8,96,268");

  // Switch scope to 13 dev stores
  await page.getByTestId("impact-scope-dev").click();
  await expect(page.getByTestId("impact-headline-net")).toContainText(
    "4,66,059",
  );
  await page.getByTestId("impact-scope-chain").click();

  // Move slider & assert live recomputation + reset
  await page.getByTestId("slider-recovery").fill("0.9");
  await expect(page.getByTestId("impact-headline-net")).toContainText(
    "13,86,987",
  );
  await page.getByTestId("impact-reset-btn").click();
  await expect(page.getByTestId("impact-headline-net")).toContainText(
    "8,96,268",
  );

  // Check sidebar bottom dock bounds on 1280x720 & 1366x768 + 1440x900 Light/Dark screenshots
  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(200);
    const toggleBox = await sidebar.getByTestId("theme-toggle").boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.y + toggleBox!.height).toBeLessThanOrEqual(vp.height);
    const overflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.cw);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({
    path: path.join(SCREENS_DIR, "impact_desktop_1440x900.png"),
  });

  await page.context().addCookies([
    {
      name: "theme",
      value: "dark",
      url: baseURL ?? "http://127.0.0.1:3000",
    },
  ]);
  await page.reload({ waitUntil: "load" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: path.join(SCREENS_DIR, "impact_dark_1440x900.png"),
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  const mobOverflow = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(mobOverflow.sw).toBeLessThanOrEqual(mobOverflow.cw);
  await page.screenshot({
    path: path.join(SCREENS_DIR, "impact_mobile_390x844.png"),
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
