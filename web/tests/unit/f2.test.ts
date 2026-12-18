import { describe, expect, it } from "vitest";
import {
  CV_GATE_FACTS,
  DEV_SCORE_COMPARISON,
  HOW_IT_HAPPENS_STEPS,
  INSIGHT_PILLARS,
  PIPELINE_STAGES,
  PRESENTER_CHECKLIST,
  PROVENANCE_LABEL,
  REPO_MODULES,
  RUNTIME_PATHS,
  SECURITY_LAYERS,
} from "../../lib/architectureData";

describe("F2 architectureData integrity", () => {
  it("contains provenance label and 7 valid end-to-end pipeline stages", () => {
    expect(PROVENANCE_LABEL).toContain("synthetic pack");
    expect(PIPELINE_STAGES).toHaveLength(7);

    const ids = new Set<string>();
    for (const stage of PIPELINE_STAGES) {
      expect(ids.has(stage.id)).toBe(false);
      ids.add(stage.id);
      expect(stage.files.length).toBeGreaterThan(0);
      expect(stage.whatHappensInside.length).toBeGreaterThan(0);
      expect(stage.keyInvariant.trim().length).toBeGreaterThan(10);
      expect(stage.pitchCue.trim().length).toBeGreaterThan(10);
      if (stage.proofRoute) {
        expect(stage.proofRoute.startsWith("/")).toBe(true);
      }
    }
  });

  it("keeps score benchmarks and CV gate facts bounded cleanly in [0, 1]", () => {
    expect(DEV_SCORE_COMPARISON).toHaveLength(3);
    for (const bar of DEV_SCORE_COMPARISON) {
      expect(bar.precisionAt20).toBeGreaterThanOrEqual(0);
      expect(bar.precisionAt20).toBeLessThanOrEqual(1);
      expect(bar.rowRecall).toBeGreaterThanOrEqual(0);
      expect(bar.rowRecall).toBeLessThanOrEqual(1);
      expect(bar.episodeRecall).toBeGreaterThanOrEqual(0);
      expect(bar.episodeRecall).toBeLessThanOrEqual(1);
      expect(bar.delistedShare).toBeGreaterThanOrEqual(0);
      expect(bar.delistedShare).toBeLessThanOrEqual(1);
      expect(bar.source.trim().length).toBeGreaterThan(0);
    }
    expect(CV_GATE_FACTS.learnedPrecision).toBeGreaterThan(
      CV_GATE_FACTS.rulesPrecision,
    );
    expect(CV_GATE_FACTS.devTypeAccuracy).toBeGreaterThan(0);
    expect(CV_GATE_FACTS.devTypeAccuracy).toBeLessThanOrEqual(1);
  });

  it("has 8 causal D-1 steps, 4 pillars, 3 runtime paths, and security layers", () => {
    expect(HOW_IT_HAPPENS_STEPS).toHaveLength(8);
    expect(HOW_IT_HAPPENS_STEPS.map((s) => s.step)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    for (const step of HOW_IT_HAPPENS_STEPS) {
      expect(step.allowedUpTo).toContain("D - 1");
      expect(step.invariant.trim().length).toBeGreaterThan(5);
    }
    expect(INSIGHT_PILLARS).toHaveLength(4);
    expect(RUNTIME_PATHS).toHaveLength(3);
    expect(SECURITY_LAYERS).toHaveLength(4);
  });

  it("has unique presenter checklist IDs, valid jump links, and unique repo paths", () => {
    expect(PRESENTER_CHECKLIST).toHaveLength(12);
    const checkIds = new Set<string>();
    for (const item of PRESENTER_CHECKLIST) {
      expect(checkIds.has(item.id)).toBe(false);
      checkIds.add(item.id);
      expect(item.sayThis.trim().length).toBeGreaterThan(10);
      expect(
        item.jumpHref.startsWith("/") || item.jumpHref.startsWith("#"),
      ).toBe(true);
    }

    const modulePaths = new Set<string>();
    for (const mod of REPO_MODULES) {
      expect(modulePaths.has(mod.path)).toBe(false);
      modulePaths.add(mod.path);
      expect(mod.responsibility.trim().length).toBeGreaterThan(10);
    }
  });
});
