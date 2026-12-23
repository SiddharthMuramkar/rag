// The valuation pages do their sums right here in the browser. tests/test_finance_parity.py checks these same answers
// against Python, so a number is the same wherever a learner meets it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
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
