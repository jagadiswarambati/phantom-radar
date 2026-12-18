import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SSR_POLICY,
  computeInteractionPolicy,
  isSlowEffectiveType,
  loadOnIntent,
  pointToRectDistance,
  shouldFireIntent,
  shouldIdlePreload,
} from "../../lib/interact";
import {
  ALL_NAV_ROLES,
  NAV_ITEMS,
  filterNavForRole,
  fuzzyMatchScore,
  matchNavShortcut,
  parseSidebarCollapsedCookie,
  resolveActiveNavItem,
} from "../../lib/nav";

function collectWebSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (
      entry === "node_modules" ||
      entry === ".next" ||
      entry === ".next-api" ||
      entry === "dist" ||
      entry === "coverage" ||
      entry === "tests"
    ) {
      continue;
    }
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectWebSourceFiles(full, out);
    } else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("interaction policy (node env)", () => {
  it("computes liteMode, slowConnection, and idle preload policy correctly", () => {
    expect(DEFAULT_SSR_POLICY.canHover).toBe(false);
    expect(DEFAULT_SSR_POLICY.liteMode).toBe(false);

    expect(isSlowEffectiveType("2g")).toBe(true);
    expect(isSlowEffectiveType("slow-2g")).toBe(true);
    expect(isSlowEffectiveType("3g")).toBe(true);
    expect(isSlowEffectiveType("4g")).toBe(false);
    expect(isSlowEffectiveType(undefined)).toBe(false);

    const fastDesktop = computeInteractionPolicy({
      canHover: true,
      prefersReducedMotion: false,
      saveData: false,
      effectiveType: "4g",
    });
    expect(fastDesktop.liteMode).toBe(false);
    expect(shouldIdlePreload(fastDesktop)).toBe(true);

    const saveDataUser = computeInteractionPolicy({
      canHover: true,
      prefersReducedMotion: false,
      saveData: true,
      effectiveType: "4g",
    });
    expect(saveDataUser.liteMode).toBe(true);
    expect(shouldIdlePreload(saveDataUser)).toBe(false);

    const slowUser = computeInteractionPolicy({
      canHover: false,
      prefersReducedMotion: false,
      saveData: false,
      effectiveType: "3g",
    });
    expect(slowUser.slowConnection).toBe(true);
    expect(shouldIdlePreload(slowUser)).toBe(false);

    const reducedUser = computeInteractionPolicy({
      canHover: true,
      prefersReducedMotion: true,
      saveData: false,
      effectiveType: "4g",
    });
    expect(reducedUser.liteMode).toBe(true);
    expect(shouldIdlePreload(reducedUser)).toBe(true);
  });
});

describe("intent geometry & cached loader", () => {
  it("computes exact Euclidean point-to-rect distance", () => {
    const rect = { left: 100, top: 100, right: 200, bottom: 200 };
    expect(pointToRectDistance(150, 150, rect)).toBe(0);
    expect(pointToRectDistance(100, 150, rect)).toBe(0);
    expect(pointToRectDistance(50, 150, rect)).toBe(50);
    expect(pointToRectDistance(200, 230, rect)).toBe(30);
    expect(pointToRectDistance(70, 60, rect)).toBe(50);
  });

  it("gates firing by threshold and once flag", () => {
    expect(
      shouldFireIntent({
        distancePx: 120,
        thresholdPx: 160,
        alreadyFired: false,
        once: true,
      }),
    ).toBe(true);
    expect(
      shouldFireIntent({
        distancePx: 161,
        thresholdPx: 160,
        alreadyFired: false,
        once: true,
      }),
    ).toBe(false);
    expect(
      shouldFireIntent({
        distancePx: 0,
        thresholdPx: 160,
        alreadyFired: true,
        once: true,
      }),
    ).toBe(false);
    expect(
      shouldFireIntent({
        distancePx: 0,
        thresholdPx: 160,
        alreadyFired: true,
        once: false,
      }),
    ).toBe(true);
  });

  it("caches dynamic import promise and allows retry after rejection", async () => {
    const okFn = vi.fn(async () => ({ value: 42 }));
    const cached = loadOnIntent(okFn);
    const [a, b] = await Promise.all([cached(), cached()]);
    expect(a).toEqual({ value: 42 });
    expect(b).toEqual({ value: 42 });
    expect(okFn).toHaveBeenCalledTimes(1);

    let attempt = 0;
    const flaky = loadOnIntent(async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error("network flake");
      }
      return "recovered";
    });
    await expect(flaky()).rejects.toThrow("network flake");
    expect(await flaky()).toBe("recovered");
    expect(attempt).toBe(2);
  });
});

describe("navigation registry integrity", () => {
  it("has unique ids, unique shortcuts, valid roles, and existing app routes", () => {
    const webRoot = path.resolve(__dirname, "../..");
    const ids = new Set<string>();
    const shortcuts = new Set<string>();

    for (const item of NAV_ITEMS) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);

      if (item.shortcut) {
        expect(shortcuts.has(item.shortcut)).toBe(false);
        shortcuts.add(item.shortcut);
      }

      for (const role of item.roles) {
        expect(ALL_NAV_ROLES).toContain(role);
      }

      const routePage = path.join(
        webRoot,
        "app",
        ...item.href.split("/").filter(Boolean),
        "page.tsx",
      );
      expect(
        existsSync(routePage),
        `Missing route file for ${item.href}: ${routePage}`,
      ).toBe(true);
    }

    expect(parseSidebarCollapsedCookie("1")).toBe(true);
    expect(parseSidebarCollapsedCookie("0")).toBe(false);
    expect(resolveActiveNavItem("/app/analytics/S001").id).toBe("analytics");
    expect(resolveActiveNavItem("/app").id).toBe("today");
    expect(matchNavShortcut("a")?.href).toBe("/app/analytics");
    expect(filterNavForRole("admin").length).toBe(NAV_ITEMS.length);
    expect(fuzzyMatchScore("imp", "Impact (₹)")).toBeGreaterThan(0);
    expect(fuzzyMatchScore("zzz", "Impact (₹)")).toBe(0);
  });
});

describe("no 3D or forbidden animation libraries in web/", () => {
  it("bans three, @react-three, webgl contexts, gsap, and lenis", () => {
    const webRoot = path.resolve(__dirname, "../..");
    const pkgJson = JSON.parse(
      readFileSync(path.join(webRoot, "package.json"), "utf-8"),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };

    const bannedPrefixes = ["three", "@react-three", "gsap", "lenis"];
    for (const section of [
      pkgJson.dependencies,
      pkgJson.devDependencies,
      pkgJson.optionalDependencies,
    ]) {
      for (const name of Object.keys(section ?? {})) {
        for (const banned of bannedPrefixes) {
          expect(
            name === banned || name.startsWith(`${banned}/`),
            `Forbidden package ${name} in web/package.json`,
          ).toBe(false);
        }
      }
    }

    const importPattern = new RegExp(
      `(?:from\\s+|import\\s*\\(\\s*|require\\s*\\(\\s*)['"](?:${bannedPrefixes.join("|")})(?:/[^'"]*)?['"]`,
    );
    const webglPattern = /getContext\s*\(\s*['"](?:experimental-)?webgl2?['"]/;

    const files = collectWebSourceFiles(webRoot);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      expect(
        importPattern.test(content),
        `Forbidden 3D/animation import found in ${file}`,
      ).toBe(false);
      expect(
        webglPattern.test(content),
        `Forbidden WebGL context usage found in ${file}`,
      ).toBe(false);
    }
  });
});
