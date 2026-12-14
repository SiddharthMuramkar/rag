// Pure TypeScript 10-year 2-stage FCFF valuation engine implementing Prof. Aswath Damodaran's
// fcffsimpleginzu.xlsx model: DCF projections, Guided WACC Builder, dilution-adjusted Black-Scholes
// employee option valuation, 6-step diagnostics, 2D sensitivity grids, and CSV export.

import {
  CREDIT_RATING_SPREADS,
  findCountryBenchmark,
  findIndustryBenchmark,
  lookupSyntheticRating,
  MATURE_MARKET_ERP,
  type CountryBenchmark,
  type IndustryBenchmark,
  type QuartileTriple,
} from "./damodaranData";

export type BenchmarkRegion = "global" | "us";
export type WaccMode = "direct" | "guided";
export type DebtPricingMode = "synthetic" | "rating" | "direct";
export type SyntheticFirmType = "large" | "small";
export type ReinvestmentLag = 0 | 1 | 2 | 3;
export type DistressTieTo = "book" | "fair";
export type SensitivityPair = "wacc_margin" | "growth_margin";

export interface GuidedWaccInputs {
  readonly debtMaturityYears: number;
  readonly debtPricingMode: DebtPricingMode;
  readonly firmSizeForSynthetic: SyntheticFirmType;
  readonly bondRating: string;
  readonly directPreTaxCostOfDebt: number;
  readonly useCustomBeta: boolean;
  readonly customUnleveredBeta: number;
}

export interface AdvancedOverrides {
  readonly overrideTerminalWacc: boolean;
  readonly terminalWacc: number;
  readonly overrideTerminalRoic: boolean;
  readonly terminalRoic: number;
  readonly overrideTerminalGrowth: boolean;
  readonly terminalGrowth: number;
  readonly overrideTerminalRiskFreeRate: boolean;
  readonly terminalRiskFreeRate: number;
  readonly keepEffectiveTaxRate: boolean;
  readonly overrideNol: boolean;
  readonly initialNol: number;
  readonly reinvestmentLag: ReinvestmentLag;
  readonly failureProbability: number;
  readonly distressProceedsTieTo: DistressTieTo;
  readonly distressProceedsPct: number;
  readonly hasEmployeeOptions: boolean;
  readonly optionsCount: number;
  readonly optionsStrikePrice: number;
  readonly optionsMaturityYears: number;
  readonly optionsVolatility: number;
  readonly optionsDividendYield: number;
}

export interface FcffInputs {
  readonly companyName: string;
  readonly currencySymbol: string;
  readonly unitScale: string;
  readonly country: string;
  readonly industry: string;
  readonly benchmarkRegion: BenchmarkRegion;

  // Base-year financials (in unitScale)
  readonly revenues: number;
  readonly ebit: number;
  readonly interestExpense: number;
  readonly bookEquity: number;
  readonly bookDebt: number;
  readonly cash: number;
  readonly crossHoldings: number;
  readonly minorityInterests: number;
  readonly sharesOutstanding: number;
  readonly currentStockPrice: number;
  readonly effectiveTaxRate: number;
  readonly marginalTaxRate: number;

  // Core 4 value drivers
  readonly nextYearGrowth: number;
  readonly cagr2To5: number;
  readonly nextYearMargin: number;
  readonly targetMargin: number;
  readonly convergenceYear: number;
  readonly salesToCapital1To5: number;
  readonly salesToCapital6To10: number;
  readonly riskFreeRate: number;
  readonly waccMode: WaccMode;
  readonly directInitialWacc: number;

  readonly guidedWacc: GuidedWaccInputs;
  readonly overrides: AdvancedOverrides;
}

export interface GuidedWaccResult {
  readonly unleveredBeta: number;
  readonly leveredBeta: number;
  readonly marketValueEquity: number;
  readonly marketValueDebt: number;
  readonly debtToEquity: number;
  readonly equityWeight: number;
  readonly debtWeight: number;
  readonly equityRiskPremium: number;
  readonly countryDefaultSpread: number;
  readonly interestCoverage: number | null;
  readonly resolvedRating: string;
  readonly companyDefaultSpread: number;
  readonly costOfEquity: number;
  readonly preTaxCostOfDebt: number;
  readonly afterTaxCostOfDebt: number;
  readonly wacc: number;
}

export interface OptionValuationResult {
  readonly adjustedStockPrice: number;
  readonly valuePerOption: number;
  readonly totalOptionValue: number;
  readonly d1: number;
  readonly d2: number;
}

export interface ProjectionYear {
  readonly year: number; // 1..10, 11 for Terminal
  readonly label: string;
  readonly isTerminal: boolean;
  readonly revenueGrowth: number;
  readonly revenues: number;
  readonly operatingMargin: number;
  readonly ebit: number;
  readonly taxRate: number;
  readonly nolRemaining: number;
  readonly ebitAfterTax: number;
  readonly reinvestment: number;
  readonly fcff: number;
  readonly costOfCapital: number;
  readonly cumDiscountFactor: number;
  readonly pvFcff: number;
  readonly investedCapital: number;
  readonly roic: number;
}

export interface QuartileComparison {
  readonly id: "revGrowth" | "operatingMargin" | "salesToCapital" | "wacc";
  readonly label: string;
  readonly format: "percent" | "ratio";
  readonly companyValue: number;
  readonly quartiles: QuartileTriple;
  readonly industryAverage: number;
  readonly band: "below_q1" | "q1_to_median" | "median_to_q3" | "above_q3";
}

export interface DiagnosticFlag {
  readonly severity: "info" | "caution" | "danger";
  readonly title: string;
  readonly detail: string;
}

export interface FcffDiagnostics {
  readonly pvTenYearEbitAfterTax: number;
  readonly pvTenYearReinvestment: number;
  readonly reinvestmentDragPct: number;
  readonly marginalRoic1To10: number | null;
  readonly compoundedWacc10Yr: number;
  readonly terminalShareOfOperatingValue: number;
  readonly comparisons: readonly QuartileComparison[];
  readonly flags: readonly DiagnosticFlag[];
}

export interface FcffOutput {
  readonly country: CountryBenchmark;
  readonly industry: IndustryBenchmark;
  readonly guidedWacc: GuidedWaccResult;
  readonly initialWacc: number;
  readonly terminalWacc: number;
  readonly terminalGrowth: number;
  readonly terminalRoic: number;
  readonly terminalSpreadValid: boolean;
  readonly baseInvestedCapital: number;
  readonly baseEbitAfterTax: number;
  readonly baseRoic: number;
  readonly baseOperatingMargin: number;
  readonly projections: readonly ProjectionYear[]; // Y1..Y10
  readonly terminalYear: ProjectionYear; // Terminal steady state
  readonly pvTenYearFcff: number;
  readonly terminalValue: number;
  readonly pvTerminalValue: number;
  readonly sumOfPv: number;
  readonly failureProbability: number;
  readonly distressProceeds: number;
  readonly valueOfOperatingAssets: number;
  readonly valueOfEquity: number;
  readonly options: OptionValuationResult;
  readonly valueOfCommonEquity: number;
  readonly estimatedValuePerShare: number;
  readonly priceAsPctOfValue: number | null;
  readonly upsidePct: number | null;
  readonly verdict: "undervalued" | "fair" | "overvalued" | "no_price" | "invalid";
  readonly diagnostics: FcffDiagnostics;
}

export interface SensitivityGrid {
  readonly pair: SensitivityPair;
  readonly rowAxisLabel: string;
  readonly colAxisLabel: string;
  readonly rowValues: readonly number[];
  readonly colValues: readonly number[];
  readonly baseRowIdx: number;
  readonly baseColIdx: number;
  readonly cells: readonly (readonly (number | null)[])[];
}

export interface ValuatorPreset {
  readonly id: string;
  readonly name: string;
  readonly tag: string;
  readonly summary: string;
  readonly inputs: FcffInputs;
}

const DEFAULT_OVERRIDES: AdvancedOverrides = {
  overrideTerminalWacc: false,
  terminalWacc: 0.0881,
  overrideTerminalRoic: false,
  terminalRoic: 0.0881,
  overrideTerminalGrowth: false,
  terminalGrowth: 0.0458,
  overrideTerminalRiskFreeRate: false,
  terminalRiskFreeRate: 0.0458,
  keepEffectiveTaxRate: false,
  overrideNol: false,
  initialNol: 0,
  reinvestmentLag: 1,
  failureProbability: 0,
  distressProceedsTieTo: "book",
  distressProceedsPct: 0.5,
  hasEmployeeOptions: false,
  optionsCount: 0,
  optionsStrikePrice: 0,
  optionsMaturityYears: 5,
  optionsVolatility: 0.4,
  optionsDividendYield: 0,
};

/** Exact workbook baseline from fcffsimpleginzu.xlsx (Almarai, Jan 2026). */
export const ALMARAI_BASELINE_INPUTS: FcffInputs = {
  companyName: "Almarai",
  currencySymbol: "SAR ",
  unitScale: "Millions",
  country: "Saudi Arabia",
  industry: "Food Processing",
  benchmarkRegion: "global",
  revenues: 21765.4,
  ebit: 3060.9,
  interestExpense: 493.4,
  bookEquity: 10667.8,
  bookDebt: 45063,
  cash: 19000,
  crossHoldings: 21119,
  minorityInterests: 1558,
  sharesOutstanding: 4315,
  currentStockPrice: 72.28,
  effectiveTaxRate: 0.175,
  marginalTaxRate: 0.25,
  nextYearGrowth: 0.05,
  cagr2To5: 0.05,
  nextYearMargin: 3060.9 / 21765.4,
  targetMargin: 3060.9 / 21765.4,
  convergenceYear: 5,
  salesToCapital1To5: 1.7085376710318929,
  salesToCapital6To10: 1.7085376710318929,
  riskFreeRate: 0.0458,
  waccMode: "direct",
  directInitialWacc: 0.0705501574064654,
  guidedWacc: {
    debtMaturityYears: 5,
    debtPricingMode: "synthetic",
    firmSizeForSynthetic: "large",
    bondRating: "A1/A+",
    directPreTaxCostOfDebt: 0.05865,
    useCustomBeta: false,
    customUnleveredBeta: 0.560225,
  },
  overrides: DEFAULT_OVERRIDES,
};

export const VALUATOR_PRESETS: readonly ValuatorPreset[] = [
  {
    id: "almarai",
    name: "Almarai",
    tag: "Workbook Default",
    summary: "Exact Jan 2026 fcffsimpleginzu.xlsx baseline (Food Processing, Saudi Arabia).",
    inputs: ALMARAI_BASELINE_INPUTS,
  },
  {
    id: "cloud-saas",
    name: "Cloud Software",
    tag: "High Growth",
    summary: "Asset-light US software business scaling from 12% to 28% operating margin.",
    inputs: {
      companyName: "Northstar Cloud",
      currencySymbol: "$",
      unitScale: "Millions",
      country: "United States",
      industry: "Software (System & Application)",
      benchmarkRegion: "us",
      revenues: 4200,
      ebit: 504,
      interestExpense: 42,
      bookEquity: 2400,
      bookDebt: 950,
      cash: 1850,
      crossHoldings: 0,
      minorityInterests: 0,
      sharesOutstanding: 280,
      currentStockPrice: 118,
      effectiveTaxRate: 0.14,
      marginalTaxRate: 0.25,
      nextYearGrowth: 0.24,
      cagr2To5: 0.2,
      nextYearMargin: 0.14,
      targetMargin: 0.28,
      convergenceYear: 6,
      salesToCapital1To5: 2.4,
      salesToCapital6To10: 2.1,
      riskFreeRate: 0.043,
      waccMode: "guided",
      directInitialWacc: 0.095,
      guidedWacc: {
        debtMaturityYears: 6,
        debtPricingMode: "synthetic",
        firmSizeForSynthetic: "large",
        bondRating: "Aa2/AA",
        directPreTaxCostOfDebt: 0.052,
        useCustomBeta: false,
        customUnleveredBeta: 1.24,
      },
      overrides: {
        ...DEFAULT_OVERRIDES,
        hasEmployeeOptions: true,
        optionsCount: 11.5,
        optionsStrikePrice: 54,
        optionsMaturityYears: 5.5,
        optionsVolatility: 0.42,
      },
    },
  },
  {
    id: "consumer-staples",
    name: "Mature Consumer",
    tag: "Steady Compounder",
    summary: "Low-beta US branded staples firm with stable margins and modest reinvestment.",
    inputs: {
      companyName: "Harbor Household",
      currencySymbol: "$",
      unitScale: "Millions",
      country: "United States",
      industry: "Household Products",
      benchmarkRegion: "us",
      revenues: 18400,
      ebit: 3496,
      interestExpense: 310,
      bookEquity: 8900,
      bookDebt: 7200,
      cash: 2600,
      crossHoldings: 450,
      minorityInterests: 120,
      sharesOutstanding: 410,
      currentStockPrice: 92,
      effectiveTaxRate: 0.21,
      marginalTaxRate: 0.25,
      nextYearGrowth: 0.045,
      cagr2To5: 0.045,
      nextYearMargin: 0.19,
      targetMargin: 0.2,
      convergenceYear: 4,
      salesToCapital1To5: 1.85,
      salesToCapital6To10: 1.85,
      riskFreeRate: 0.043,
      waccMode: "guided",
      directInitialWacc: 0.072,
      guidedWacc: {
        debtMaturityYears: 7,
        debtPricingMode: "synthetic",
        firmSizeForSynthetic: "large",
        bondRating: "Aaa/AAA",
        directPreTaxCostOfDebt: 0.049,
        useCustomBeta: false,
        customUnleveredBeta: 0.65,
      },
      overrides: DEFAULT_OVERRIDES,
    },
  },
  {
    id: "custom",
    name: "Blank Template",
    tag: "Start Fresh",
    summary: "Clean US company template ready for your own 10-K inputs.",
    inputs: {
      companyName: "My Company",
      currencySymbol: "$",
      unitScale: "Millions",
      country: "United States",
      industry: "Software (System & Application)",
      benchmarkRegion: "us",
      revenues: 1000,
      ebit: 150,
      interestExpense: 15,
      bookEquity: 500,
      bookDebt: 250,
      cash: 200,
      crossHoldings: 0,
      minorityInterests: 0,
      sharesOutstanding: 100,
      currentStockPrice: 25,
      effectiveTaxRate: 0.2,
      marginalTaxRate: 0.25,
      nextYearGrowth: 0.08,
      cagr2To5: 0.08,
      nextYearMargin: 0.15,
      targetMargin: 0.18,
      convergenceYear: 5,
      salesToCapital1To5: 1.75,
      salesToCapital6To10: 1.75,
      riskFreeRate: 0.043,
      waccMode: "guided",
      directInitialWacc: 0.085,
      guidedWacc: {
        debtMaturityYears: 5,
        debtPricingMode: "synthetic",
        firmSizeForSynthetic: "large",
        bondRating: "A2/A",
        directPreTaxCostOfDebt: 0.055,
        useCustomBeta: false,
        customUnleveredBeta: 1.0,
      },
      overrides: DEFAULT_OVERRIDES,
    },
  },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function safeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Standard normal CDF using Abramowitz & Stegun 7.1.26 (|error| < 7.5e-8). */
export function normalCdf(x: number): number {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * absX);
  const poly =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-absX * absX);
  return 0.5 * (1 + sign * erf);
}

/**
 * Dilution-adjusted Black-Scholes valuation matching Damodaran's `Option value` sheet.
 * Solved via fixed-point iteration without circularity errors.
 */
export function valueEmployeeOptions(params: {
  stockPrice: number;
  strikePrice: number;
  maturityYears: number;
  volatility: number;
  dividendYield: number;
  riskFreeRate: number;
  optionsCount: number;
  sharesOutstanding: number;
}): OptionValuationResult {
  const S = Math.max(0, safeFinite(params.stockPrice));
  const K = Math.max(0, safeFinite(params.strikePrice));
  const T = Math.max(0, safeFinite(params.maturityYears));
  const sigma = Math.max(0, safeFinite(params.volatility));
  const y = Math.max(0, safeFinite(params.dividendYield));
  const rf = safeFinite(params.riskFreeRate);
  const nOpt = Math.max(0, safeFinite(params.optionsCount));
  const nSh = Math.max(0, safeFinite(params.sharesOutstanding));

  if (nOpt <= 0 || S <= 0) {
    return { adjustedStockPrice: S, valuePerOption: 0, totalOptionValue: 0, d1: 0, d2: 0 };
  }
  if (K <= 0) {
    const val = S * Math.exp(-y * T);
    return { adjustedStockPrice: S, valuePerOption: val, totalOptionValue: val * nOpt, d1: 0, d2: 0 };
  }
  if (T <= 0 || sigma <= 0) {
    const intrinsic = Math.max(0, S - K);
    return {
      adjustedStockPrice: S,
      valuePerOption: intrinsic,
      totalOptionValue: intrinsic * nOpt,
      d1: 0,
      d2: 0,
    };
  }

  const totalUnits = nSh + nOpt;
  const sqrtT = Math.sqrt(T);
  const sigmaSqrtT = sigma * sqrtT;
  const discDiv = Math.exp(-y * T);
  const discRf = Math.exp(-rf * T);

  let optVal = Math.max(0, S - K);
  let adjS = S;
  let d1 = 0;
  let d2 = 0;

  for (let i = 0; i < 60; i += 1) {
    adjS = totalUnits > 0 ? (S * nSh + optVal * nOpt) / totalUnits : S;
    if (adjS <= 0) {
      optVal = 0;
      break;
    }
    d1 = (Math.log(adjS / K) + (rf - y + 0.5 * sigma * sigma) * T) / sigmaSqrtT;
    d2 = d1 - sigmaSqrtT;
    const nextVal = Math.max(0, adjS * discDiv * normalCdf(d1) - K * discRf * normalCdf(d2));
    if (Math.abs(nextVal - optVal) < 1e-10) {
      optVal = nextVal;
      break;
    }
    optVal = nextVal;
  }

  adjS = totalUnits > 0 ? (S * nSh + optVal * nOpt) / totalUnits : S;
  return {
    adjustedStockPrice: adjS,
    valuePerOption: optVal,
    totalOptionValue: optVal * nOpt,
    d1,
    d2,
  };
}

/** Guided bottom-up WACC calculator matching Damodaran's Cost of capital & Synthetic rating sheets. */
export function computeGuidedWacc(
  inputs: FcffInputs,
  country: CountryBenchmark,
  industry: IndustryBenchmark,
): GuidedWaccResult {
  const g = inputs.guidedWacc;
  const regionMetrics = inputs.benchmarkRegion === "us" ? industry.us : industry.global;
  const unleveredBeta = Math.max(
    0.05,
    safeFinite(g.useCustomBeta ? g.customUnleveredBeta : regionMetrics.unleveredBeta, 1),
  );
  const marketValueEquity = Math.max(0, safeFinite(inputs.sharesOutstanding) * safeFinite(inputs.currentStockPrice));

  let interestCoverage: number | null = null;
  let resolvedRating = g.bondRating;
  let companyDefaultSpread = CREDIT_RATING_SPREADS[g.bondRating] ?? 0.011113;
  let preTaxCostOfDebt: number;

  if (g.debtPricingMode === "direct") {
    preTaxCostOfDebt = Math.max(0, safeFinite(g.directPreTaxCostOfDebt));
    resolvedRating = "Direct";
    companyDefaultSpread = Math.max(0, preTaxCostOfDebt - inputs.riskFreeRate - country.defaultSpread);
  } else if (g.debtPricingMode === "rating") {
    companyDefaultSpread = CREDIT_RATING_SPREADS[g.bondRating] ?? 0.011113;
    preTaxCostOfDebt = Math.max(0, inputs.riskFreeRate + companyDefaultSpread + country.defaultSpread);
  } else {
    if (inputs.interestExpense > 0) {
      interestCoverage = inputs.ebit / inputs.interestExpense;
    } else {
      interestCoverage = inputs.ebit >= 0 ? 100000 : -100000;
    }
    const bracket = lookupSyntheticRating(interestCoverage, g.firmSizeForSynthetic);
    resolvedRating = bracket.rating;
    companyDefaultSpread = bracket.spread;
    preTaxCostOfDebt = Math.max(0, inputs.riskFreeRate + companyDefaultSpread + country.defaultSpread);
  }

  let marketValueDebt = 0;
  const bookDebt = Math.max(0, safeFinite(inputs.bookDebt));
  const maturity = Math.max(0, safeFinite(g.debtMaturityYears));
  if (bookDebt > 0) {
    if (preTaxCostOfDebt > 1e-6 && maturity > 0) {
      const kd = preTaxCostOfDebt;
      const pvFactor = Math.pow(1 + kd, -maturity);
      marketValueDebt =
        Math.max(0, safeFinite(inputs.interestExpense)) * ((1 - pvFactor) / kd) + bookDebt * pvFactor;
    } else {
      marketValueDebt = bookDebt;
    }
  }

  const debtToEquity = marketValueEquity > 0 ? marketValueDebt / marketValueEquity : 0;
  const marginalTax = clamp(safeFinite(inputs.marginalTaxRate), 0, 0.7);
  const leveredBeta = unleveredBeta * (1 + (1 - marginalTax) * debtToEquity);
  const costOfEquity = inputs.riskFreeRate + leveredBeta * country.erp;
  const afterTaxCostOfDebt = preTaxCostOfDebt * (1 - marginalTax);
  const totalCapital = marketValueEquity + marketValueDebt;
  const equityWeight = totalCapital > 0 ? marketValueEquity / totalCapital : 1;
  const debtWeight = totalCapital > 0 ? marketValueDebt / totalCapital : 0;
  const wacc = equityWeight * costOfEquity + debtWeight * afterTaxCostOfDebt;

  return {
    unleveredBeta,
    leveredBeta,
    marketValueEquity,
    marketValueDebt,
    debtToEquity,
    equityWeight,
    debtWeight,
    equityRiskPremium: country.erp,
    countryDefaultSpread: country.defaultSpread,
    interestCoverage,
    resolvedRating,
    companyDefaultSpread,
    costOfEquity,
    preTaxCostOfDebt,
    afterTaxCostOfDebt,
    wacc,
  };
}

function classifyQuartile(value: number, quartiles: QuartileTriple): QuartileComparison["band"] {
  if (value < quartiles[0]) return "below_q1";
  if (value < quartiles[1]) return "q1_to_median";
  if (value <= quartiles[2]) return "median_to_q3";
  return "above_q3";
}

function buildDiagnostics(params: {
  inputs: FcffInputs;
  industry: IndustryBenchmark;
  projections: readonly ProjectionYear[];
  baseEbitAfterTax: number;
  initialWacc: number;
  terminalWacc: number;
  terminalGrowth: number;
  terminalSpreadValid: boolean;
  pvTerminalValue: number;
  valueOfOperatingAssets: number;
  priceAsPctOfValue: number | null;
}): FcffDiagnostics {
  const {
    inputs,
    industry,
    projections,
    baseEbitAfterTax,
    initialWacc,
    terminalWacc,
    terminalGrowth,
    terminalSpreadValid,
    pvTerminalValue,
    valueOfOperatingAssets,
    priceAsPctOfValue,
  } = params;

  let pvTenYearEbitAfterTax = 0;
  let pvTenYearReinvestment = 0;
  let totalReinvestment = 0;

  for (const row of projections) {
    pvTenYearEbitAfterTax += row.ebitAfterTax * row.cumDiscountFactor;
    pvTenYearReinvestment += row.reinvestment * row.cumDiscountFactor;
    totalReinvestment += row.reinvestment;
  }

  const reinvestmentDragPct =
    pvTenYearEbitAfterTax > 0 ? pvTenYearReinvestment / pvTenYearEbitAfterTax : 0;
  const year10 = projections[projections.length - 1];
  const marginalRoic1To10 =
    Math.abs(totalReinvestment) > 1e-6
      ? (year10.ebitAfterTax - baseEbitAfterTax) / totalReinvestment
      : null;
  const compoundedWacc10Yr =
    year10.cumDiscountFactor > 0 ? Math.pow(1 / year10.cumDiscountFactor, 1 / 10) - 1 : initialWacc;
  const terminalShareOfOperatingValue =
    valueOfOperatingAssets > 0 ? pvTerminalValue / valueOfOperatingAssets : 0;

  const avgMetrics = inputs.benchmarkRegion === "us" ? industry.us : industry.global;
  const comparisons: QuartileComparison[] = [
    {
      id: "revGrowth",
      label: "Revenue Growth (Y2–5)",
      format: "percent",
      companyValue: inputs.cagr2To5,
      quartiles: industry.quartiles.revGrowth,
      industryAverage: avgMetrics.revGrowth,
      band: classifyQuartile(inputs.cagr2To5, industry.quartiles.revGrowth),
    },
    {
      id: "operatingMargin",
      label: "Target Operating Margin",
      format: "percent",
      companyValue: inputs.targetMargin,
      quartiles: industry.quartiles.operatingMargin,
      industryAverage: avgMetrics.operatingMargin,
      band: classifyQuartile(inputs.targetMargin, industry.quartiles.operatingMargin),
    },
    {
      id: "salesToCapital",
      label: "Sales-to-Capital",
      format: "ratio",
      companyValue: inputs.salesToCapital1To5,
      quartiles: industry.quartiles.salesToCapital,
      industryAverage: avgMetrics.salesToCapital,
      band: classifyQuartile(inputs.salesToCapital1To5, industry.quartiles.salesToCapital),
    },
    {
      id: "wacc",
      label: "Initial Cost of Capital",
      format: "percent",
      companyValue: initialWacc,
      quartiles: industry.quartiles.wacc,
      industryAverage: avgMetrics.wacc,
      band: classifyQuartile(initialWacc, industry.quartiles.wacc),
    },
  ];

  const flags: DiagnosticFlag[] = [];
  if (!terminalSpreadValid) {
    flags.push({
      severity: "danger",
      title: "Terminal growth must stay below stable cost of capital",
      detail: `Stable WACC (${(terminalWacc * 100).toFixed(2)}%) is at or below terminal growth (${(terminalGrowth * 100).toFixed(2)}%). Raise stable WACC or lower terminal growth so perpetuity value is finite.`,
    });
  }

  if (priceAsPctOfValue !== null) {
    if (priceAsPctOfValue > 1.35) {
      flags.push({
        severity: "caution",
        title: `Market price is ${(priceAsPctOfValue * 100).toFixed(0)}% of estimated value`,
        detail:
          "Either the stock is priced aggressively, or the market expects faster growth, wider operating margins, better capital efficiency, or a lower cost of capital than your story.",
      });
    } else if (priceAsPctOfValue < 0.7) {
      flags.push({
        severity: "info",
        title: `Market price is ${(priceAsPctOfValue * 100).toFixed(0)}% of estimated value`,
        detail:
          "Your assumptions imply substantial upside. Sanity-check whether target margins and Y2–5 growth stay defensible against industry peers.",
      });
    }
  }

  const marginComp = comparisons[1];
  if (marginComp.band === "above_q3") {
    flags.push({
      severity: "caution",
      title: "Target margin sits above the global 75th percentile",
      detail: `Your ${(inputs.targetMargin * 100).toFixed(1)}% target exceeds the ${industry.name} 75th percentile (${(marginComp.quartiles[2] * 100).toFixed(1)}%). Confirm durable pricing power or scale advantages.`,
    });
  }

  const growthComp = comparisons[0];
  if (growthComp.band === "above_q3" && inputs.cagr2To5 > 0.15) {
    flags.push({
      severity: "caution",
      title: "Sustained top-quartile revenue growth",
      detail: `Compounding at ${(inputs.cagr2To5 * 100).toFixed(1)}% lifts Year 10 revenue to ${year10.revenues.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${inputs.unitScale}. Verify addressable market capacity.`,
    });
  }

  if (flags.length === 0) {
    const outsideIqr = comparisons.filter((c) => c.band === "below_q1" || c.band === "above_q3");
    if (outsideIqr.length === 0) {
      flags.push({
        severity: "info",
        title: "Assumptions align cleanly with industry ranges",
        detail: `Key drivers sit within typical ${industry.name} interquartile ranges with a healthy terminal spread (${((terminalWacc - terminalGrowth) * 100).toFixed(2)}%).`,
      });
    } else {
      const outsideNames = outsideIqr.map((c) => c.label).join(", ");
      flags.push({
        severity: "info",
        title: "No valuation warnings triggered",
        detail: `Terminal spread is healthy (${((terminalWacc - terminalGrowth) * 100).toFixed(2)}%), though ${outsideNames} sit${outsideIqr.length === 1 ? "s" : ""} outside the ${industry.name} interquartile range.`,
      });
    }
  }

  return {
    pvTenYearEbitAfterTax,
    pvTenYearReinvestment,
    reinvestmentDragPct,
    marginalRoic1To10,
    compoundedWacc10Yr,
    terminalShareOfOperatingValue,
    comparisons,
    flags,
  };
}

/** Main deterministic FCFF Simple Ginzu valuation evaluator. */
export function evaluateFcffModel(inputs: FcffInputs): FcffOutput {
  const country = findCountryBenchmark(inputs.country);
  const industry = findIndustryBenchmark(inputs.industry);
  const guidedWacc = computeGuidedWacc(inputs, country, industry);
  const ov = inputs.overrides;

  const initialWacc = Math.max(
    0.005,
    safeFinite(inputs.waccMode === "guided" ? guidedWacc.wacc : inputs.directInitialWacc, 0.08),
  );
  const effectiveTermRf = ov.overrideTerminalRiskFreeRate
    ? safeFinite(ov.terminalRiskFreeRate, inputs.riskFreeRate)
    : safeFinite(inputs.riskFreeRate, 0.045);
  const terminalGrowth = ov.overrideTerminalGrowth
    ? safeFinite(ov.terminalGrowth, effectiveTermRf)
    : effectiveTermRf;
  const terminalWacc = ov.overrideTerminalWacc
    ? Math.max(0.005, safeFinite(ov.terminalWacc, effectiveTermRf + MATURE_MARKET_ERP))
    : Math.max(0.005, effectiveTermRf + MATURE_MARKET_ERP);
  const terminalRoic = ov.overrideTerminalRoic
    ? Math.max(0.005, safeFinite(ov.terminalRoic, terminalWacc))
    : terminalWacc;

  const effTax = clamp(safeFinite(inputs.effectiveTaxRate), 0, 0.7);
  const margTax = clamp(safeFinite(inputs.marginalTaxRate), 0, 0.7);
  const terminalTaxRate = ov.keepEffectiveTaxRate ? effTax : margTax;
  const convYear = clamp(Math.round(safeFinite(inputs.convergenceYear, 5)), 2, 10);
  const s2c1To5 = Math.max(0.05, safeFinite(inputs.salesToCapital1To5, 1.5));
  const s2c6To10 = Math.max(0.05, safeFinite(inputs.salesToCapital6To10, s2c1To5));

  const baseRevenues = Math.max(0, safeFinite(inputs.revenues));
  const baseEbit = safeFinite(inputs.ebit);
  const baseOperatingMargin = baseRevenues > 0 ? baseEbit / baseRevenues : 0;
  const baseInvestedCapital =
    safeFinite(inputs.bookEquity) + safeFinite(inputs.bookDebt) - safeFinite(inputs.cash);
  const baseEbitAfterTax = baseEbit * (1 - effTax);
  const baseRoic = baseInvestedCapital > 0 ? baseEbitAfterTax / baseInvestedCapital : 0;

  // Step 1: Revenue growth & revenue path through Y11 (Terminal)
  const growthPath: number[] = [0];
  const revPath: number[] = [baseRevenues];
  for (let t = 1; t <= 10; t += 1) {
    let g: number;
    if (t === 1) {
      g = safeFinite(inputs.nextYearGrowth);
    } else if (t <= 5) {
      g = safeFinite(inputs.cagr2To5);
    } else {
      g = safeFinite(inputs.cagr2To5) - ((safeFinite(inputs.cagr2To5) - terminalGrowth) / 5) * (t - 5);
    }
    growthPath.push(g);
    revPath.push(revPath[t - 1] * (1 + g));
  }
  growthPath.push(terminalGrowth);
  revPath.push(revPath[10] * (1 + terminalGrowth));

  // Step 2: Build Year 1..10 rows
  const projections: ProjectionYear[] = [];
  let nolPrev = ov.overrideNol ? Math.max(0, safeFinite(ov.initialNol)) : 0;
  let cumDfPrev = 1;
  let icPrev = baseInvestedCapital;
  let pvTenYearFcff = 0;

  for (let t = 1; t <= 10; t += 1) {
    const rev = revPath[t];
    const m1 = safeFinite(inputs.nextYearMargin);
    const mTarget = safeFinite(inputs.targetMargin);
    const margin =
      t === 1
        ? m1
        : t > convYear
          ? mTarget
          : mTarget - ((mTarget - m1) / convYear) * (convYear - t);
    const ebit = rev * margin;

    const taxRate =
      t <= 5 ? effTax : effTax + ((terminalTaxRate - effTax) / 5) * (t - 5);

    let ebitAfterTax: number;
    let nolEnd: number;
    if (ebit <= 0) {
      ebitAfterTax = ebit;
      nolEnd = nolPrev - ebit;
    } else if (ebit < nolPrev) {
      ebitAfterTax = ebit;
      nolEnd = nolPrev - ebit;
    } else {
      ebitAfterTax = ebit - (ebit - nolPrev) * taxRate;
      nolEnd = 0;
    }

    const s2c = t <= 5 ? s2c1To5 : s2c6To10;
    let deltaRev: number;
    if (ov.reinvestmentLag === 0) {
      deltaRev = revPath[t] - revPath[t - 1];
    } else if (ov.reinvestmentLag === 1) {
      deltaRev = revPath[t + 1] - revPath[t];
    } else if (ov.reinvestmentLag === 2) {
      deltaRev = t <= 9 ? revPath[t + 2] - revPath[t + 1] : revPath[11] * terminalGrowth;
    } else {
      deltaRev =
        t <= 8
          ? revPath[t + 3] - revPath[t + 2]
          : revPath[11] * Math.pow(1 + terminalGrowth, t - 9) * terminalGrowth;
    }
    const reinvestment = deltaRev / s2c;
    const fcff = ebitAfterTax - reinvestment;

    const wacc =
      t <= 5
        ? initialWacc
        : initialWacc + ((terminalWacc - initialWacc) / 5) * (t - 5);
    const cumDf = cumDfPrev / (1 + wacc);
    const pvFcff = fcff * cumDf;
    pvTenYearFcff += pvFcff;

    const icEnd = icPrev + reinvestment;
    const roic = icPrev > 0 ? ebitAfterTax / icPrev : 0;

    projections.push({
      year: t,
      label: `Y${t}`,
      isTerminal: false,
      revenueGrowth: growthPath[t],
      revenues: rev,
      operatingMargin: margin,
      ebit,
      taxRate,
      nolRemaining: nolEnd,
      ebitAfterTax,
      reinvestment,
      fcff,
      costOfCapital: wacc,
      cumDiscountFactor: cumDf,
      pvFcff,
      investedCapital: icEnd,
      roic,
    });

    nolPrev = nolEnd;
    cumDfPrev = cumDf;
    icPrev = icEnd;
  }

  // Step 3: Terminal steady-state year
  const termMargin = projections[9].operatingMargin;
  const termRev = revPath[11];
  const termEbit = termRev * termMargin;
  const termEbitAfterTax = termEbit * (1 - terminalTaxRate);
  const termReinvestment =
    terminalGrowth > 0 && terminalRoic > 0 ? (terminalGrowth / terminalRoic) * termEbitAfterTax : 0;
  const termFcff = termEbitAfterTax - termReinvestment;
  const terminalSpreadValid = terminalWacc > terminalGrowth + 1e-6;
  const terminalValue = terminalSpreadValid ? termFcff / (terminalWacc - terminalGrowth) : 0;
  const pvTerminalValue = terminalValue * cumDfPrev;

  const terminalYear: ProjectionYear = {
    year: 11,
    label: "Terminal",
    isTerminal: true,
    revenueGrowth: terminalGrowth,
    revenues: termRev,
    operatingMargin: termMargin,
    ebit: termEbit,
    taxRate: terminalTaxRate,
    nolRemaining: 0,
    ebitAfterTax: termEbitAfterTax,
    reinvestment: termReinvestment,
    fcff: termFcff,
    costOfCapital: terminalWacc,
    cumDiscountFactor: cumDfPrev,
    pvFcff: pvTerminalValue,
    investedCapital: icPrev + termReinvestment,
    roic: terminalRoic,
  };

  // Step 4: Enterprise-to-equity bridge
  const sumOfPv = pvTenYearFcff + pvTerminalValue;
  const failureProbability = clamp(safeFinite(ov.failureProbability), 0, 1);
  const distressPct = clamp(safeFinite(ov.distressProceedsPct), 0, 1);
  const distressProceeds =
    ov.distressProceedsTieTo === "book"
      ? (safeFinite(inputs.bookEquity) + safeFinite(inputs.bookDebt)) * distressPct
      : sumOfPv * distressPct;
  const valueOfOperatingAssets =
    sumOfPv * (1 - failureProbability) + distressProceeds * failureProbability;

  const valueOfEquity =
    valueOfOperatingAssets -
    safeFinite(inputs.bookDebt) -
    safeFinite(inputs.minorityInterests) +
    safeFinite(inputs.cash) +
    safeFinite(inputs.crossHoldings);

  const options = ov.hasEmployeeOptions
    ? valueEmployeeOptions({
        stockPrice: inputs.currentStockPrice,
        strikePrice: ov.optionsStrikePrice,
        maturityYears: ov.optionsMaturityYears,
        volatility: ov.optionsVolatility,
        dividendYield: ov.optionsDividendYield,
        riskFreeRate: inputs.riskFreeRate,
        optionsCount: ov.optionsCount,
        sharesOutstanding: inputs.sharesOutstanding,
      })
    : {
        adjustedStockPrice: inputs.currentStockPrice,
        valuePerOption: 0,
        totalOptionValue: 0,
        d1: 0,
        d2: 0,
      };

  const valueOfCommonEquity = valueOfEquity - options.totalOptionValue;
  const shares = safeFinite(inputs.sharesOutstanding);
  const estimatedValuePerShare = shares > 0 ? valueOfCommonEquity / shares : 0;
  const currentPrice = safeFinite(inputs.currentStockPrice);
  const priceAsPctOfValue =
    estimatedValuePerShare > 0 && currentPrice > 0 ? currentPrice / estimatedValuePerShare : null;
  const upsidePct =
    currentPrice > 0 ? (estimatedValuePerShare - currentPrice) / currentPrice : null;

  let verdict: FcffOutput["verdict"] = "fair";
  if (!terminalSpreadValid || shares <= 0) {
    verdict = "invalid";
  } else if (upsidePct === null) {
    verdict = "no_price";
  } else if (upsidePct > 0.1) {
    verdict = "undervalued";
  } else if (upsidePct < -0.1) {
    verdict = "overvalued";
  }

  const diagnostics = buildDiagnostics({
    inputs,
    industry,
    projections,
    baseEbitAfterTax,
    initialWacc,
    terminalWacc,
    terminalGrowth,
    terminalSpreadValid,
    pvTerminalValue,
    valueOfOperatingAssets,
    priceAsPctOfValue,
  });

  return {
    country,
    industry,
    guidedWacc,
    initialWacc,
    terminalWacc,
    terminalGrowth,
    terminalRoic,
    terminalSpreadValid,
    baseInvestedCapital,
    baseEbitAfterTax,
    baseRoic,
    baseOperatingMargin,
    projections,
    terminalYear,
    pvTenYearFcff,
    terminalValue,
    pvTerminalValue,
    sumOfPv,
    failureProbability,
    distressProceeds,
    valueOfOperatingAssets,
    valueOfEquity,
    options,
    valueOfCommonEquity,
    estimatedValuePerShare,
    priceAsPctOfValue,
    upsidePct,
    verdict,
    diagnostics,
  };
}

/** 5x5 interactive sensitivity table for Value per Share. */
export function computeSensitivityGrid(
  inputs: FcffInputs,
  baseOutput: FcffOutput,
  pair: SensitivityPair,
): SensitivityGrid {
  const marginSteps = [-0.04, -0.02, 0, 0.02, 0.04];
  const colValues = marginSteps.map((delta) =>
    delta === 0 ? inputs.targetMargin : clamp(inputs.targetMargin + delta, -0.25, 0.85),
  );

  if (pair === "wacc_margin") {
    const waccSteps = [-0.015, -0.0075, 0, 0.0075, 0.015];
    const rowValues = waccSteps.map((delta) => Math.max(0.005, baseOutput.initialWacc + delta));
    const cells = rowValues.map((waccVal) =>
      colValues.map((marginVal) => {
        const res = evaluateFcffModel({
          ...inputs,
          waccMode: "direct",
          directInitialWacc: waccVal,
          targetMargin: marginVal,
        });
        return res.terminalSpreadValid && Number.isFinite(res.estimatedValuePerShare)
          ? res.estimatedValuePerShare
          : null;
      }),
    );
    return {
      pair,
      rowAxisLabel: "Initial Cost of Capital",
      colAxisLabel: "Target Operating Margin",
      rowValues,
      colValues,
      baseRowIdx: 2,
      baseColIdx: 2,
      cells,
    };
  }

  const growthSteps = [-0.04, -0.02, 0, 0.02, 0.04];
  const rowValues = growthSteps.map((delta) =>
    delta === 0 ? inputs.cagr2To5 : clamp(inputs.cagr2To5 + delta, -0.1, 0.6),
  );
  const cells = rowValues.map((growthVal) =>
    colValues.map((marginVal) => {
      const res = evaluateFcffModel({
        ...inputs,
        cagr2To5: growthVal,
        targetMargin: marginVal,
      });
      return res.terminalSpreadValid && Number.isFinite(res.estimatedValuePerShare)
        ? res.estimatedValuePerShare
        : null;
    }),
  );

  return {
    pair,
    rowAxisLabel: "Revenue Growth (Y2–5)",
    colAxisLabel: "Target Operating Margin",
    rowValues,
    colValues,
    baseRowIdx: 2,
    baseColIdx: 2,
    cells,
  };
}

/** Exports the 10-year + Terminal FCFF schedule and valuation summary as RFC 4180 CSV. */
export function buildValuationCsv(inputs: FcffInputs, output: FcffOutput): string {
  const esc = (v: string | number) => {
    const str = String(v);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
  const num = (n: number) => n.toFixed(2);

  const isValid = output.verdict !== "invalid";
  const valuePerShareExport = isValid ? num(output.estimatedValuePerShare) : "N/A (Invalid)";

  const lines: string[] = [
    ["Company", inputs.companyName, "Country", inputs.country, "Industry", inputs.industry].map(esc).join(","),
    [
      "Currency",
      inputs.currencySymbol.trim(),
      "Scale",
      inputs.unitScale,
      "Valuation Status",
      isValid ? "Valid" : "Invalid",
      "Estimated Value / Share",
      valuePerShareExport,
      "Current Price",
      num(inputs.currentStockPrice),
    ]
      .map(esc)
      .join(","),
    "",
    [
      "Period",
      "Revenue Growth",
      "Revenues",
      "Operating Margin",
      "EBIT",
      "Tax Rate",
      "EBIT(1-t)",
      "Reinvestment",
      "FCFF",
      "Cost of Capital",
      "Cum Discount Factor",
      "PV(FCFF)",
      "Invested Capital",
      "ROIC",
    ].join(","),
  ];

  const allRows = [...output.projections, output.terminalYear];
  for (const r of allRows) {
    lines.push(
      [
        r.label,
        pct(r.revenueGrowth),
        num(r.revenues),
        pct(r.operatingMargin),
        num(r.ebit),
        pct(r.taxRate),
        num(r.ebitAfterTax),
        num(r.reinvestment),
        num(r.fcff),
        pct(r.costOfCapital),
        r.cumDiscountFactor.toFixed(4),
        num(r.pvFcff),
        num(r.investedCapital),
        pct(r.roic),
      ]
        .map(esc)
        .join(","),
    );
  }

  lines.push("");
  lines.push(["Valuation Summary", `(${inputs.unitScale})`].map(esc).join(","));
  lines.push(["PV of 10-Yr FCFF", num(output.pvTenYearFcff)].map(esc).join(","));
  lines.push(["Terminal Value", num(output.terminalValue)].map(esc).join(","));
  lines.push(["PV of Terminal Value", num(output.pvTerminalValue)].map(esc).join(","));
  lines.push(["Value of Operating Assets", num(output.valueOfOperatingAssets)].map(esc).join(","));
  lines.push(["Less: Debt", num(-inputs.bookDebt)].map(esc).join(","));
  lines.push(["Less: Minority Interests", num(-inputs.minorityInterests)].map(esc).join(","));
  lines.push(["Plus: Cash", num(inputs.cash)].map(esc).join(","));
  lines.push(["Plus: Non-Operating Assets", num(inputs.crossHoldings)].map(esc).join(","));
  lines.push(["Less: Employee Options", num(-output.options.totalOptionValue)].map(esc).join(","));
  lines.push(["Common Equity Value", num(output.valueOfCommonEquity)].map(esc).join(","));
  lines.push(["Valuation Status", isValid ? "Valid" : "Invalid"].map(esc).join(","));
  lines.push(["Shares Outstanding", num(inputs.sharesOutstanding)].map(esc).join(","));
  lines.push(["Estimated Value / Share", valuePerShareExport].map(esc).join(","));

  return lines.join("\n");
}
