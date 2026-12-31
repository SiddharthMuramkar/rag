// The valuation pages do their sums right here in the browser. tests/test_finance_parity.py checks these same answers
// against Python, so a number is the same wherever a learner meets it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  accountingIdentity,
  capitalStructureWeights,
  cashFlowIdentity,
  effectiveTaxRate,
  equityRollforward,
  freeCashFlow,
  goodwillValue,
  grossMargin,
  interestCoverage,
  nonCashWorkingCapital,
  operatingIncomeEbit,
  operatingMargin,
  roeReturnOnEquity,
  roicAfterTax,
  sbcAdjustedFcf,
  straightLineDepreciation,
} from "./basics";
import { computeCashFlowTimeline, evaluateWacc } from "./calculators";
import { findCountryBenchmark, findIndustryBenchmark } from "./damodaranData";
import { computeGuidedWacc } from "./fcffValuator";
import { ALMARAI_BASELINE_INPUTS } from "./startingCompanies";

type Case<Numbers extends string> = Record<Numbers, number>;
type Golden = {
  cost_of_capital: Case<"safe_rate" | "beta" | "premium" | "loan_rate" | "tax_rate" | "debt_share" | "owners_want" | "lenders_cost" | "both_cost">[];
  cash_today: (Case<"rate" | "growth" | "these_years" | "every_year_after"> & { cash: number[] })[];
  company_loans: Case<"borrowed" | "interest" | "years" | "loan_rate" | "shares" | "share_price" | "tax_rate" | "safe_rate" | "beta_without_debt" | "premium" | "loans_today" | "owners_want" | "both_cost">[];
};
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
const golden = read<Golden>("../../../../tests/fixtures/finance_golden.json");

describe("the browser and Python give the same answers", () => {
  it.each(golden.cost_of_capital)("what money costs a business: $both_cost%", (c) => {
    const mine = evaluateWacc({
      riskFreeRate: c.safe_rate,
      beta: c.beta,
      equityRiskPremium: c.premium,
      preTaxCostOfDebt: c.loan_rate,
      taxRate: c.tax_rate,
      debtRatio: c.debt_share,
    });
    expect(mine.costOfEquity).toBeCloseTo(c.owners_want, 4);
    expect(mine.afterTaxCostOfDebt).toBeCloseTo(c.lenders_cost, 4);
    expect(mine.wacc).toBeCloseTo(c.both_cost, 4);
  });

  it.each(golden.cash_today)("what future cash is worth today: $these_years, and $every_year_after for every year after", (c) => {
    const years = c.cash.map((cashFlow, i) => ({ year: i + 1, label: "", cashFlow }));
    const mine = computeCashFlowTimeline({
      discountRate: c.rate,
      terminalGrowth: c.growth,
      initialOutflow: 0,
      periods: [...years, { ...years[years.length - 1], isTerminal: true }],
    });
    expect(mine.pvOfCashFlows).toBeCloseTo(c.these_years, 2);
    expect(mine.pvOfTerminalValue).toBeCloseTo(c.every_year_after, 2);
  });

  it.each(golden.company_loans)("what a company's loans are worth: $loans_today, so its money costs $both_cost%", (c) => {
    const mine = computeGuidedWacc(
      {
        ...ALMARAI_BASELINE_INPUTS,
        bookDebt: c.borrowed,
        interestExpense: c.interest,
        sharesOutstanding: c.shares,
        currentStockPrice: c.share_price,
        marginalTaxRate: c.tax_rate / 100,
        riskFreeRate: c.safe_rate / 100,
        guidedWacc: {
          ...ALMARAI_BASELINE_INPUTS.guidedWacc,
          debtMaturityYears: c.years,
          debtPricingMode: "direct",
          directPreTaxCostOfDebt: c.loan_rate / 100,
          useCustomBeta: true,
          customUnleveredBeta: c.beta_without_debt,
        },
      },
      { ...findCountryBenchmark("United States"), erp: c.premium / 100 },
      findIndustryBenchmark("Food Processing"),
    );
    expect(mine.marketValueDebt).toBeCloseTo(c.loans_today, 2);
    expect(mine.costOfEquity * 100).toBeCloseTo(c.owners_want, 3);
    expect(mine.wacc * 100).toBeCloseTo(c.both_cost, 3);
  });
});

describe("Class 1 basics formulas match core/finance/basics.py 1:1", () => {
  it("matches every deterministic vector and null/non-finite guard across all 16 basics functions", () => {
    expect(accountingIdentity({ liabilities: 60_000, equity: 40_000 })).toBe(100_000);
    expect(accountingIdentity({ liabilities: 120.5, equity: -20.5 })).toBe(100);

    expect(
      equityRollforward({
        beginningEquity: 500,
        netIncome: 120,
        dividends: 30,
        buybacks: 40,
        newStock: 15,
      }),
    ).toBe(565);
    expect(equityRollforward({ beginningEquity: 100, netIncome: -25 })).toBe(75);

    expect(straightLineDepreciation({ assetCost: 15_000, salvageValue: 3_000, usefulLifeYears: 5 })).toBe(2_400);
    expect(straightLineDepreciation({ assetCost: 15_000, usefulLifeYears: 5 })).toBe(3_000);
    expect(straightLineDepreciation({ assetCost: 15_000, usefulLifeYears: 0 })).toBeNull();
    expect(straightLineDepreciation({ assetCost: 15_000, usefulLifeYears: -3 })).toBeNull();

    expect(operatingIncomeEbit({ revenue: 303_200, cogs: 264_400, operatingExpenses: 27_100 })).toBe(11_700);

    expect(grossMargin({ revenue: 303_200, cogs: 264_400 })).toBeCloseTo(38_800 / 303_200, 12);
    expect(grossMargin({ revenue: 0, cogs: 10 })).toBeNull();

    expect(goodwillValue({ purchasePrice: 320_000, fairValueNetAssets: 200_000 })).toBe(120_000);
    expect(goodwillValue({ purchasePrice: 150_000, fairValueNetAssets: 200_000 })).toBe(0);

    expect(cashFlowIdentity({ cfo: 182_900, cfi: -115_900, cff: -54_000 })).toBe(13_000);

    expect(
      nonCashWorkingCapital({
        currentAssets: 100,
        cash: 20,
        currentLiabilities: 70,
        shortTermInvestments: 10,
        shortTermDebt: 15,
        currentLeases: 5,
      }),
    ).toBe(20);
    expect(nonCashWorkingCapital({ currentAssets: 100, cash: 25, currentLiabilities: 85 })).toBe(-10);

    expect(freeCashFlow({ operatingCashFlow: 182_900, capex: 115_900 })).toBe(67_000);
    expect(sbcAdjustedFcf({ operatingCashFlow: 182_900, capex: 115_900, stockBasedComp: 12_400 })).toBe(54_600);

    expect(effectiveTaxRate({ incomeTaxExpense: 21_300, pretaxIncome: 141_400 })).toBeCloseTo(21_300 / 141_400, 12);
    expect(effectiveTaxRate({ incomeTaxExpense: 5, pretaxIncome: 0 })).toBeNull();

    expect(operatingMargin({ ebit: 11_700, revenue: 303_200 })).toBeCloseTo(11_700 / 303_200, 12);
    expect(operatingMargin({ ebit: 10, revenue: 0 })).toBeNull();

    expect(
      roicAfterTax({
        ebit: 11_700,
        taxRate: 0.25,
        bookEquity: 28_000,
        totalDebt: 10_000,
        cash: 11_000,
        shortTermInvestments: 2_000,
      }),
    ).toBeCloseTo(0.351, 12);
    expect(roicAfterTax({ ebit: 500, taxRate: 0.2, bookEquity: 1_000, totalDebt: 500, cash: 500 })).toBeCloseTo(0.4, 12);
    expect(roicAfterTax({ ebit: 500, taxRate: 0.2, bookEquity: 500, totalDebt: 500, cash: 1_000 })).toBeNull();

    expect(interestCoverage({ ebit: 690, interestExpense: 100 })).toBeCloseTo(6.9, 12);
    expect(
      interestCoverage({
        ebit: 690,
        interestExpense: 100,
        capitalizedInterest: 10,
        imputedLeaseInterest: 20,
      }),
    ).toBeCloseTo(710 / 130, 12);
    expect(interestCoverage({ ebit: 690, interestExpense: 0 })).toBeNull();

    expect(roeReturnOnEquity({ netIncome: 7_200, bookEquity: 28_000 })).toBeCloseTo(7_200 / 28_000, 12);
    expect(roeReturnOnEquity({ netIncome: 100, bookEquity: 0 })).toBeNull();

    expect(capitalStructureWeights({ debt: 15_000, equity: 85_000 })).toEqual({ debtWeight: 0.15, equityWeight: 0.85 });
    expect(capitalStructureWeights({ debt: -10, equity: 100 })).toBeNull();
    expect(capitalStructureWeights({ debt: 10, equity: -1 })).toBeNull();
    expect(capitalStructureWeights({ debt: 0, equity: 0 })).toBeNull();

    expect(() => accountingIdentity({ liabilities: Number.NaN, equity: 10 })).toThrow(RangeError);
    expect(() => freeCashFlow({ operatingCashFlow: Number.POSITIVE_INFINITY, capex: 10 })).toThrow(RangeError);
  });
});
