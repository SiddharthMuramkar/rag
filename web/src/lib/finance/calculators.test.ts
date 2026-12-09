import { describe, expect, it } from "vitest";
import { CALCULATOR_PRESETS, CALCULATOR_PRESET_NAMES } from "@/lib/a2ui/schemas";
import {
  annuityFactor,
  evaluateCapmBeta,
  evaluateCustomFormula,
  evaluateDcfTerminalValue,
  evaluateDebtTradeoff,
  evaluateNpvIrr,
  evaluateOutput,
  evaluatePreset,
  evaluateWacc,
  inputsToRecord,
  irrPercent,
  npvAtRate,
} from "./calculators";
import { formatNumber } from "./format";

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
    expect(evaluateNpvIrr({ initialInvestment: 100, annualCashFlow: 30, projectLife: 5, discountRate: 0 }).npv).toBe(50);
  });

  it("IRR for I 100, CF 60, n 2 matches the closed form 13.0662%", () => {
    // closed form: 1/x + 1/x^2 = 5/3 -> x = 1/((sqrt(23/3) - 1) / 2) -> r = 13.06624%
    const closedForm = (1 / ((Math.sqrt(23 / 3) - 1) / 2) - 1) * 100;
    expect(closedForm).toBeCloseTo(13.066238, 4);
    expect(irrPercent(100, 60, 2)).toBeCloseTo(closedForm, 6);
    expect(evaluateNpvIrr({ initialInvestment: 100, annualCashFlow: 60, projectLife: 2, discountRate: 10 }).irr).toBeCloseTo(13.066238, 4);
  });

  it("IRR is null when NPV never changes sign on [-0.99, 10]", () => {
    // Zero investment with positive cash flows: NPV > 0 everywhere in the bracket.
    expect(irrPercent(0, 10, 5)).toBeNull();
    expect(evaluateNpvIrr({ initialInvestment: 0, annualCashFlow: 10, projectLife: 5, discountRate: 10 }).irr).toBeNull();
  });

  it("IRR is null when it is indeterminate: no outlay and no cash flow, or zero years", () => {
    expect(irrPercent(0, 0, 5)).toBeNull();
    expect(irrPercent(0, 0, 0)).toBeNull();
    expect(irrPercent(100, 10, 0)).toBeNull();
    expect(evaluateNpvIrr({ initialInvestment: 0, annualCashFlow: 0, projectLife: 5, discountRate: 10 }).irr).toBeNull();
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
    expect(evaluateDebtTradeoff({ unleveredFirmValue: 0, debtAmount: 0, taxRate: 0, costOfDebt: 0 }).debtToValue).toBeNull();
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
      riskFreeRate: 4, beta: 1.2, equityRiskPremium: 5, preTaxCostOfDebt: 5, taxRate: 25, debtRatio: 30,
      unleveredBeta: 0.8, debtToEquity: 50,
      finalYearFcf: 100, terminalGrowth: 3, wacc: 8, yearsToTerminal: 5,
      initialInvestment: 100, annualCashFlow: 60, projectLife: 2, discountRate: 10,
      unleveredFirmValue: 1000, debtAmount: 400, costOfDebt: 6,
    };
    for (const preset of CALCULATOR_PRESET_NAMES) {
      if (preset === "custom") continue;
      const keys = Object.keys(evaluatePreset(preset, sample)).sort();
      expect(keys).toEqual([...CALCULATOR_PRESETS[preset].formulaKeys].sort());
    }
  });

  it("custom preset has no fixed formulas", () => {
    expect(evaluatePreset("custom", { a: 1 })).toEqual({});
  });

  it("evaluateOutput routes named presets and custom grammar", () => {
    const wacc = { riskFreeRate: 4, beta: 1.2, equityRiskPremium: 5, preTaxCostOfDebt: 5, taxRate: 25, debtRatio: 30 };
    expect(evaluateOutput("wacc", "wacc", wacc)).toBe(8.125);
    expect(evaluateOutput("wacc", "unknownKey", wacc)).toBeNull();
    expect(evaluateOutput("wacc", "constructor", wacc)).toBeNull();
    expect(evaluateOutput("custom", "sum:riskFreeRate,beta", wacc)).toBeCloseTo(5.2, 12);
  });

  it("inputsToRecord flattens key/value pairs", () => {
    expect(inputsToRecord([{ key: "beta", value: 1.2 }, { key: "taxRate", value: 25 }])).toEqual({ beta: 1.2, taxRate: 25 });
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
