import { describe, expect, it } from "vitest";
import { computeCashFlowTimeline, evaluateWacc } from "./calculators";

describe("WACC", () => {
  // rf 4, beta 1.2, ERP 5 -> ke 10. Kd 5, t 25 -> 3.75. D 30% -> 0.7*10 + 0.3*3.75 = 8.125
  const inputs = {
    riskFreeRate: 4,
    beta: 1.2,
    equityRiskPremium: 5,
    preTaxCostOfDebt: 5,
    taxRate: 25,
    debtRatio: 30,
  };

  it("computes cost of equity, after-tax cost of debt and WACC", () => {
    expect(evaluateWacc(inputs)).toEqual({
      costOfEquity: 10,
      afterTaxCostOfDebt: 3.75,
      wacc: 8.125,
    });
  });

  it("is all-equity when the debt ratio is 0", () => {
    expect(evaluateWacc({ ...inputs, debtRatio: 0 }).wacc).toBeCloseTo(10, 10);
  });

  it("returns null for non-finite inputs", () => {
    expect(evaluateWacc({ ...inputs, beta: Number.NaN }).wacc).toBeNull();
  });
});

describe("what future cash is worth today", () => {
  it("computes cash flow timeline discounting, terminal value share, and r <= g guard", () => {
    const timeline = computeCashFlowTimeline({
      discountRate: 10,
      terminalGrowth: 2,
      initialOutflow: 100,
      periods: [
        { year: 1, label: "Y1", cashFlow: 50 },
        { year: 2, label: "Y2", cashFlow: 60 },
        { year: 2, label: "Terminal", cashFlow: 60, isTerminal: true },
      ],
    });
    expect(timeline.bars).toHaveLength(3);
    expect(timeline.pvOfCashFlows).toBeCloseTo(50 / 1.1 + 60 / 1.21, 6);
    expect(timeline.bars[2].nominal).toBeCloseTo(765, 6);
    expect(timeline.pvOfTerminalValue).toBeCloseTo(765 / 1.21, 6);
    expect(timeline.totalPresentValue).toBeCloseTo(50 / 1.1 + 60 / 1.21 + 765 / 1.21, 6);
    expect(timeline.netPresentValue).toBeCloseTo((timeline.totalPresentValue ?? 0) - 100, 6);
    expect(timeline.terminalShare).toBeCloseTo(86.9318, 3);

    const invalid = computeCashFlowTimeline({
      discountRate: 2,
      terminalGrowth: 2,
      initialOutflow: 100,
      periods: [{ year: 2, label: "Terminal", cashFlow: 60, isTerminal: true }],
    });
    expect(invalid.pvOfTerminalValue).toBeNull();
    expect(invalid.totalPresentValue).toBeNull();
    expect(invalid.netPresentValue).toBeNull();
    expect(invalid.terminalShare).toBeNull();
  });
});
