import { describe, expect, it } from "vitest";
import {
  BASE_ASSUMPTIONS,
  BASE_DATA_INPUTS,
  BENCHMARK_IMPACT_COMPARISON,
  CHAIN_SCALED_BASELINE_SUMMARY,
  DEV_STORES_BASELINE_SUMMARY,
  IMPACT_PROVENANCE,
  IMPACT_TAGGED_INPUTS,
  SENSITIVITY_TABLE,
  computeScenarioImpact,
} from "../../lib/impactData";

describe("F3 impactData arithmetic and provenance integrity", () => {
  it("reproduces reports/impact.json baseline summaries within < INR 5 rounding tolerance", () => {
    const devResult = computeScenarioImpact(
      BASE_DATA_INPUTS,
      BASE_ASSUMPTIONS,
      {
        nStores: BASE_DATA_INPUTS.devLabelledStores,
        applySimilarityScale: false,
        scopeLabel: DEV_STORES_BASELINE_SUMMARY.scopeLabel,
      },
    );
    expect(devResult.totalChecks).toBe(DEV_STORES_BASELINE_SUMMARY.totalChecks);
    expect(devResult.verificationCostInr).toBe(
      DEV_STORES_BASELINE_SUMMARY.verificationCostInr,
    );
    expect(Math.round(devResult.netRecoveredInr)).toBe(
      Math.round(DEV_STORES_BASELINE_SUMMARY.netRecoveredInr),
    );
    expect(
      Math.abs(
        devResult.netRecoveredInr - DEV_STORES_BASELINE_SUMMARY.netRecoveredInr,
      ),
    ).toBeLessThan(0.05);

    const chainResult = computeScenarioImpact(
      BASE_DATA_INPUTS,
      BASE_ASSUMPTIONS,
      {
        nStores: BASE_DATA_INPUTS.totalChainStores,
        applySimilarityScale: true,
        scopeLabel: CHAIN_SCALED_BASELINE_SUMMARY.scopeLabel,
      },
    );
    expect(chainResult.totalChecks).toBe(
      CHAIN_SCALED_BASELINE_SUMMARY.totalChecks,
    );
    expect(chainResult.verificationCostInr).toBe(
      CHAIN_SCALED_BASELINE_SUMMARY.verificationCostInr,
    );
    expect(Math.round(chainResult.netRecoveredInr)).toBe(
      Math.round(CHAIN_SCALED_BASELINE_SUMMARY.netRecoveredInr),
    );
    expect(
      Math.abs(
        chainResult.netRecoveredInr -
          CHAIN_SCALED_BASELINE_SUMMARY.netRecoveredInr,
      ),
    ).toBeLessThan(0.05);
  });

  it("responds monotonically across slider bounds without NaN or infinite values", () => {
    const base = computeScenarioImpact(BASE_DATA_INPUTS, BASE_ASSUMPTIONS, {
      nStores: 25,
      applySimilarityScale: true,
      scopeLabel: "chain",
    });

    const slowCheck = computeScenarioImpact(
      BASE_DATA_INPUTS,
      { minutesPerCheck: 3.0 },
      { nStores: 25, applySimilarityScale: true, scopeLabel: "chain" },
    );
    expect(slowCheck.verificationCostInr).toBeGreaterThan(
      base.verificationCostInr,
    );
    expect(slowCheck.netRecoveredInr).toBeLessThan(base.netRecoveredInr);

    const highRecovery = computeScenarioImpact(
      BASE_DATA_INPUTS,
      { recoveryRate: 0.9 },
      { nStores: 25, applySimilarityScale: true, scopeLabel: "chain" },
    );
    expect(highRecovery.netRecoveredInr).toBeGreaterThan(base.netRecoveredInr);

    const zeroChecks = computeScenarioImpact(
      BASE_DATA_INPUTS,
      { checksPerStorePerYear: 0, wagePerHourInr: 0 },
      { nStores: 25, applySimilarityScale: true, scopeLabel: "chain" },
    );
    expect(Number.isNaN(zeroChecks.roiMultiple)).toBe(false);
    expect(zeroChecks.netRecoveredInr).toBe(0);
  });

  it("keeps DATA and ASSUMPTION provenance, sensitivity bounds, and scope caveat intact", () => {
    expect(IMPACT_PROVENANCE.impactPrecisionAt20).toBe(0.5064);
    expect(IMPACT_PROVENANCE.scopeCaveat).toContain("loose fresh produce");

    const dataItems = IMPACT_TAGGED_INPUTS.filter((i) => i.kind === "DATA");
    const assumptionItems = IMPACT_TAGGED_INPUTS.filter(
      (i) => i.kind === "ASSUMPTION",
    );
    expect(dataItems.length).toBeGreaterThanOrEqual(8);
    expect(assumptionItems.length).toBe(6);

    for (const row of SENSITIVITY_TABLE) {
      expect(row.swingInr).toBeGreaterThan(0);
      expect(row.lowValue).toBeLessThanOrEqual(row.baseValue);
      expect(row.baseValue).toBeLessThanOrEqual(row.highValue);
    }

    expect(BENCHMARK_IMPACT_COMPARISON).toHaveLength(3);
  });
});
