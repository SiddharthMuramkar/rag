import { describe, expect, it } from "vitest";
import fixture from "./fixtures/preset-results.json";
import {
  CALCULATOR_PRESET_NAMES,
  CALCULATOR_PRESETS,
  type CalculatorPreset,
} from "@/lib/a2ui/schemas";
import {
  BRIDGE_TOLERANCE_ABS,
  computeCapitalStructureCurve,
  computeCashFlowTimeline,
  computeStatementBridge,
  evaluateBondValuation,
  evaluateFcffReinvestment,
  evaluateOutput,
  evaluatePreset,
  evaluateTvmPvFv,
  readCurveAt,
  type CurvePoint,
} from "@/lib/finance/calculators";

// preset-results.json holds every named preset at its defaults and at the edge cases its formulas branch on,
// with the results the Python offline models compute (tests/test_contract_sync.py keeps it current). The
// assessment's numeric answers come from those Python formulas, so the widget must show the same numbers.
type PresetCase = {
  preset: CalculatorPreset;
  inputs: Record<string, number>;
  results: Record<string, number | null>;
};
const cases = (fixture as unknown as { cases: PresetCase[] }).cases;
const NAMED_PRESETS = CALCULATOR_PRESET_NAMES.filter(
  (preset) => preset !== "custom",
);

function expectSameResults(
  actual: Record<string, number | null>,
  expected: Record<string, number | null>,
) {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort());
  for (const [key, value] of Object.entries(expected)) {
    if (value === null) {
      expect(actual[key], key).toBeNull();
    } else {
      expect(actual[key], key).not.toBeNull();
      expect(actual[key] as number, key).toBeCloseTo(value, 9);
    }
  }
}

describe("every named preset matches the Python offline formulas", () => {
  it("covers all eight named presets", () => {
    expect(NAMED_PRESETS).toHaveLength(8);
    expect(new Set(cases.map((item) => item.preset))).toEqual(
      new Set(NAMED_PRESETS),
    );
  });

  it.each(cases.map((item, index) => [`${item.preset} #${index}`, item] as const))(
    "%s",
    (_label, item) => {
      expect(Object.keys(item.inputs).sort()).toEqual(
        [...CALCULATOR_PRESETS[item.preset].inputKeys].sort(),
      );
      expectSameResults(evaluatePreset(item.preset, item.inputs), item.results);
    },
  );

  it.each(NAMED_PRESETS)("%s returns exactly its formula keys", (preset) => {
    const defaults = cases.find((item) => item.preset === preset)!;
    expect(Object.keys(evaluatePreset(preset, defaults.inputs))).toEqual(
      CALCULATOR_PRESETS[preset].formulaKeys,
    );
  });

  it("reads one output of a preset, and none for a key it does not compute", () => {
    const tvm = cases.find((item) => item.preset === "tvm_pv_fv")!;
    expect(evaluateOutput("tvm_pv_fv", "presentValue", tvm.inputs)).toBeCloseTo(
      100 / Math.pow(1.08, 10),
      9,
    );
    expect(evaluateOutput("tvm_pv_fv", "wacc", tvm.inputs)).toBeNull();
    expect(evaluatePreset("custom", tvm.inputs)).toEqual({});
  });
});

describe("tvm_pv_fv", () => {
  const base = { cashFlow: 100, discountRate: 8, years: 10, growthRate: 2 };

  it("moves one cash flow in time, values an annuity and a growing perpetuity", () => {
    const results = evaluateTvmPvFv(base);
    expect(results.presentValue).toBeCloseTo(46.3193488, 6);
    expect(results.futureValue).toBeCloseTo(215.8924997, 6);
    expect(results.annuityPv).toBeCloseTo(671.0081399, 6);
    expect(results.perpetuityPv).toBeCloseTo(1666.6666667, 6);
  });

  it("at a zero rate, an annuity is the plain sum", () => {
    const results = evaluateTvmPvFv({ ...base, discountRate: 0, growthRate: 0 });
    expect(results.annuityPv).toBe(1000);
    expect(results.presentValue).toBe(100);
    expect(results.perpetuityPv).toBeNull(); // r = g: no finite value
  });

  it("has no perpetuity value when growth reaches the discount rate", () => {
    expect(evaluateTvmPvFv({ ...base, growthRate: 8 }).perpetuityPv).toBeNull();
    expect(evaluateTvmPvFv({ ...base, growthRate: 9 }).perpetuityPv).toBeNull();
  });

  it("returns null, never NaN, for inputs it cannot compute", () => {
    const results = evaluateTvmPvFv({ ...base, cashFlow: Number.NaN });
    expect(Object.values(results).every((value) => value === null)).toBe(true);
  });
});

describe("bond_valuation", () => {
  const base = { faceValue: 1000, couponRate: 5, yieldToMaturity: 6, yearsToMaturity: 10 };

  it("prices a discount bond below face value", () => {
    const results = evaluateBondValuation(base);
    expect(results.annualCoupon).toBe(50);
    expect(results.bondPrice).toBeCloseTo(926.3991294, 6);
    expect(results.currentYield).toBeCloseTo((50 / 926.3991294) * 100, 6);
  });

  it("prices a par bond at face value and a zero-coupon bond at its discounted face", () => {
    expect(evaluateBondValuation({ ...base, couponRate: 6 }).bondPrice).toBeCloseTo(1000, 9);
    const zero = evaluateBondValuation({ ...base, couponRate: 0 });
    expect(zero.bondPrice).toBeCloseTo(1000 / Math.pow(1.06, 10), 9);
    expect(zero.currentYield).toBe(0);
  });

  it("prices a premium bond above face value when the yield falls below the coupon", () => {
    expect(evaluateBondValuation({ ...base, yieldToMaturity: 4 }).bondPrice!).toBeGreaterThan(1000);
  });

  it("has no current yield without a positive price", () => {
    expect(evaluateBondValuation({ ...base, faceValue: 0 }).currentYield).toBeNull();
  });
});

describe("fcff_reinvestment", () => {
  const base = { ebit: 200, taxRate: 25, reinvestmentRate: 40, returnOnCapital: 12 };

  it("splits after-tax operating income into reinvestment and free cash flow", () => {
    expect(evaluateFcffReinvestment(base)).toEqual({
      nopat: 150,
      reinvestment: 60,
      fcff: 90,
      expectedGrowth: expect.closeTo(4.8, 9),
    });
  });

  it("reinvesting everything leaves no free cash flow and the fastest growth", () => {
    const results = evaluateFcffReinvestment({ ...base, reinvestmentRate: 100 });
    expect(results.fcff).toBe(0);
    expect(results.expectedGrowth).toBe(12);
  });
});

describe("computeCashFlowTimeline", () => {
  const periods = [
    { year: 1, label: "Year 1", cashFlow: 100 },
    { year: 2, label: "Year 2", cashFlow: 110 },
    { year: 2, label: "Terminal value", cashFlow: 110, isTerminal: true },
  ];

  it("discounts each year and grows the last cash flow into a Gordon terminal value", () => {
    const timeline = computeCashFlowTimeline({
      discountRate: 10,
      terminalGrowth: 2,
      initialOutflow: 0,
      periods,
    });
    const [year1, year2, terminal] = timeline.bars;
    expect(year1.presentValue).toBeCloseTo(100 / 1.1, 9);
    expect(year2.presentValue).toBeCloseTo(110 / 1.21, 9);
    expect(terminal.isTerminal).toBe(true);
    expect(terminal.nominal).toBeCloseTo((110 * 1.02) / 0.08, 9);
    expect(terminal.presentValue).toBeCloseTo((110 * 1.02) / 0.08 / 1.21, 9);
    const total = 100 / 1.1 + 110 / 1.21 + (110 * 1.02) / 0.08 / 1.21;
    expect(timeline.totalPresentValue).toBeCloseTo(total, 9);
    expect(timeline.netPresentValue).toBeCloseTo(total, 9);
    expect(timeline.terminalShare).toBeCloseTo(
      (((110 * 1.02) / 0.08 / 1.21) / total) * 100,
      9,
    );
  });

  it("subtracts the initial outflow, whatever its sign, for the net present value", () => {
    const input = { discountRate: 10, terminalGrowth: 0, periods: periods.slice(0, 2) };
    const spent = computeCashFlowTimeline({ ...input, initialOutflow: 150 });
    const signed = computeCashFlowTimeline({ ...input, initialOutflow: -150 });
    expect(spent.pvOfTerminalValue).toBe(0);
    expect(spent.netPresentValue).toBeCloseTo(100 / 1.1 + 110 / 1.21 - 150, 9);
    expect(signed.netPresentValue).toBe(spent.netPresentValue);
    expect(spent.terminalShare).toBe(0);
  });

  it("has no terminal value, and so no total, when growth reaches the discount rate", () => {
    const timeline = computeCashFlowTimeline({
      discountRate: 3,
      terminalGrowth: 3,
      initialOutflow: 0,
      periods,
    });
    expect(timeline.bars[2].nominal).toBeNull();
    expect(timeline.pvOfTerminalValue).toBeNull();
    expect(timeline.totalPresentValue).toBeNull();
    expect(timeline.terminalShare).toBeNull();
    expect(timeline.pvOfCashFlows).toBeCloseTo(100 / 1.03 + 110 / Math.pow(1.03, 2), 9);
  });

  it("treats a terminal flag on any period but the last as an ordinary year", () => {
    const timeline = computeCashFlowTimeline({
      discountRate: 10,
      terminalGrowth: 2,
      initialOutflow: 0,
      periods: [
        { year: 1, label: "Y1", cashFlow: 100, isTerminal: true },
        { year: 2, label: "Y2", cashFlow: 100 },
      ],
    });
    expect(timeline.bars.map((bar) => bar.isTerminal)).toEqual([false, false]);
    expect(timeline.bars[0].nominal).toBe(100);
  });

  it("cannot discount at a rate of -100% or below", () => {
    const timeline = computeCashFlowTimeline({
      discountRate: -100,
      terminalGrowth: -200,
      initialOutflow: 0,
      periods: periods.slice(0, 2),
    });
    expect(timeline.bars.every((bar) => bar.presentValue === null)).toBe(true);
    expect(timeline.totalPresentValue).toBeNull();
  });
});

describe("computeCapitalStructureCurve", () => {
  const point = (debtRatio: number, wacc: number, firmValue: number, creditRating: string): CurvePoint => ({
    debtRatio,
    wacc,
    costOfEquity: wacc + 1,
    afterTaxCostOfDebt: wacc - 4,
    firmValue,
    creditRating,
  });
  const points = [
    point(40, 8.4, 1851.9, "BBB"),
    point(0, 8.5, 1818.2, "AAA"),
    point(30, 8.2, 1923.1, "A"),
    point(20, 8.23, 1913.9, "AA"),
  ];

  it("sorts the points and finds the lowest WACC", () => {
    const curve = computeCapitalStructureCurve({ points, currentDebtRatio: 0 });
    expect(curve.points.map((item) => item.debtRatio)).toEqual([0, 20, 30, 40]);
    expect(curve.optimal?.debtRatio).toBe(30);
    expect(curve.debtDomain).toEqual([0, 40]);
    expect(curve.valueDomain).toEqual([0, 1923.1]);
    expect(curve.rateDomain[0]).toBeCloseTo(4.2, 9);
    expect(curve.rateDomain[1]).toBeCloseTo(9.5, 9);
  });

  it("breaks a WACC tie toward the lower debt ratio", () => {
    const tied = [point(10, 8, 100, "AA"), point(20, 8, 100, "A")];
    expect(computeCapitalStructureCurve({ points: tied, currentDebtRatio: 0 }).optimal?.debtRatio).toBe(10);
  });

  it("reads the curve between points linearly, with the lower point's rating", () => {
    const reading = readCurveAt(computeCapitalStructureCurve({ points, currentDebtRatio: 0 }).points, 25);
    expect(reading?.wacc).toBeCloseTo((8.23 + 8.2) / 2, 9);
    expect(reading?.firmValue).toBeCloseTo((1913.9 + 1923.1) / 2, 9);
    expect(reading?.creditRating).toBe("AA");
    expect(readCurveAt(points, Number.NaN)).toBeNull();
    expect(readCurveAt([], 10)).toBeNull();
  });

  it("clamps a reading outside the points to the nearest end", () => {
    const sorted = computeCapitalStructureCurve({ points, currentDebtRatio: 0 }).points;
    expect(readCurveAt(sorted, -5)?.debtRatio).toBe(0);
    expect(readCurveAt(sorted, 90)?.creditRating).toBe("BBB");
  });

  it("measures moving from the current to the selected debt ratio", () => {
    const curve = computeCapitalStructureCurve({
      points,
      currentDebtRatio: 0,
      selectedDebtRatio: 30,
    });
    expect(curve.waccChange).toBeCloseTo(-0.3, 9);
    expect(curve.firmValueChange).toBeCloseTo(1923.1 - 1818.2, 9);
    expect(curve.ratingChanged).toBe(true);
    const unchanged = computeCapitalStructureCurve({ points, currentDebtRatio: 30 });
    expect(unchanged.waccChange).toBe(0);
    expect(unchanged.ratingChanged).toBe(false);
  });

  it("has nothing to read without points", () => {
    const curve = computeCapitalStructureCurve({ points: [], currentDebtRatio: 10 });
    expect(curve.optimal).toBeNull();
    expect(curve.current).toBeNull();
    expect(curve.waccChange).toBeNull();
    expect(curve.debtDomain).toEqual([0, 100]);
  });
});

describe("computeStatementBridge", () => {
  it("walks the running total and checks every subtotal and the total", () => {
    const bridge = computeStatementBridge([
      { id: "revenue", label: "Revenue", amount: 1000, kind: "start" },
      { id: "costs", label: "Costs", amount: 800, kind: "subtract" },
      { id: "ebit", label: "EBIT", amount: 200, kind: "subtotal" },
      { id: "da", label: "D&A", amount: 40, kind: "add" },
      { id: "fcff", label: "FCFF", amount: 240, kind: "total" },
    ]);
    expect(bridge.consistent).toBe(true);
    expect(bridge.total).toBe(240);
    expect(bridge.bars.map((bar) => [bar.from, bar.to])).toEqual([
      [0, 1000],
      [1000, 200],
      [0, 200],
      [200, 240],
      [0, 240],
    ]);
    expect(bridge.bars.map((bar) => bar.value)).toEqual([1000, -800, 200, 40, 240]);
    expect(bridge.domain).toEqual([0, 1000]);
  });

  it("ignores the sign of a move and tolerates rounding", () => {
    const bridge = computeStatementBridge([
      { id: "ni", label: "Net income", amount: 500, kind: "start" },
      { id: "capex", label: "CapEx", amount: -70, kind: "subtract" },
      { id: "fcfe", label: "FCFE", amount: 430 + BRIDGE_TOLERANCE_ABS, kind: "total" },
    ]);
    expect(bridge.bars[1].value).toBe(-70);
    expect(bridge.consistent).toBe(true);
  });

  it("flags a total that does not add up, and a non-finite amount", () => {
    const off = computeStatementBridge([
      { id: "a", label: "A", amount: 100, kind: "start" },
      { id: "b", label: "B", amount: 150, kind: "total" },
    ]);
    expect(off.consistent).toBe(false);
    expect(off.bars[1].consistent).toBe(false);
    const broken = computeStatementBridge([
      { id: "a", label: "A", amount: Number.NaN, kind: "start" },
    ]);
    expect(broken.consistent).toBe(false);
    expect(broken.total).toBeNull();
  });

  it("spans negative running totals on its value axis", () => {
    const bridge = computeStatementBridge([
      { id: "a", label: "A", amount: 100, kind: "start" },
      { id: "b", label: "B", amount: 250, kind: "subtract" },
      { id: "c", label: "C", amount: -150, kind: "total" },
    ]);
    expect(bridge.domain).toEqual([-150, 100]);
    expect(bridge.consistent).toBe(true);
  });
});
