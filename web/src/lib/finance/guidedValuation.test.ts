import { describe, expect, it } from "vitest";
import {
  buildValuationSummary,
  CLINIC_VALUATION_INPUTS,
  evaluateGuidedValuation,
  OWN_VALUATION_INPUTS,
} from "./guidedValuation";

describe("guided business valuation", () => {
  it("reconciles the three forecast years, WACC, terminal share and value bridge", () => {
    const result = evaluateGuidedValuation(CLINIC_VALUATION_INPUTS);

    expect(result.issue).toBeNull();
    expect(result.reportedEbit).toBe(145);
    expect(result.years.map(({ ebit }) => ebit)).toEqual([160, 168, 176]);
    expect(result.years.map(({ fcff }) => fcff)).toEqual([90, 96, 102]);
    expect(result.costOfEquity).toBe(12);
    expect(result.preTaxCostOfDebt).toBe(6);
    expect(result.afterTaxCostOfDebt).toBe(4.5);
    expect(result.wacc).toBe(9);
    expect(result.scenarios.map(({ label }) => label)).toEqual([
      "Higher discount rate",
      "Base",
      "Lower discount rate",
    ]);
    expect(result.scenarios[0].operatingValue).toBeCloseTo(1365.41, 2);
    expect(result.base.operatingValue).toBeCloseTo(1594.23, 2);
    expect(result.scenarios[2].operatingValue).toBeCloseTo(1914.61, 2);
    expect(result.base.timeline?.terminalShare).toBeCloseTo(84.81, 2);
    expect(result.base.ownerValue).toBeCloseTo(1454.23, 2);
    expect(buildValuationSummary(CLINIC_VALUATION_INPUTS, result)).toContain(
      "Base at 9%. Operating value 1,594.23. Owner value 1,454.23.",
    );
  });

  it("carries a recurring cost into Year 1 and adds a selected country premium to WACC", () => {
    const result = evaluateGuidedValuation({
      ...CLINIC_VALUATION_INPUTS,
      includeUnusualExpense: true,
      countryPremium: 2,
    });

    expect(result.years[0].ebit).toBe(145);
    expect(result.years[0].fcff).toBe(78.75);
    expect(result.wacc).toBeCloseTo(10.92);
  });

  it("leaves affected valuation cells blank when WACC does not exceed lasting growth", () => {
    const invalid = evaluateGuidedValuation({ ...CLINIC_VALUATION_INPUTS, stableGrowth: 9 });
    expect(invalid.issue).toMatch(/greater than the lasting growth rate/i);
    expect(invalid.scenarios.every(({ operatingValue }) => operatingValue === null)).toBe(true);

    const partial = evaluateGuidedValuation({ ...CLINIC_VALUATION_INPUTS, stableGrowth: 8.5 });
    expect(partial.issue).toBeNull();
    expect(partial.base.operatingValue).not.toBeNull();
    expect(partial.scenarios[2].operatingValue).toBeNull();
  });

  it("requires own financial inputs and rejects invalid financing assumptions", () => {
    const blank = evaluateGuidedValuation(OWN_VALUATION_INPUTS);
    expect(blank.issue).toMatch(/positive annual revenue/i);
    expect(blank.base.ownerValue).toBeNull();

    const invalid = evaluateGuidedValuation({ ...CLINIC_VALUATION_INPUTS, debtWeight: 110 });
    expect(invalid.issue).toMatch(/between 0% and 100%/i);
    expect(invalid.base.ownerValue).toBeNull();
  });
});
