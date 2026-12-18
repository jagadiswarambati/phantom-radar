import { gotoAwake } from "./helpers";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SAMPLE_FIXTURE_PATH = path.resolve(
  __dirname,
  "../fixtures/snapshot.sample.json",
);

test("snapshot smoke flow: landing -> demo list -> SKU chart & reason", async ({
  page,
}) => {
  const sampleJson = readFileSync(SAMPLE_FIXTURE_PATH, "utf-8");

  await page.route("**/demo/snapshot.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: sampleJson,
    });
  });

  await gotoAwake(page, "/");
  await expect(
    page.getByRole("heading", {
      name: /Find the shelves your system thinks are full/i,
    }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Open the demo" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByText(/Demo data:/i)).toBeVisible();

  const firstRowLink = page.locator("tbody tr a").first();
  await expect(firstRowLink).toBeVisible();
  await firstRowLink.click();

  await expect(page).toHaveURL(/\/app\/sku\?/);
  const gate = page.locator("[data-chart-armed]").first();
  await gate.waitFor({ state: "attached", timeout: 10000 });
  await gate.scrollIntoViewIfNeeded();
  await expect(page.getByTestId("sku-chart")).toBeVisible({ timeout: 12000 });
  await expect(page.getByTestId("sku-reason")).not.toBeEmpty();
});
