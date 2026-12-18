import { expect, test } from "@playwright/test";
import { NAV_ITEMS } from "../../lib/nav";
import { interceptSnapshotFixture, wakeUi } from "./helpers";

test("first paint is asleep with opacity 0 on /, /login, /app, and every NAV_ITEMS route", async ({
  page,
}) => {
  test.setTimeout(90000);
  await interceptSnapshotFixture(page);
  const routes = Array.from(
    new Set(["/", "/login", "/app", ...NAV_ITEMS.map((i) => i.href)]),
  );

  for (const route of routes) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-wake", "asleep");
    const opacities = await page.evaluate(() => {
      const children = Array.from(document.body.children).filter((el) => {
        const tag = el.tagName.toLowerCase();
        return (
          tag !== "script" &&
          tag !== "style" &&
          tag !== "next-route-announcer" &&
          tag !== "nextjs-portal" &&
          !el.hasAttribute("data-wake-exempt")
        );
      });
      return children.map((el) => Number(getComputedStyle(el).opacity));
    });
    expect(
      opacities.length,
      `Expected body content on ${route}`,
    ).toBeGreaterThan(0);
    for (const op of opacities) {
      expect(op, `Expected opacity 0 while asleep on ${route}`).toBe(0);
    }
  }
});

test("wake triggers: real mouse, wheel, Tab, and touch tap all wake", async ({
  browser,
}) => {
  // Real mouse move
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await interceptSnapshotFixture(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await wakeUi(page);
    await ctx.close();
  }
  // Wheel
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await interceptSnapshotFixture(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await page.mouse.wheel(0, 120);
    await expect(page.locator("html")).toHaveAttribute("data-wake", "awake");
    await ctx.close();
  }
  // Keyboard Tab
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await interceptSnapshotFixture(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    await expect(page.locator("html")).toHaveAttribute("data-wake", "awake");
    await ctx.close();
  }
  // Touch tap
  {
    const ctx = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await ctx.newPage();
    await interceptSnapshotFixture(page);
    await page.goto("/", { waitUntil: "networkidle" });
    await page.touchscreen.tap(180, 300);
    await expect(page.locator("html")).toHaveAttribute("data-wake", "awake");
    await ctx.close();
  }
});

test("synthetic pointermove and sub-6px jitter do NOT wake", async ({
  page,
}) => {
  await interceptSnapshotFixture(page);
  await page.goto("/", { waitUntil: "networkidle" });

  // Synthetic untrusted PointerEvent must NOT wake
  await page.evaluate(() => {
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 20, clientY: 20 }),
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 160, clientY: 160 }),
    );
  });
  await expect(page.locator("html")).toHaveAttribute("data-wake", "asleep");

  // Sub-6px real jitter must NOT wake
  await page.mouse.move(50, 50);
  await page.mouse.move(52, 52);
  await expect(page.locator("html")).toHaveAttribute("data-wake", "asleep");
});

test("below-the-fold section stays data-revealed=false until scrolled", async ({
  page,
}) => {
  await interceptSnapshotFixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  await wakeUi(page);

  const act8Section = page.locator("section", {
    has: page.getByTestId("landing-act-8"),
  });
  await expect(act8Section).toHaveAttribute("data-revealed", "false");

  await act8Section.scrollIntoViewIfNeeded();
  await expect(act8Section).toHaveAttribute("data-revealed", "true");
});

test("reducedMotion keeps gate without transform", async ({ browser }) => {
  const ctx = await browser.newContext({
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
  });
  const page = await ctx.newPage();
  await interceptSnapshotFixture(page);
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("html")).toHaveAttribute("data-wake", "asleep");

  const transformWhileAsleep = await page
    .locator('[data-reveal="rise"]')
    .first()
    .evaluate((el) => getComputedStyle(el).transform);
  expect(transformWhileAsleep).toBe("none");

  await wakeUi(page);
  await ctx.close();
});

test("no-JS and print emulation show content", async ({ browser }) => {
  // No-JS
  const noJsCtx = await browser.newContext({ javaScriptEnabled: false });
  const noJsPage = await noJsCtx.newPage();
  await interceptSnapshotFixture(noJsPage);
  await noJsPage.goto("/", { waitUntil: "domcontentloaded" });
  const noJsOpacity = await noJsPage
    .locator("body > div")
    .first()
    .evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(noJsOpacity).toBe(1);
  await noJsCtx.close();

  // Print emulation
  const printCtx = await browser.newContext();
  const printPage = await printCtx.newPage();
  await interceptSnapshotFixture(printPage);
  await printPage.goto("/", { waitUntil: "domcontentloaded" });
  await printPage.emulateMedia({ media: "print" });
  const printOpacity = await printPage
    .locator("body > div")
    .first()
    .evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(printOpacity).toBe(1);
  await printCtx.close();
});

test("jump links (#how-it-works, #manager-preview, #evidence) wake, mount, and have unique ids", async ({
  page,
}) => {
  await interceptSnapshotFixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });

  // Verify zero duplicate IDs in landing page DOM
  const dupIds = await page.evaluate(() => {
    const counts = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) {
      const id = el.id;
      if (id) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([id, count]) => `${id} (${count})`);
  });
  expect(dupIds).toEqual([]);

  for (const anchor of ["how-it-works", "manager-preview", "evidence"]) {
    await page.goto(`/#${anchor}`, { waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-wake", "awake");
    await expect(page.locator(`#${anchor}`)).toHaveAttribute(
      "data-lazy-mounted",
      "true",
    );
  }
});
