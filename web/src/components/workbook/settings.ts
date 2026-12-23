// What the full version asks about a company, and where each answer goes in the model.

import type { Blank, Question, Unit } from "@/components/value/asking";
import { decimal } from "@/components/value/money";
import { WORKBOOK as W, type CompanyQuestionId, type GroupId } from "@/copy/workbook";
import { COUNTRY_BENCHMARKS, CREDIT_RATING_ORDER, findCountryBenchmark, findIndustryBenchmark, INDUSTRY_BENCHMARKS, MATURE_MARKET_ERP } from "@/lib/finance/damodaranData";
import { computeGuidedWacc, type AdvancedOverrides, type FcffInputs, type GuidedWaccInputs, type ReinvestmentLag } from "@/lib/finance/fcffValuator";


type Company = FcffInputs;
type Setting = Question<Company, CompanyQuestionId>;
type NumbersIn<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];
interface Limits { unit?: Unit; min?: number; max?: number; by?: number; label?: string }

const MOST = 1e9;
/** Rates are kept as parts of one and shown out of a hundred. */
const scaleOf = (unit: Unit): number => (unit === "percent" ? 100 : 1);

function blank(id: string, { unit = "millions", min = 0, max = MOST, by, label }: Limits, read: (c: Company) => number, write: (c: Company, value: number) => Company): Blank<Company> {
  const scale = scaleOf(unit);
  return { id, unit, min, max, by, label, get: (c) => read(c) * scale, set: (c, value) => write(c, value / scale) };
}
const inCompany = (key: NumbersIn<Company>, limits: Limits = {}) => blank(key, limits, (c) => c[key], (c, value) => ({ ...c, [key]: value }));
const inReturns = (key: NumbersIn<GuidedWaccInputs>, limits: Limits) => blank(key, limits, (c) => c.guidedWacc[key], (c, value) => ({ ...c, guidedWacc: { ...c.guidedWacc, [key]: value } }));
const inRare = (key: Exclude<NumbersIn<AdvancedOverrides>, "reinvestmentLag">, limits: Limits) => blank(key, limits, (c) => c.overrides[key], (c, value) => ({ ...c, overrides: { ...c.overrides, [key]: value } }));

const setReturns = (c: Company, change: Partial<GuidedWaccInputs>): Company => ({ ...c, guidedWacc: { ...c.guidedWacc, ...change } });
const setRare = (c: Company, change: Partial<AdvancedOverrides>): Company => ({ ...c, overrides: { ...c.overrides, ...change } });
const rate = (min: number, max: number, by: number): Limits => ({ unit: "percent", min, max, by });
const tick = (key: { [K in keyof AdvancedOverrides]: AdvancedOverrides[K] extends boolean ? K : never }[keyof AdvancedOverrides], label: string = W.ownNumber): NonNullable<Setting["tick"]> => ({ label, opens: true, get: (c) => c.overrides[key], set: (c, on) => setRare(c, { [key]: on }) });

/** What people want back when we work it out from the company itself. */
export const workedOut = (c: Company) => computeGuidedWacc(c, findCountryBenchmark(c.country), findIndustryBenchmark(c.industry));
export const industryFor = (c: Company) => { const { us, global } = findIndustryBenchmark(c.industry); return c.benchmarkRegion === "us" ? us : global; };
const isWorked = (c: Company): boolean => c.waccMode === "guided";
const judgedBy = (how: GuidedWaccInputs["debtPricingMode"]) => (c: Company): boolean => isWorked(c) && c.guidedWacc.debtPricingMode === how;
const settled = (c: Company): number => c.riskFreeRate + MATURE_MARKET_ERP;

export const GROUPS: ReadonlyArray<{ id: GroupId; settings: readonly Setting[] }> = [
  {
    id: "today",
    settings: [
      { id: "name", text: { get: (c) => c.companyName, set: (c, companyName) => ({ ...c, companyName }) } },
      { id: "country", list: { options: COUNTRY_BENCHMARKS.map(({ name }) => ({ value: name, label: name })), get: (c) => findCountryBenchmark(c.country).name, set: (c, country) => ({ ...c, country }) } },
      { id: "industry", list: { options: INDUSTRY_BENCHMARKS.map(({ name }) => ({ value: name, label: name })), get: (c) => findIndustryBenchmark(c.industry).name, set: (c, industry) => ({ ...c, industry }) } },
      { id: "region", list: { options: [{ value: "global", label: W.everywhere }, { value: "us", label: W.onlyUs }], get: (c) => c.benchmarkRegion, set: (c, where) => ({ ...c, benchmarkRegion: where === "us" ? "us" : "global" }) } },
      { id: "revenue", blanks: [inCompany("revenues")] },
      { id: "profit", blanks: [inCompany("ebit", { min: -MOST })] },
      { id: "interest", blanks: [inCompany("interestExpense")] },
      { id: "taxNow", blanks: [inCompany("effectiveTaxRate", rate(0, 70, 1))] },
      { id: "taxLater", blanks: [inCompany("marginalTaxRate", rate(0, 70, 1))] },
      { id: "equity", blanks: [inCompany("bookEquity", { min: -MOST })] },
      { id: "debt", blanks: [inCompany("bookDebt")] },
      { id: "cash", blanks: [inCompany("cash")] },
      { id: "holdings", blanks: [inCompany("crossHoldings")] },
      { id: "others", blanks: [inCompany("minorityInterests")] },
      { id: "shares", blanks: [inCompany("sharesOutstanding", { unit: "count", min: 0.01 })] },
      { id: "price", blanks: [inCompany("currentStockPrice", { unit: "price" })] },
    ],
  },
  {
    id: "future",
    settings: [
      { id: "growthNext", blanks: [inCompany("nextYearGrowth", rate(-90, 300, 1))] },
      { id: "growthLater", blanks: [inCompany("cagr2To5", rate(-50, 100, 1))] },
      { id: "marginNext", blanks: [inCompany("nextYearMargin", rate(-200, 90, 1))] },
      { id: "marginLater", blanks: [inCompany("targetMargin", rate(-100, 90, 1))] },
      { id: "marginYear", blanks: [inCompany("convergenceYear", { unit: "number", min: 2, max: 10, by: 1 })], said: (c) => W.year(Math.round(c.convergenceYear)) },
      { id: "perDollar", blanks: [inCompany("salesToCapital1To5", { unit: "number", min: 0.05, max: 50, by: 0.1 })] },
      { id: "perDollarLater", blanks: [inCompany("salesToCapital6To10", { unit: "number", min: 0.05, max: 50, by: 0.1 })] },
    ],
  },
  {
    id: "returns",
    settings: [
      { id: "safe", blanks: [inCompany("riskFreeRate", rate(0, 40, 0.25))] },
      {
        id: "how",
        list: { options: [{ value: "direct", label: W.typed }, { value: "guided", label: W.worked }], get: (c) => c.waccMode, set: (c, how) => ({ ...c, waccMode: how === "guided" ? "guided" : "direct" }) },
        said: (c, { percent }) => (isWorked(c) ? W.workedOut(percent.said(workedOut(c).wacc * 100)) : percent.said(c.directInitialWacc * 100)),
      },
      { id: "returnNow", blanks: [inCompany("directInitialWacc", rate(0.5, 60, 0.25))], shown: (c) => !isWorked(c) },
      {
        id: "debtHow",
        list: { options: [{ value: "synthetic", label: W.byInterest }, { value: "rating", label: W.byRating }, { value: "direct", label: W.byRate }], get: (c) => c.guidedWacc.debtPricingMode, set: (c, how) => setReturns(c, { debtPricingMode: how as GuidedWaccInputs["debtPricingMode"] }) },
        shown: isWorked,
      },
      { id: "kind", list: { options: [{ value: "large", label: W.large }, { value: "small", label: W.small }], get: (c) => c.guidedWacc.firmSizeForSynthetic, set: (c, kind) => setReturns(c, { firmSizeForSynthetic: kind === "small" ? "small" : "large" }) }, shown: judgedBy("synthetic") },
      { id: "rating", list: { options: CREDIT_RATING_ORDER.map((r) => ({ value: r, label: r })), get: (c) => c.guidedWacc.bondRating, set: (c, bondRating) => setReturns(c, { bondRating }) }, shown: judgedBy("rating") },
      { id: "loanRate", blanks: [inReturns("directPreTaxCostOfDebt", rate(0, 60, 0.25))], shown: judgedBy("direct") },
      { id: "loanYears", blanks: [inReturns("debtMaturityYears", { unit: "years", max: 40, by: 1 })], shown: isWorked },
      {
        id: "swing",
        blanks: [inReturns("customUnleveredBeta", { unit: "number", min: 0.05, max: 5, by: 0.05 })],
        tick: { label: W.ownNumber, opens: true, get: (c) => c.guidedWacc.useCustomBeta, set: (c, on) => setReturns(c, { useCustomBeta: on }) },
        said: (c) => (c.guidedWacc.useCustomBeta ? decimal(c.guidedWacc.customUnleveredBeta) : W.industrys(decimal(industryFor(c).unleveredBeta))),
        shown: isWorked,
      },
    ],
  },
  {
    id: "rare",
    settings: [
      { id: "returnLater", blanks: [inRare("terminalWacc", rate(0.5, 60, 0.25))], tick: tick("overrideTerminalWacc"), said: (c, { percent }) => (c.overrides.overrideTerminalWacc ? percent.said(c.overrides.terminalWacc * 100) : W.usual(percent.said(settled(c) * 100))) },
      { id: "growthLast", blanks: [inRare("terminalGrowth", rate(-20, 40, 0.25))], tick: tick("overrideTerminalGrowth"), said: (c, { percent }) => (c.overrides.overrideTerminalGrowth ? percent.said(c.overrides.terminalGrowth * 100) : W.usual(percent.said(c.riskFreeRate * 100))) },
      { id: "newMoney", blanks: [inRare("terminalRoic", rate(0.5, 100, 0.5))], tick: tick("overrideTerminalRoic"), said: (c, { percent }) => (c.overrides.overrideTerminalRoic ? percent.said(c.overrides.terminalRoic * 100) : W.usual(percent.said((c.overrides.overrideTerminalWacc ? c.overrides.terminalWacc : settled(c)) * 100))) },
      { id: "taxLast", tick: { ...tick("keepEffectiveTaxRate", W.keepsRate), opens: false }, said: (c) => (c.overrides.keepEffectiveTaxRate ? W.asNow : W.official) },
      { id: "wait", list: { options: W.waits.map((label, years) => ({ value: String(years), label })), get: (c) => String(c.overrides.reinvestmentLag), set: (c, years) => setRare(c, { reinvestmentLag: Number(years) as ReinvestmentLag }) } },
      { id: "losses", blanks: [inRare("initialNol", {})], tick: tick("overrideNol", W.hasLosses), said: (c, { millions }) => (c.overrides.overrideNol ? millions.said(c.overrides.initialNol) : W.noLosses) },
      { id: "fail", blanks: [inRare("failureProbability", rate(0, 100, 5))] },
      { id: "failWorth", list: { options: [{ value: "book", label: W.ofBooks }, { value: "fair", label: W.ofWorth }], get: (c) => c.overrides.distressProceedsTieTo, set: (c, of) => setRare(c, { distressProceedsTieTo: of === "fair" ? "fair" : "book" }) }, shown: (c) => c.overrides.failureProbability > 0 },
      { id: "failShare", blanks: [inRare("distressProceedsPct", rate(0, 100, 5))], shown: (c) => c.overrides.failureProbability > 0 },
      {
        id: "staff",
        tick: tick("hasEmployeeOptions", W.hasStaff),
        blanks: [
          inRare("optionsCount", { unit: "count", label: W.staffBlanks.count }),
          inRare("optionsStrikePrice", { unit: "price", label: W.staffBlanks.strike }),
          inRare("optionsMaturityYears", { unit: "years", min: 0.1, max: 40, label: W.staffBlanks.years }),
          inRare("optionsVolatility", { ...rate(1, 300, 1), by: undefined, label: W.staffBlanks.swing }),
        ],
        said: (c) => (c.overrides.hasEmployeeOptions ? W.staffSaid(decimal(c.overrides.optionsCount)) : W.noStaff),
      },
    ],
  },
];

/** Growth, profit and what growth costs, all at its industry's average. */
export function atAverage(c: Company): Company {
  const { revGrowth, operatingMargin, salesToCapital } = industryFor(c);
  const perDollar = Math.max(0.25, salesToCapital);
  return { ...c, cagr2To5: revGrowth, targetMargin: operatingMargin, salesToCapital1To5: perDollar, salesToCapital6To10: perDollar };
}

