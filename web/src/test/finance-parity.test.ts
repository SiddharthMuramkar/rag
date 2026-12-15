import { describe, expect, it } from "vitest";
import parity from "./fixtures/finance-parity.json";
import {
  computeStatementScenario,
  evaluateDcfTerminalValue,
  evaluateWacc,
} from "@/lib/finance/calculators";
import { ALMARAI_BASELINE_INPUTS, evaluateFcffModel } from "@/lib/finance/fcffValuator";
import {
  evaluateGuidedValuation,
  type ForecastAssumptions,
  type GuidedValuationInputs,
} from "@/lib/finance/guidedValuation";

describe("shared Python/TypeScript finance parity fixture (SPEC §8)", () => {
  it.each(parity.clinicInvoice)("reconciles clinic invoice case $id", (entry) => {
    const res = computeStatementScenario(entry.statementInputs);
    expect(res.netIncome).toBeCloseTo(entry.expected.profit, 6);
    expect(res.accountsReceivable).toBeCloseTo(entry.expected.receivables, 6);
    expect(res.operatingCashFlow).toBeCloseTo(entry.expected.operatingCashFlow, 6);
    expect(res.investingCashFlow).toBeCloseTo(entry.expected.investingCashFlow, 6);
    expect(res.endCash).toBeCloseTo(entry.expected.closingCash, 6);
    expect(res.totalAssets).toBeCloseTo(entry.expected.assets, 6);
    expect(res.bookEquity).toBeCloseTo(entry.expected.equity, 6);
    expect(res.totalAssets).toBeCloseTo(res.totalLiabilitiesAndEquity, 6);
  });

  it.each(parity.statementScenarios)("reconciles 3-statement scenario $id", (entry) => {
    const res = computeStatementScenario(entry.inputs);
    expect(res.netIncome).toBeCloseTo(entry.expected.netIncome, 6);
    expect(res.deltaNcwc).toBeCloseTo(entry.expected.deltaNcwc, 6);
    expect(res.operatingCashFlow).toBeCloseTo(entry.expected.operatingCashFlow, 6);
    expect(res.investingCashFlow).toBeCloseTo(entry.expected.investingCashFlow, 6);
    expect(res.financingCashFlow).toBeCloseTo(entry.expected.financingCashFlow, 6);
    expect(res.changeInCash).toBeCloseTo(entry.expected.changeInCash, 6);
    expect(res.endCash).toBeCloseTo(entry.expected.endCash, 6);
    expect(res.totalAssets).toBeCloseTo(entry.expected.totalAssets, 6);
    expect(res.totalLiabilitiesAndEquity).toBeCloseTo(
      entry.expected.totalLiabilitiesAndEquity,
      6,
    );
  });

  it.each(parity.waccCases)("matches WACC case $id", (entry) => {
    const res = evaluateWacc(entry.inputs);
    expect(res.costOfEquity).toBeCloseTo(entry.expected.costOfEquity, 6);
    expect(res.afterTaxCostOfDebt).toBeCloseTo(entry.expected.afterTaxCostOfDebt, 6);
    expect(res.wacc).toBeCloseTo(entry.expected.wacc, 6);
  });

  it.each(parity.terminalGrowthBoundaryCases)(
    "matches terminal growth boundary case $id",
    (entry) => {
      const res = evaluateDcfTerminalValue(entry.inputs);
      if (entry.expected.terminalValue === null) {
        expect(res.terminalValue).toBeNull();
        expect(res.pvTerminalValue).toBeNull();
      } else {
        expect(res.terminalValue).toBeCloseTo(entry.expected.terminalValue, 4);
        expect(res.pvTerminalValue).toBeCloseTo(entry.expected.pvTerminalValue ?? 0, 4);
      }
    },
  );

  it("matches operating-to-equity bridge for Almarai workbook baseline", () => {
    const almaraiBridge = parity.operatingToEquityBridges.find(
      (item) => item.id === "almarai-workbook-bridge",
    );
    expect(almaraiBridge).toBeDefined();
    const out = evaluateFcffModel(ALMARAI_BASELINE_INPUTS);
    expect(out.valueOfOperatingAssets).toBeCloseTo(almaraiBridge!.inputs.operatingValue, 2);
    expect(out.valueOfEquity).toBeCloseTo(almaraiBridge!.expected.equityValue, 2);
    expect(out.estimatedValuePerShare).toBeCloseTo(
      almaraiBridge!.expected.valuePerShare ?? 0,
      4,
    );
  });

  it.each(parity.guidedValuations)("matches guided valuation case $id", (entry) => {
    const inputs: GuidedValuationInputs = {
      ...entry.inputs,
      laterYears: entry.inputs.laterYears as [ForecastAssumptions, ForecastAssumptions],
    };
    const res = evaluateGuidedValuation(inputs);
    expect(res.issue !== null).toBe(entry.expected.hasIssue);
    expect(res.reportedEbit).toBeCloseTo(entry.expected.reportedEbit, 6);
    res.years.forEach((year, idx) => {
      expect(year.ebit).toBeCloseTo(entry.expected.ebits[idx] ?? 0, 6);
      expect(year.fcff).toBeCloseTo(entry.expected.fcffs[idx] ?? 0, 6);
    });
    expect(res.wacc).toBeCloseTo(entry.expected.wacc, 6);

    if (entry.expected.lowOperatingValue !== null) {
      expect(res.scenarios[0].operatingValue).toBeCloseTo(entry.expected.lowOperatingValue, 4);
      expect(res.base.operatingValue).toBeCloseTo(entry.expected.baseOperatingValue ?? 0, 4);
      expect(res.scenarios[2].operatingValue).toBeCloseTo(entry.expected.highOperatingValue ?? 0, 4);
      expect(res.base.ownerValue).toBeCloseTo(entry.expected.baseOwnerValue ?? 0, 4);
      expect(res.base.timeline?.terminalShare).toBeCloseTo(entry.expected.terminalShare ?? 0, 4);
    } else if ("checkNonNullBase" in entry.expected && entry.expected.checkNonNullBase) {
      expect(res.base.operatingValue).not.toBeNull();
      expect(res.base.ownerValue).not.toBeNull();
      if ("checkNullHigh" in entry.expected && entry.expected.checkNullHigh) {
        expect(res.scenarios[2].operatingValue).toBeNull();
      }
    } else {
      expect(res.scenarios.every((s) => s.operatingValue === null)).toBe(true);
    }
  });
});
