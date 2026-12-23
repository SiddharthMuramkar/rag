// The sums behind /value: three years of cash, what it's worth today at a yearly return, and what is left for the owners.
// Amounts are in thousands. Rates are in percent. The words are in copy/value.ts.

import { computeCashFlowTimeline, evaluateWacc, type TimelinePeriodInput } from "./calculators";
import { findCountry, STEADY } from "./countries";

export interface ForecastAssumptions {
  growth: number;
  margin: number;
  depreciation: number;
  equipmentSpending: number;
  workingCapitalIncrease: number;
}

/** Why there is no value to show. */
export type ValuationProblem = "sales" | "belowZero" | "tax" | "shrink" | "range" | "growth" | "tooBig";

export interface GuidedValuationInputs {
  /** Where the business is, as countries.ts names it. Empty until they say, and for the clinic. */
  country: string;
  currency: string;
  revenue: number;
  operatingExpenses: number;
  unusualExpense: number;
  includeUnusualExpense: boolean;
  depreciation: number;
  equipmentSpending: number;
  workingCapitalIncrease: number;
  taxRate: number;
  laterYears: [ForecastAssumptions, ForecastAssumptions];
  riskFreeRate: number;
  marketPremium: number;
  countryPremium: number;
  beta: number;
  debtSpread: number;
  stableGrowth: number;
  excessCash: number;
  debt: number;
  sensitivity: number;
}

export const CLINIC_VALUATION_INPUTS: GuidedValuationInputs = {
  country: "",
  currency: "USD",
  revenue: 600,
  operatingExpenses: 428,
  unusualExpense: 15,
  includeUnusualExpense: false,
  depreciation: 12,
  equipmentSpending: 32,
  workingCapitalIncrease: 10,
  taxRate: 25,
  laterYears: [
    { growth: 5, margin: (168 / 630) * 100, depreciation: 13, equipmentSpending: 33, workingCapitalIncrease: 10 },
    { growth: (30 / 630) * 100, margin: (176 / 660) * 100, depreciation: 14, equipmentSpending: 34, workingCapitalIncrease: 10 },
  ],
  riskFreeRate: 4,
  marketPremium: 5,
  countryPremium: 0,
  beta: 1.6,
  debtSpread: 2,
  stableGrowth: 3,
  excessCash: 60,
  debt: 200,
  sensitivity: 1,
};

/** Where their numbers start: the usual ones for the country, and nothing about the business itself. */
export const OWN_VALUATION_INPUTS: GuidedValuationInputs = {
  ...CLINIC_VALUATION_INPUTS,
  revenue: 0,
  operatingExpenses: 0,
  unusualExpense: 0,
  depreciation: 0,
  equipmentSpending: 0,
  workingCapitalIncrease: 0,
  excessCash: 0,
  debt: 0,
  marketPremium: STEADY.extra,
  ...usualIn(""),
  laterYears: [blankForecast(CLINIC_VALUATION_INPUTS.laterYears[0]), blankForecast(CLINIC_VALUATION_INPUTS.laterYears[1])],
};

function blankForecast({ margin }: ForecastAssumptions): ForecastAssumptions {
  return { growth: usualIn("").stableGrowth, margin, depreciation: 0, equipmentSpending: 0, workingCapitalIncrease: 0 };
}

/**
 * What's usual in a country, or in America when we don't know it. Growth starts out as rising prices alone. For a loan,
 * lenders worry about the country too, though they add only about two thirds of what owners do.
 */
function usualIn(country: string) {
  const { currency, tax, safe, extra, inflation } = findCountry(country) ?? STEADY.place;
  return { currency, taxRate: tax, riskFreeRate: safe, countryPremium: extra, debtSpread: 2 + extra / 1.52, stableGrowth: inflation };
}

/** What a new loan usually costs a small business there. */
export const usualLoan = (country: string): number => { const { riskFreeRate, debtSpread } = usualIn(country); return riskFreeRate + debtSpread; };

/** The same business somewhere else. Numbers they've changed themselves stay as they are. */
export function movedTo(country: string, b: GuidedValuationInputs): GuidedValuationInputs {
  const [was, now] = [usualIn(b.country), usualIn(country)];
  const next = { ...b, country, laterYears: b.laterYears.map((y) => (y.growth === was.stableGrowth ? { ...y, growth: now.stableGrowth } : y)) as GuidedValuationInputs["laterYears"] };
  for (const key of Object.keys(now) as Array<keyof typeof now>) if (b[key] === was[key]) Object.assign(next, { [key]: now[key] });
  return next;
}

function forecastYear(
  revenue: number,
  ebit: number,
  taxRate: number,
  inputs: Pick<ForecastAssumptions, "depreciation" | "equipmentSpending" | "workingCapitalIncrease">,
) {
  const { depreciation, equipmentSpending, workingCapitalIncrease } = inputs;
  const taxes = Math.max(ebit, 0) * taxRate / 100;
  const netReinvestment = equipmentSpending - depreciation + workingCapitalIncrease;
  return {
    depreciation,
    equipmentSpending,
    workingCapitalIncrease,
    revenue,
    ebit,
    ebitda: ebit + depreciation,
    taxes,
    netReinvestment,
    fcff: ebit - taxes - netReinvestment,
  };
}

/** Past half, lenders start to carry the risk that was the owners', and borrowing more stops making the mix cheaper. */
const CHEAPEST_MIX = 50;

/**
 * How much of what the business is worth belongs to lenders, in percent. The more that is, the less everyone together
 * wants back, and the more it's worth. So we look for the share at which the two agree.
 */
function lentShare(debt: number, worthAt: (share: number) => number | null): number {
  if (!(debt > 0)) return 0;
  // No answer means it grows faster than people want back, so it's worth more than any debt.
  const covers = (share: number): boolean => { const worth = worthAt(share); return worth === null || (worth * share) / 100 >= debt; };
  if (!covers(100)) return 100;
  let [low, high] = [0, 100];
  for (let i = 0; i < 50; i += 1) {
    const middle = (low + high) / 2;
    if (covers(middle)) high = middle; else low = middle;
  }
  return high;
}

export function evaluateGuidedValuation(inputs: GuidedValuationInputs) {
  const openingEbit = inputs.revenue - inputs.operatingExpenses - inputs.depreciation;
  const reportedEbit = openingEbit - inputs.unusualExpense;
  const firstEbit = inputs.includeUnusualExpense ? reportedEbit : openingEbit;
  const years = [forecastYear(inputs.revenue, firstEbit, inputs.taxRate, inputs)];
  for (const assumptions of inputs.laterYears) {
    const revenue = years[years.length - 1].revenue * (1 + assumptions.growth / 100);
    years.push(forecastYear(revenue, revenue * assumptions.margin / 100, inputs.taxRate, assumptions));
  }

  const periods: TimelinePeriodInput[] = years.map(({ fcff }, index) => ({ year: index + 1, label: "", cashFlow: fcff }));
  periods.push({ ...periods[periods.length - 1], isTerminal: true });
  const worthAt = (discountRate: number) => computeCashFlowTimeline({ discountRate, terminalGrowth: inputs.stableGrowth, initialOutflow: 0, periods });

  const equityRiskPremium = inputs.marketPremium + inputs.countryPremium;
  const preTaxCostOfDebt = inputs.riskFreeRate + inputs.debtSpread;
  const wantedAt = (share: number) => evaluateWacc({ riskFreeRate: inputs.riskFreeRate, beta: inputs.beta, equityRiskPremium, preTaxCostOfDebt, taxRate: inputs.taxRate, debtRatio: Math.min(share, CHEAPEST_MIX) });
  const borrowed = lentShare(inputs.debt, (share) => {
    const { wacc: rate } = wantedAt(share);
    return rate === null ? null : worthAt(rate).totalPresentValue;
  });
  const { wacc, costOfEquity, afterTaxCostOfDebt } = wantedAt(borrowed);

  let issue: ValuationProblem | null = null;
  if (inputs.revenue <= 0) {
    issue = "sales";
  } else if (inputs.excessCash < 0 || inputs.debt < 0) {
    issue = "belowZero";
  } else if (inputs.taxRate < 0 || inputs.taxRate > 100) {
    issue = "tax";
  } else if (inputs.laterYears.some(({ growth }) => growth <= -100) || inputs.stableGrowth <= -100) {
    issue = "shrink";
  } else if (inputs.sensitivity <= 0) {
    issue = "range";
  } else if (wacc === null || wacc <= -100 || wacc <= inputs.stableGrowth) {
    issue = "growth";
  }

  // People want a little more, what the inputs say, and a little less.
  const scenarios = [inputs.sensitivity, 0, -inputs.sensitivity].map((shift) => {
    const discountRate = wacc === null ? null : wacc + shift;
    const timeline = issue || discountRate === null ? null : worthAt(discountRate);
    const operatingValue = timeline?.totalPresentValue ?? null;
    const ownerValue = operatingValue === null ? null : operatingValue + inputs.excessCash - inputs.debt;
    return { discountRate, timeline, operatingValue, ownerValue };
  });
  const base = scenarios[1];
  if (issue === null && base.operatingValue === null) {
    issue = "tooBig";
  }
  return {
    years,
    reportedEbit,
    borrowed,
    wacc,
    afterTaxCostOfDebt,
    costOfEquity,
    preTaxCostOfDebt,
    equityRiskPremium,
    issue,
    scenarios,
    base,
  };
}

export type GuidedValuation = ReturnType<typeof evaluateGuidedValuation>;
