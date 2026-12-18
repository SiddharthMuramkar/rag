import { computeCashFlowTimeline, evaluateWacc, type TimelinePeriodInput } from "./calculators";

export const WORKBOOK_URL = "https://pages.stern.nyu.edu/~adamodar/pc/fcffsimpleginzu.xlsx";
export const WORKBOOK_SHA256 = "d6ffb67d965dc22463e4d013636befab3da431e7fc608936a82612fa73198e72";

export interface ForecastAssumptions {
  growth: number;
  margin: number;
  depreciation: number;
  equipmentSpending: number;
  workingCapitalIncrease: number;
}

export interface GuidedValuationInputs {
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
  debtWeight: number;
  stableGrowth: number;
  excessCash: number;
  debt: number;
  sensitivity: number;
}

export const CLINIC_VALUATION_INPUTS: GuidedValuationInputs = {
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
  debtWeight: 40,
  stableGrowth: 3,
  excessCash: 60,
  debt: 200,
  sensitivity: 1,
};

export const OWN_VALUATION_INPUTS: GuidedValuationInputs = {
  ...CLINIC_VALUATION_INPUTS,
  revenue: 0,
  operatingExpenses: 0,
  unusualExpense: 0,
  depreciation: 0,
  equipmentSpending: 0,
  workingCapitalIncrease: 0,
  laterYears: [blankForecast(CLINIC_VALUATION_INPUTS.laterYears[0]), blankForecast(CLINIC_VALUATION_INPUTS.laterYears[1])],
  excessCash: 0,
  debt: 0,
};

function blankForecast({ growth, margin }: ForecastAssumptions): ForecastAssumptions {
  return { growth, margin, depreciation: 0, equipmentSpending: 0, workingCapitalIncrease: 0 };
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

export function evaluateGuidedValuation(inputs: GuidedValuationInputs) {
  const openingEbit = inputs.revenue - inputs.operatingExpenses - inputs.depreciation;
  const reportedEbit = openingEbit - inputs.unusualExpense;
  const firstEbit = inputs.includeUnusualExpense ? reportedEbit : openingEbit;
  const years = [forecastYear(inputs.revenue, firstEbit, inputs.taxRate, inputs)];
  for (const assumptions of inputs.laterYears) {
    const revenue = years[years.length - 1].revenue * (1 + assumptions.growth / 100);
    years.push(forecastYear(revenue, revenue * assumptions.margin / 100, inputs.taxRate, assumptions));
  }

  const equityRiskPremium = inputs.marketPremium + inputs.countryPremium;
  const preTaxCostOfDebt = inputs.riskFreeRate + inputs.debtSpread;
  const { wacc, costOfEquity, afterTaxCostOfDebt } = evaluateWacc({
    riskFreeRate: inputs.riskFreeRate,
    beta: inputs.beta,
    equityRiskPremium,
    preTaxCostOfDebt,
    taxRate: inputs.taxRate,
    debtRatio: inputs.debtWeight,
  });

  let issue: string | null = null;
  if (inputs.revenue <= 0) {
    issue = "Enter a positive annual revenue on Read the accounts to value the business.";
  } else if (inputs.excessCash < 0 || inputs.debt < 0) {
    issue = "Enter excess cash and debt as positive amounts or zero. The formula subtracts debt.";
  } else if (inputs.taxRate < 0 || inputs.taxRate > 100 || inputs.debtWeight < 0 || inputs.debtWeight > 100) {
    issue = "Enter a tax rate and target debt share between 0% and 100%.";
  } else if (inputs.laterYears.some(({ growth }) => growth <= -100) || inputs.stableGrowth <= -100) {
    issue = "Enter annual growth above −100%.";
  } else if (inputs.sensitivity <= 0) {
    issue = "Enter a positive change in discount rate for the comparison.";
  } else if (wacc === null || wacc <= -100 || wacc <= inputs.stableGrowth) {
    issue = "The discount rate (WACC) must be greater than the lasting growth rate. Recheck both assumptions.";
  }

  const periods: TimelinePeriodInput[] = years.map(({ fcff }, index) => ({
    year: index + 1,
    label: `Year ${index + 1}`,
    cashFlow: fcff,
  }));
  const last = periods[periods.length - 1];
  periods.push({ ...last, label: "Beyond the forecast", isTerminal: true });
  const scenarios = ([
    ["Higher discount rate", inputs.sensitivity],
    ["Base", 0],
    ["Lower discount rate", -inputs.sensitivity],
  ] as const).map(([label, shift]) => {
    const discountRate = wacc === null ? null : wacc + shift;
    const timeline = issue || discountRate === null ? null : computeCashFlowTimeline({
      discountRate,
      terminalGrowth: inputs.stableGrowth,
      initialOutflow: 0,
      periods,
    });
    const operatingValue = timeline?.totalPresentValue ?? null;
    const ownerValue = operatingValue === null ? null : operatingValue + inputs.excessCash - inputs.debt;
    return { label, discountRate, timeline, operatingValue, ownerValue };
  });
  const base = scenarios[1];
  if (issue === null && base.operatingValue === null) {
    issue = "These inputs are too large to value. Recheck the amounts and rates.";
  }
  return {
    years,
    reportedEbit,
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
const numberFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function guideNumber(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : numberFormatter.format(value);
}

export function buildValuationSummary(inputs: GuidedValuationInputs, result: GuidedValuation): string {
  const n = guideNumber;
  const { years, scenarios, base } = result;
  const pct = (value: number | null) => value === null ? "—" : `${n(value)}%`;
  const lines = [
    "Business valuation",
    `Educational estimate in thousands of ${inputs.currency || "your currency"}. All cash flows arrive at year end.`,
    "",
    "Forecast                         Year 1       Year 2       Year 3",
    ...([
      ["Revenue", "revenue"],
      ["Operating profit", "ebit"],
      ["Tax on operating profit", "taxes"],
      ["Depreciation and amortization", "depreciation"],
      ["Equipment spending", "equipmentSpending"],
      ["Working capital increase", "workingCapitalIncrease"],
      ["Cash flow before debt payments", "fcff"],
    ] as const).map(([label, key]) => [
      label.padEnd(32),
      ...years.map((year) => n(year[key]).padStart(12)),
    ].join(" ")),
    "",
    `Lasting growth ${pct(inputs.stableGrowth)}. Tax rate ${pct(inputs.taxRate)}.`,
    `Risk-free rate ${pct(inputs.riskFreeRate)}. Market premium ${pct(inputs.marketPremium)}.`,
    `Country premium ${pct(inputs.countryPremium)}. Exposure (beta) ${n(inputs.beta)}.`,
    `Borrowing spread ${pct(inputs.debtSpread)}. Financing from debt ${pct(inputs.debtWeight)}.`,
    `Excess cash ${n(inputs.excessCash)}. Debt ${n(inputs.debt)}.`,
    "",
    ...scenarios.map(({ label, discountRate, operatingValue, ownerValue }) =>
      `${label} at ${pct(discountRate)}. Operating value ${n(operatingValue)}. Owner value ${n(ownerValue)}.`
    ),
    `Base value from cash beyond Year 3 ${pct(base.timeline?.terminalShare ?? null)}.`,
    `Sensitivity changes the discount rate by ${n(inputs.sensitivity)} percentage points and holds cash flows fixed.`,
  ];
  if (result.issue) lines.push("", result.issue);
  return lines.join("\n");
}
