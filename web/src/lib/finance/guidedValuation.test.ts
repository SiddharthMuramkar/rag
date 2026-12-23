import { describe, expect, it } from "vitest";
import { CLINIC_VALUATION_INPUTS, evaluateGuidedValuation, movedTo, OWN_VALUATION_INPUTS, type GuidedValuationInputs } from "./guidedValuation";

const clinicWith = (change: Partial<GuidedValuationInputs>) => evaluateGuidedValuation({ ...CLINIC_VALUATION_INPUTS, ...change });

describe("what a business is worth", () => {
  it("works the clinic through three years, the return people want, and what's left for its owners", () => {
    const result = clinicWith({});
    expect(result.issue).toBeNull();
    expect(result.reportedEbit).toBe(145);
    expect(result.years.map(({ ebit }) => ebit)).toEqual([160, 168, 176]);
    expect(result.years.map(({ fcff }) => fcff)).toEqual([90, 96, 102]);
    expect(result.costOfEquity).toBe(12);
    expect(result.preTaxCostOfDebt).toBe(6);
    expect(result.afterTaxCostOfDebt).toBe(4.5);
    expect(result.wacc).toBeCloseTo(10.78, 2);
    // The more people want back, the less it's worth to them today.
    expect(result.scenarios.map(({ operatingValue }) => Math.round(operatingValue!))).toEqual([1087, 1228, 1410]);
    expect(result.base.timeline?.terminalShare).toBeCloseTo(80.92, 1);
    expect(result.base.ownerValue).toBeCloseTo(1228.05 + 60 - 200, 0);
  });

  it.each([1, 200, 900, 1500])("counts a loan of %i thousand as its share of what the business is worth", (debt) => {
    const { borrowed, base } = clinicWith({ debt });
    expect(borrowed / 100).toBeCloseTo(debt / base.operatingValue!, 6);
  });

  it("gives lenders nothing when it owes nothing, and everything when it owes more than it's worth", () => {
    expect(clinicWith({ debt: 0 })).toMatchObject({ borrowed: 0, wacc: 12 });
    const { borrowed, wacc, scenarios } = clinicWith({ debt: 9000 });
    // Half lent is as cheap as the mix gets, so a pile of debt never makes a business look better.
    expect([borrowed, wacc]).toEqual([100, 8.25]);
    expect(scenarios.every(({ ownerValue }) => ownerValue! < 0)).toBe(true);
  });

  it("counts a cost that comes back every year, and wants more for a riskier country", () => {
    const result = clinicWith({ includeUnusualExpense: true, countryPremium: 2 });
    expect(result.years[0].ebit).toBe(145);
    expect(result.years[0].fcff).toBe(78.75);
    expect(result.wacc).toBeGreaterThan(clinicWith({}).wacc! + 2);
  });

  it("has no answer once growth forever catches up with what people want back", () => {
    const none = clinicWith({ stableGrowth: 12 });
    expect(none.issue).toBe("growth");
    expect(none.scenarios.every(({ operatingValue }) => operatingValue === null)).toBe(true);

    // At one point less, growth has caught up. At the return itself, it hasn't.
    const some = clinicWith({ stableGrowth: 11.5 });
    expect(some.issue).toBeNull();
    expect(some.base.operatingValue).not.toBeNull();
    expect(some.scenarios[2].operatingValue).toBeNull();
  });

  it.each<[string, Partial<GuidedValuationInputs>]>([
    ["sales", OWN_VALUATION_INPUTS],
    ["belowZero", { debt: -1 }],
    ["tax", { taxRate: 110 }],
    ["tax", { taxRate: -5 }],
    ["shrink", { laterYears: [{ ...CLINIC_VALUATION_INPUTS.laterYears[0], growth: -100 }, CLINIC_VALUATION_INPUTS.laterYears[1]] }],
    ["range", { sensitivity: 0 }],
    ["tooBig", { revenue: Number.MAX_VALUE, laterYears: [{ ...CLINIC_VALUATION_INPUTS.laterYears[0], growth: 500 }, CLINIC_VALUATION_INPUTS.laterYears[1]] }],
  ])("says what stands in the way: %s", (problem, change) => {
    const result = clinicWith(change);
    expect(result.issue).toBe(problem);
    expect(result.base.ownerValue).toBeNull();
  });
});

describe("the same business in another country", () => {
  const own = { ...OWN_VALUATION_INPUTS, revenue: 900, beta: 1.2 };

  it("takes on what's usual there", () => {
    const india = movedTo("India", own);
    expect(india).toMatchObject({ country: "India", currency: "INR", taxRate: 30, countryPremium: 2.85, stableGrowth: 4, revenue: 900, beta: 1.2 });
    expect(india.riskFreeRate).toBeCloseTo(5.71);
    expect(india.riskFreeRate + india.debtSpread).toBeCloseTo(9.585, 2);
    expect(india.laterYears.map((y) => y.growth)).toEqual([4, 4]);
    expect(movedTo("India", movedTo("Kenya", own))).toEqual(india);
    expect(movedTo("elsewhere", india)).toEqual({ ...own, country: "elsewhere" });
  });

  it("leaves alone what they've changed themselves", () => {
    const india = movedTo("India", own);
    const theirs = { ...india, taxRate: 22, laterYears: [{ ...india.laterYears[0], growth: 11 }, india.laterYears[1]] as GuidedValuationInputs["laterYears"] };
    const moved = movedTo("United Kingdom", theirs);
    expect(moved).toMatchObject({ currency: "GBP", taxRate: 22 });
    expect(moved.laterYears.map((y) => y.growth)).toEqual([11, 2.1]);
  });
});
