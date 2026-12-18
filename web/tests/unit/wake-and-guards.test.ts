import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  attachWakeListeners,
  clampStaggerIndex,
  getWakeState,
  resetWakeForTests,
  shouldRevealNow,
  shouldWakeFromPointer,
  shouldWakeFromScroll,
  subscribeWake,
  wake,
} from "../../lib/interact";
import { DARK_PALETTE, LIGHT_PALETTE } from "../../lib/tokens";

function collectSourceFiles(dir: string, out: string[] = []): string[] {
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
    if (statSync(full).isDirectory()) {
      collectSourceFiles(full, out);
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe("wake.ts pure predicates and singleton store", () => {
  it("evaluates pointer travel and scroll thresholds accurately", () => {
    expect(shouldWakeFromPointer(null, { x: 10, y: 10 }, 6)).toEqual({
      shouldWake: false,
      deltaPx: 0,
    });
    expect(
      shouldWakeFromPointer({ x: 0, y: 0 }, { x: 3, y: 4 }, 6).shouldWake,
    ).toBe(false);
    expect(
      shouldWakeFromPointer({ x: 0, y: 0 }, { x: 6, y: 0 }, 6).shouldWake,
    ).toBe(true);

    // Ignore scroll restoration before 400 ms
    expect(shouldWakeFromScroll(120, 0, 200)).toBe(false);
    // Ignore sub-2px scroll after 400 ms
    expect(shouldWakeFromScroll(1, 0, 600)).toBe(false);
    // Wake on real scroll
    expect(shouldWakeFromScroll(4, 0, 600)).toBe(true);
  });

  it("wakes idempotently and cleans up listeners", () => {
    resetWakeForTests();
    expect(getWakeState()).toBe("asleep");

    const calls = vi.fn();
    const unsub = subscribeWake(calls);
    const fakeTarget = new EventTarget();
    const cleanup = attachWakeListeners(fakeTarget);

    wake();
    wake();
    expect(getWakeState()).toBe("awake");
    expect(calls).toHaveBeenCalledTimes(1);

    cleanup();
    unsub();
    resetWakeForTests();
  });
});

describe("reveal.ts pure helpers", () => {
  it("requires both awake and intersecting, and caps stagger steps", () => {
    expect(shouldRevealNow(false, true)).toBe(false);
    expect(shouldRevealNow(true, false)).toBe(false);
    expect(shouldRevealNow(true, true)).toBe(true);

    expect(clampStaggerIndex(-2)).toBe(0);
    expect(clampStaggerIndex(3.9)).toBe(3);
    expect(clampStaggerIndex(99)).toBe(6);
  });
});

describe("comfort sizing & focus-ring source-scan guards", () => {
  const webRoot = path.resolve(__dirname, "../..");
  const files = [
    ...collectSourceFiles(path.join(webRoot, "app")),
    ...collectSourceFiles(path.join(webRoot, "components")),
    ...collectSourceFiles(path.join(webRoot, "lib")),
  ];

  it("contains zero text-[<n>px] with n < 14", () => {
    const violations: string[] = [];
    const pat = /text-\[(\d+(?:\.\d+)?)px\]/g;
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      for (const m of content.matchAll(pat)) {
        if (Number(m[1]) < 14) {
          violations.push(`${path.relative(webRoot, file)}: ${m[0]}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("contains zero min-h-[<n>px] with n < 44", () => {
    const violations: string[] = [];
    const pat = /min-h-\[(\d+)px\]/g;
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      for (const m of content.matchAll(pat)) {
        if (Number(m[1]) < 44) {
          violations.push(`${path.relative(webRoot, file)}: ${m[0]}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("contains zero bare focus:outline-none classes", () => {
    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      if (content.includes("focus:outline-none")) {
        violations.push(path.relative(webRoot, file));
      }
    }
    expect(violations).toEqual([]);
  });
});

describe("palette parity (D21) & landing id uniqueness (D1)", () => {
  function extractCssVars(block: string): Record<string, string> {
    const vars: Record<string, string> = {};
    for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      vars[m[1]!] = m[2]!.trim().toLowerCase();
    }
    return vars;
  }

  it("keeps globals.css light, explicit dark, and media dark blocks aligned with lib/tokens.ts", () => {
    const css = readFileSync(
      path.resolve(__dirname, "../../app/globals.css"),
      "utf-8",
    );
    const lightBlock = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";
    const darkAttrBlock =
      css.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/)?.[1] ?? "";
    const darkMediaBlock =
      css.match(
        /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\}\s*\}/,
      )?.[1] ?? "";

    const lightVars = extractCssVars(lightBlock);
    const darkAttrVars = extractCssVars(darkAttrBlock);
    const darkMediaVars = extractCssVars(darkMediaBlock);

    const tokenToCss: Record<string, string> = {
      paper: "--bg-paper",
      paperWarm: "--bg-paper-warm",
      surface: "--bg-surface",
      surfaceHover: "--bg-surface-hover",
      border: "--border-sand",
      borderSubtle: "--border-subtle",
      ink: "--ink",
      inkMuted: "--ink-muted",
      tomato: "--tomato",
      tomatoInk: "--tomato-ink",
      tomatoAccent: "--tomato-accent",
      tomatoSoft: "--tomato-soft",
      sunflower: "--sunflower",
      sunflowerBorder: "--sunflower-border",
      sunflowerSoft: "--sunflower-soft",
      accentInk: "--accent-ink",
      grass: "--grass",
      grassSoft: "--grass-soft",
      sky: "--sky",
      skySoft: "--sky-soft",
      teal: "--teal",
      tealSoft: "--teal-soft",
      delisted: "--delisted",
      delistedInk: "--delisted-ink",
      delistedSoft: "--delisted-soft",
    };

    for (const [key, cssVar] of Object.entries(tokenToCss)) {
      const lp = (LIGHT_PALETTE as Record<string, string>)[key]?.toLowerCase();
      const dp = (DARK_PALETTE as Record<string, string>)[key]?.toLowerCase();
      expect(lightVars[cssVar], `light ${cssVar}`).toBe(lp);
      expect(darkAttrVars[cssVar], `dark[data-theme] ${cssVar}`).toBe(dp);
      expect(darkMediaVars[cssVar], `dark media ${cssVar}`).toBe(dp);
    }
  });

  it("has zero duplicate static id attributes across landing page files", () => {
    const landingDir = path.resolve(__dirname, "../../app/(landing)");
    const pageFile = path.resolve(__dirname, "../../app/page.tsx");
    const files = [
      pageFile,
      ...readdirSync(landingDir)
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => path.join(landingDir, f)),
    ];
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf-8");
      for (const m of content.matchAll(/\bid="([^"]+)"/g)) {
        const id = m[1]!;
        if (seen.has(id)) {
          dupes.push(`${id} in ${seen.get(id)} and ${path.basename(file)}`);
        } else {
          seen.set(id, path.basename(file));
        }
      }
    }
    expect(dupes).toEqual([]);
  });
});
