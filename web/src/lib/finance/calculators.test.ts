import { describe, expect, it } from "vitest";
import {
  annuityFactor,
  computeCapitalStructureCurve,
  computeCashFlowTimeline,
  computeStatementBridge,
  computeStatementScenario,
  evaluateBondValuation,
  evaluateCapmBeta,
  evaluateCustomFormula,
  evaluateDcfTerminalValue,
  evaluateDebtTradeoff,
  evaluateFcffReinvestment,
  evaluateNpvIrr,
  evaluateOutput,
  evaluatePreset,
  evaluateTvmPvFv,
  evaluateWacc,
  inputsToRecord,
  irrPercent,
  npvAtRate,
  readCurveAt,
  type CalculatorPreset,
  type CurvePoint,
} from "./calculators";
import { formatNumber } from "./format";

const EXPECTED_PRESET_KEYS: Record<Exclude<CalculatorPreset, "custom">, readonly string[]> = {
  wacc: ["afterTaxCostOfDebt", "costOfEquity", "wacc"],
  capm_beta: ["capmCostOfEquity", "leveredBeta"],
  dcf_tv: ["pvTerminalValue", "terminalValue"],
  npv_irr: ["irr", "npv"],
  debt_tradeoff: ["annualTaxShield", "debtToValue", "leveredFirmValue"],
  tvm_pv_fv: ["annuityPv", "futureValue", "perpetuityPv", "presentValue"],
  bond_valuation: ["annualCoupon", "bondPrice", "currentYield"],
  fcff_reinvestment: ["expectedGrowth", "fcff", "nopat", "reinvestment"],
};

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

describe("CAPM beta (Hamada relevered beta)", () => {
  // bu 0.8, D/E 50%, t 25% -> bL = 0.8 * (1 + 0.75 * 0.5) = 1.1; ke = 4 + 1.1 * 5 = 9.5
  const inputs = {
    riskFreeRate: 4,
    unleveredBeta: 0.8,
    debtToEquity: 50,
    taxRate: 25,
    equityRiskPremium: 5,
  };

  it("relevers beta and computes CAPM cost of equity", () => {
    const result = evaluateCapmBeta(inputs);
    expect(result.leveredBeta).toBeCloseTo(1.1, 12);
    expect(result.capmCostOfEquity).toBeCloseTo(9.5, 12);
  });

  it("with zero debt the levered beta equals the unlevered beta", () => {
    expect(evaluateCapmBeta({ ...inputs, debtToEquity: 0 }).leveredBeta).toBe(0.8);
  });
});

describe("DCF terminal value", () => {
  // FCF 100, g 3%, wacc 8%, n 5 -> TV = 100 * 1.03 / 0.05 = 2060; PV = 2060 / 1.08^5 = 1402.00
  const inputs = { finalYearFcf: 100, terminalGrowth: 3, wacc: 8, yearsToTerminal: 5 };

  it("computes the Gordon growth terminal value and its present value", () => {
    const result = evaluateDcfTerminalValue(inputs);
    expect(result.terminalValue).toBeCloseTo(2060, 9);
    expect(result.pvTerminalValue).toBeCloseTo(2060 / Math.pow(1.08, 5), 9);
    expect(result.pvTerminalValue).toBeCloseTo(1402.0014, 3);
  });

  it("is null when wacc equals growth", () => {
    expect(evaluateDcfTerminalValue({ ...inputs, wacc: 3, terminalGrowth: 3 })).toEqual({
      terminalValue: null,
      pvTerminalValue: null,
    });
  });

  it("is null when wacc is below growth", () => {
    expect(evaluateDcfTerminalValue({ ...inputs, wacc: 2 }).terminalValue).toBeNull();
    expect(evaluateDcfTerminalValue({ ...inputs, wacc: 2 }).pvTerminalValue).toBeNull();
  });
});

describe("NPV and IRR", () => {
  it("annuity factor at r = 0 is the number of years", () => {
    expect(annuityFactor(0, 5)).toBe(5);
  });

  it("annuity factor at 10% for 2 years is 1.735537", () => {
    expect(annuityFactor(0.1, 2)).toBeCloseTo(1.7355371900826446, 12);
  });

  it("NPV at 10% for I 100, CF 60, n 2 is 4.1322", () => {
    expect(npvAtRate(100, 60, 2, 0.1)).toBeCloseTo(4.1322314, 6);
  });

  it("NPV at r = 0 is CF * n - I", () => {
    expect(
      evaluateNpvIrr({ initialInvestment: 100, annualCashFlow: 30, projectLife: 5, discountRate: 0 })
        .npv,
    ).toBe(50);
  });

  it("IRR for I 100, CF 60, n 2 matches the closed form 13.0662%", () => {
    // closed form: 1/x + 1/x^2 = 5/3 -> x = 1/((sqrt(23/3) - 1) / 2) -> r = 13.06624%
    const closedForm = (1 / ((Math.sqrt(23 / 3) - 1) / 2) - 1) * 100;
    expect(closedForm).toBeCloseTo(13.066238, 4);
    expect(irrPercent(100, 60, 2)).toBeCloseTo(closedForm, 6);
    expect(
      evaluateNpvIrr({ initialInvestment: 100, annualCashFlow: 60, projectLife: 2, discountRate: 10 })
        .irr,
    ).toBeCloseTo(13.066238, 4);
  });

  it("IRR is null when NPV never changes sign on [-0.99, 10]", () => {
    // Zero investment with positive cash flows: NPV > 0 everywhere in the bracket.
    expect(irrPercent(0, 10, 5)).toBeNull();
    expect(
      evaluateNpvIrr({ initialInvestment: 0, annualCashFlow: 10, projectLife: 5, discountRate: 10 })
        .irr,
    ).toBeNull();
  });

  it("IRR is null when it is indeterminate: no outlay and no cash flow, or zero years", () => {
    expect(irrPercent(0, 0, 5)).toBeNull();
    expect(irrPercent(0, 0, 0)).toBeNull();
    expect(irrPercent(100, 10, 0)).toBeNull();
    expect(
      evaluateNpvIrr({ initialInvestment: 0, annualCashFlow: 0, projectLife: 5, discountRate: 10 })
        .irr,
    ).toBeNull();
  });

  it("IRR can be negative when it lies inside the bracket", () => {
    // I 100, CF 10, n 5 -> root near -19.5%
    const irr = irrPercent(100, 10, 5);
    expect(irr).not.toBeNull();
    expect(irr as number).toBeLessThan(0);
    expect(irr as number).toBeGreaterThan(-20);
  });
});

describe("Debt tradeoff", () => {
  // Vu 1000, D 400, t 25%, kd 6% -> shield 0.25 * 0.06 * 400 = 6; VL = 1000 + 100 = 1100; D/V = 36.36%
  const inputs = { unleveredFirmValue: 1000, debtAmount: 400, taxRate: 25, costOfDebt: 6 };

  it("computes tax shield, levered value and debt to value", () => {
    const result = evaluateDebtTradeoff(inputs);
    expect(result.annualTaxShield).toBeCloseTo(6, 12);
    expect(result.leveredFirmValue).toBeCloseTo(1100, 12);
    expect(result.debtToValue).toBeCloseTo(36.363636, 5);
  });

  it("debt to value is null when levered value is zero", () => {
    expect(
      evaluateDebtTradeoff({ unleveredFirmValue: 0, debtAmount: 0, taxRate: 0, costOfDebt: 0 })
        .debtToValue,
    ).toBeNull();
  });
});

describe("TVM, bond valuation, and FCFF reinvestment presets", () => {
  it("evaluates present value, future value, annuity PV, and growing perpetuity PV", () => {
    const result = evaluateTvmPvFv({ cashFlow: 100, discountRate: 10, growthRate: 3, years: 2 });
    expect(result.presentValue).toBeCloseTo(100 / 1.21, 9);
    expect(result.futureValue).toBeCloseTo(121, 9);
    expect(result.annuityPv).toBeCloseTo(173.553719, 5);
    expect(result.perpetuityPv).toBeCloseTo(100 / 0.07, 9);

    expect(
      evaluateTvmPvFv({ cashFlow: 100, discountRate: 3, growthRate: 3, years: 2 }).perpetuityPv,
    ).toBeNull();
  });

  it("prices par and discount bonds and guards current yield when price is not positive", () => {
    const par = evaluateBondValuation({
      faceValue: 1000,
      couponRate: 6,
      yieldToMaturity: 6,
      yearsToMaturity: 5,
    });
    expect(par.annualCoupon).toBe(60);
    expect(par.bondPrice).toBeCloseTo(1000, 9);
    expect(par.currentYield).toBeCloseTo(6, 9);

    const discount = evaluateBondValuation({
      faceValue: 1000,
      couponRate: 5,
      yieldToMaturity: 8,
      yearsToMaturity: 3,
    });
    expect(discount.annualCoupon).toBe(50);
    expect(discount.bondPrice).toBeCloseTo(922.68709, 4);
    expect(discount.currentYield).toBeCloseTo(5.418955, 4);

    expect(
      evaluateBondValuation({
        faceValue: 0,
        couponRate: 5,
        yieldToMaturity: 8,
        yearsToMaturity: 3,
      }).currentYield,
    ).toBeNull();
  });

  it("computes NOPAT, reinvestment, FCFF, and fundamental expected growth", () => {
    const result = evaluateFcffReinvestment({
      ebit: 200,
      taxRate: 25,
      reinvestmentRate: 40,
      returnOnCapital: 15,
    });
    expect(result).toEqual({
      nopat: 150,
      reinvestment: 60,
      fcff: 90,
      expectedGrowth: 6,
    });
  });
});

describe("custom grammar", () => {
  const inputs = { a: 6, b: 3, c: 2, zero: 0 };

  it("sum, product, ratio, difference over input keys", () => {
    expect(evaluateCustomFormula("sum:a,b", inputs)).toBe(9);
    expect(evaluateCustomFormula("sum:a,b,c", inputs)).toBe(11);
    expect(evaluateCustomFormula("product:a,b,c", inputs)).toBe(36);
    expect(evaluateCustomFormula("ratio:a,b", inputs)).toBe(2);
    expect(evaluateCustomFormula("difference:a,b", inputs)).toBe(3);
  });

  it("tolerates spaces around keys", () => {
    expect(evaluateCustomFormula("ratio: a , b", inputs)).toBe(2);
  });

  it("returns null for anything outside the grammar", () => {
    expect(evaluateCustomFormula("average:a,b", inputs)).toBeNull();
    expect(evaluateCustomFormula("sum", inputs)).toBeNull();
    expect(evaluateCustomFormula("sum:", inputs)).toBeNull();
    expect(evaluateCustomFormula("sum:a,", inputs)).toBeNull();
    expect(evaluateCustomFormula("sum:a,missing", inputs)).toBeNull();
    expect(evaluateCustomFormula("ratio:a,b,c", inputs)).toBeNull();
    expect(evaluateCustomFormula("difference:a", inputs)).toBeNull();
    expect(evaluateCustomFormula("ratio:a,zero", inputs)).toBeNull();
    expect(evaluateCustomFormula("sum:constructor", inputs)).toBeNull();
  });

  it("returns null when sum, product or difference overflows to a non-finite number", () => {
    const big = { x: 1e200, y: 1e200, huge: Number.MAX_VALUE, negHuge: -Number.MAX_VALUE };
    expect(evaluateCustomFormula("product:x,y", big)).toBeNull();
    expect(evaluateCustomFormula("sum:huge,huge", big)).toBeNull();
    expect(evaluateCustomFormula("difference:negHuge,huge", big)).toBeNull();
    expect(evaluateCustomFormula("ratio:x,1e-200", big)).toBeNull();
  });
});

describe("evaluatePreset and evaluateOutput", () => {
  it("returns exactly the contract formula keys for every named preset", () => {
    const sample = {
      riskFreeRate: 4,
      beta: 1.2,
      equityRiskPremium: 5,
      preTaxCostOfDebt: 5,
      taxRate: 25,
      debtRatio: 30,
      unleveredBeta: 0.8,
      debtToEquity: 50,
      finalYearFcf: 100,
      terminalGrowth: 3,
      wacc: 8,
      yearsToTerminal: 5,
      initialInvestment: 100,
      annualCashFlow: 60,
      projectLife: 2,
      discountRate: 10,
      unleveredFirmValue: 1000,
      debtAmount: 400,
      costOfDebt: 6,
      cashFlow: 100,
      growthRate: 3,
      years: 5,
      faceValue: 1000,
      couponRate: 5,
      yieldToMaturity: 6,
      yearsToMaturity: 5,
      ebit: 200,
      reinvestmentRate: 40,
      returnOnCapital: 15,
    };
    for (const [preset, expectedKeys] of Object.entries(EXPECTED_PRESET_KEYS) as Array<
      [Exclude<CalculatorPreset, "custom">, readonly string[]]
    >) {
      const keys = Object.keys(evaluatePreset(preset, sample)).sort();
      expect(keys).toEqual([...expectedKeys].sort());
    }
  });

  it("custom preset has no fixed formulas", () => {
    expect(evaluatePreset("custom", { a: 1 })).toEqual({});
  });

  it("evaluateOutput routes named presets and custom grammar", () => {
    const wacc = {
      riskFreeRate: 4,
      beta: 1.2,
      equityRiskPremium: 5,
      preTaxCostOfDebt: 5,
      taxRate: 25,
      debtRatio: 30,
    };
    expect(evaluateOutput("wacc", "wacc", wacc)).toBe(8.125);
    expect(evaluateOutput("wacc", "unknownKey", wacc)).toBeNull();
    expect(evaluateOutput("wacc", "constructor", wacc)).toBeNull();
    expect(evaluateOutput("custom", "sum:riskFreeRate,beta", wacc)).toBeCloseTo(5.2, 12);
  });

  it("inputsToRecord flattens key/value pairs", () => {
    expect(
      inputsToRecord([
        { key: "beta", value: 1.2 },
        { key: "taxRate", value: 25 },
      ]),
    ).toEqual({ beta: 1.2, taxRate: 25 });
  });
});

describe("chart and 3-statement helpers", () => {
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

  it("interpolates capital structure curves and identifies the lowest-WACC optimum", () => {
    const points: CurvePoint[] = [
      {
        debtRatio: 40,
        wacc: 8.5,
        costOfEquity: 11.5,
        afterTaxCostOfDebt: 4.0,
        firmValue: 1100,
        creditRating: "BBB",
      },
      {
        debtRatio: 0,
        wacc: 10.0,
        costOfEquity: 10.0,
        afterTaxCostOfDebt: 3.5,
        firmValue: 1000,
        creditRating: "AAA",
      },
      {
        debtRatio: 20,
        wacc: 8.0,
        costOfEquity: 10.5,
        afterTaxCostOfDebt: 3.6,
        firmValue: 1200,
        creditRating: "AA",
      },
    ];

    const curve = computeCapitalStructureCurve({
      points,
      currentDebtRatio: 0,
      selectedDebtRatio: 20,
    });
    expect(curve.points.map((p) => p.debtRatio)).toEqual([0, 20, 40]);
    expect(curve.optimal?.debtRatio).toBe(20);
    expect(curve.waccChange).toBeCloseTo(-2.0, 9);
    expect(curve.firmValueChange).toBeCloseTo(200, 9);
    expect(curve.ratingChanged).toBe(true);
    expect(curve.debtDomain).toEqual([0, 40]);
    expect(curve.rateDomain).toEqual([3.5, 11.5]);
    expect(curve.valueDomain).toEqual([0, 1200]);

    const mid = readCurveAt(curve.points, 10);
    expect(mid?.wacc).toBeCloseTo(9.0, 9);
    expect(mid?.firmValue).toBeCloseTo(1100, 9);
    expect(mid?.creditRating).toBe("AAA");
    expect(readCurveAt(curve.points, -10)?.debtRatio).toBe(0);
    expect(readCurveAt(curve.points, 90)?.debtRatio).toBe(40);
    expect(readCurveAt([], 10)).toBeNull();
  });

  it("tracks running totals and flags inconsistent subtotals in statement bridges", () => {
    const ok = computeStatementBridge([
      { id: "start", label: "Operating value", amount: 100, kind: "start" },
      { id: "cash", label: "Plus cash", amount: 20, kind: "add" },
      { id: "debt", label: "Less debt", amount: -50, kind: "subtract" },
      { id: "sub", label: "Subtotal", amount: 70, kind: "subtotal" },
      { id: "tot", label: "Equity value", amount: 70, kind: "total" },
    ]);
    expect(ok.consistent).toBe(true);
    expect(ok.total).toBe(70);
    expect(ok.domain).toEqual([0, 120]);

    const bad = computeStatementBridge([
      { id: "start", label: "Start", amount: 100, kind: "start" },
      { id: "debt", label: "Less debt", amount: 30, kind: "subtract" },
      { id: "tot", label: "Wrong total", amount: 90, kind: "total" },
    ]);
    expect(bad.consistent).toBe(false);
    expect(bad.bars[2].consistent).toBe(false);
  });

  it("keeps the 3-statement scenario accounting identity exact (Assets === Liabilities + Equity)", () => {
    const scenario = computeStatementScenario();
    expect(scenario.grossProfit).toBe(75);
    expect(scenario.operatingIncome).toBe(30);
    expect(scenario.netIncome).toBe(22.4);
    expect(scenario.operatingCashFlow).toBe(15.4);
    expect(scenario.freeCashFlow).toBe(-2.6);
    expect(scenario.totalAssets).toBe(101.4);
    expect(scenario.totalLiabilitiesAndEquity).toBe(101.4);
    expect(scenario.totalAssets).toBe(scenario.totalLiabilitiesAndEquity);
  });
});

describe("formatNumber", () => {
  it("formats with separators, trims trailing zeros and handles non-finite and -0", () => {
    expect(formatNumber(8.125)).toBe("8.13");
    expect(formatNumber(1402.0014)).toBe("1,402");
    expect(formatNumber(1402.5, 0)).toBe("1,403");
    expect(formatNumber(3)).toBe("3");
    expect(formatNumber(-0)).toBe("0");
    expect(formatNumber(-0.001)).toBe("0");
    expect(formatNumber(Number.NaN)).toBe("—");
  });
});
