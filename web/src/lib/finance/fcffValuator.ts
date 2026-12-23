// Pure TypeScript 10-year 2-stage FCFF valuation engine implementing Prof. Aswath Damodaran's
// fcffsimpleginzu.xlsx model: DCF projections, Guided WACC Builder, dilution-adjusted Black-Scholes
// employee option valuation, diagnostics and 2D sensitivity grids. It has numbers only. The words are in copy/workbook.ts.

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
  readonly companyValue: number;
  readonly quartiles: QuartileTriple;
  readonly band: "below_q1" | "q1_to_median" | "median_to_q3" | "above_q3";
}

export interface FcffDiagnostics {
  readonly pvTenYearEbitAfterTax: number;
  readonly pvTenYearReinvestment: number;
  readonly reinvestmentDragPct: number;
  readonly marginalRoic1To10: number | null;
  readonly compoundedWacc10Yr: number;
  readonly terminalShareOfOperatingValue: number;
  readonly comparisons: readonly QuartileComparison[];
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
  /** False when it would grow faster forever than people want back, or has no shares. */
  readonly hasAnswer: boolean;
  readonly diagnostics: FcffDiagnostics;
}

/** Five rows of five. The base case is in the middle. */
export interface SensitivityGrid {
  readonly rowValues: readonly number[];
  readonly colValues: readonly number[];
  readonly cells: readonly (readonly (number | null)[])[];
}

export type StartId = "almarai" | "cloud-saas" | "consumer-staples" | "custom";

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
  pvTerminalValue: number;
  valueOfOperatingAssets: number;
}): FcffDiagnostics {
  const { inputs, industry, projections, baseEbitAfterTax, initialWacc, pvTerminalValue, valueOfOperatingAssets } = params;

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

  const compare = (id: QuartileComparison["id"], companyValue: number): QuartileComparison => {
    const quartiles = industry.quartiles[id];
    return { id, companyValue, quartiles, band: classifyQuartile(companyValue, quartiles) };
  };
  const comparisons = [
    compare("revGrowth", inputs.cagr2To5),
    compare("operatingMargin", inputs.targetMargin),
    compare("salesToCapital", inputs.salesToCapital1To5),
    compare("wacc", initialWacc),
  ];

  return {
    pvTenYearEbitAfterTax,
    pvTenYearReinvestment,
    reinvestmentDragPct,
    marginalRoic1To10,
    compoundedWacc10Yr,
    terminalShareOfOperatingValue,
    comparisons,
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

  const diagnostics = buildDiagnostics({
    inputs,
    industry,
    projections,
    baseEbitAfterTax,
    initialWacc,
    pvTerminalValue,
    valueOfOperatingAssets,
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
    hasAnswer: terminalSpreadValid && shares > 0,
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
    return { rowValues, colValues, cells };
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

  return { rowValues, colValues, cells };
}
