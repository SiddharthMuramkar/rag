// What each of the four steps asks, and where in the sums an answer goes.

import { TIPS, VALUE, type QuestionId } from "@/copy/value";
import { COUNTRIES, findCountry, inWords, type Country } from "@/lib/finance/countries";
import { movedTo, usualLoan, type ForecastAssumptions, type GuidedValuationInputs } from "@/lib/finance/guidedValuation";
import type { Blank, Question as AnyQuestion, Unit } from "./asking";
import { CURRENCIES, currencyName, percent, THOUSAND } from "./money";

export type Inputs = GuidedValuationInputs;

export interface Question extends AnyQuestion<Inputs, QuestionId> {
  /** Folded away: the answer already there is good enough, or most people have nothing to say. */
  finer?: boolean;
  /** Only makes sense for a business of their own. */
  ownOnly?: boolean;
}

const ELSEWHERE = "elsewhere";
/** Says something about the country they picked, or nothing when we don't know it. */
const about = (say: (c: Country, inside: string) => string | null) => (b: Inputs): string | null => { const c = findCountry(b.country); return c && say(c, inWords(c.name)); };

type AmountKey = "revenue" | "operatingExpenses" | "unusualExpense" | "depreciation" | "equipmentSpending" | "workingCapitalIncrease" | "excessCash" | "debt";
type RateKey = "taxRate" | "riskFreeRate" | "marketPremium" | "countryPremium" | "beta" | "stableGrowth" | "sensitivity";
const MOST = 1e13;

const amount = (key: AmountKey, min = 0): Blank<Inputs> => ({ id: key, unit: "money", min, max: MOST, get: (b) => b[key] * THOUSAND, set: (b, v) => ({ ...b, [key]: v / THOUSAND }) });
const rate = (key: RateKey, min: number, max: number, by = 1, unit: Unit = "percent"): Blank<Inputs> => ({ id: key, unit, min, max, by, get: (b) => b[key], set: (b, v) => ({ ...b, [key]: v }) });

/** The same question for year 2 and year 3. */
function bothYears(key: keyof ForecastAssumptions, unit: Unit, min: number, max: number, by?: number): Array<Blank<Inputs>> {
  const scale = unit === "money" ? THOUSAND : 1;
  return ([0, 1] as const).map((at) => ({
    id: `${key}${at + 2}`, unit, min, max, by, label: VALUE.year(at + 2),
    get: (b) => b.laterYears[at][key] * scale,
    set: (b, v) => {
      const laterYears: Inputs["laterYears"] = [...b.laterYears];
      laterYears[at] = { ...laterYears[at], [key]: v / scale };
      return { ...b, laterYears };
    },
  }));
}

/** People know what a loan costs. The sums want how far that is above the safe rate. */
const loanInterest: Blank<Inputs> = { id: "interest", unit: "percent", min: 0, max: 60, by: 0.5, get: (b) => b.riskFreeRate + b.debtSpread, set: (b, v) => ({ ...b, debtSpread: v - b.riskFreeRate }) };

const place: Question = {
  id: "place",
  ownOnly: true,
  list: { first: VALUE.choose, options: [...COUNTRIES.map(({ name }) => ({ value: name, label: name })), { value: ELSEWHERE, label: VALUE.elsewhere }], get: (b) => b.country, set: (b, country) => movedTo(country, b) },
};

const currency: Question = {
  id: "currency",
  ownOnly: true,
  finer: true,
  list: { options: CURRENCIES.map((code) => ({ value: code, label: currencyName(code) })), get: (b) => b.currency, set: (b, code) => ({ ...b, currency: code }) },
  // Someone may have saved a code that isn't in the list.
  said: (b) => currencyName(b.currency),
};

const oneTime: Question = {
  id: "oneTime",
  finer: true,
  blanks: [amount("unusualExpense")],
  tick: { label: VALUE.again, get: (b) => b.includeUnusualExpense, set: (b, on) => ({ ...b, includeUnusualExpense: on }) },
  said: (b, { money }) => (b.unusualExpense === 0 ? money.said(0) : (b.includeUnusualExpense ? VALUE.everyYear : VALUE.leftOut)(money.said(b.unusualExpense * THOUSAND))),
};

export const STEPS: ReadonlyArray<{ lesson: string; questions: readonly Question[] }> = [
  {
    lesson: "session.5_07_estimating_cash_flows",
    questions: [
      place,
      { id: "sales", blanks: [{ ...amount("revenue"), needed: true }] },
      { id: "costs", blanks: [amount("operatingExpenses")] },
      { id: "wear", blanks: [amount("depreciation")] },
      { id: "tax", blanks: [rate("taxRate", 0, 100)], tip: about((c, inside) => TIPS.tax(inside, percent(c.tax))) },
      { id: "equipment", blanks: [amount("equipmentSpending")] },
      { id: "tied", blanks: [amount("workingCapitalIncrease", -MOST)] },
      oneTime,
      currency,
    ],
  },
  {
    lesson: "session.5_08_estimating_growth",
    questions: [
      { id: "growth", blanks: bothYears("growth", "percent", -99, 500, 1), tip: about((c, inside) => TIPS.growth(inside, percent(c.inflation))) },
      { id: "margin", blanks: bothYears("margin", "percent", -200, 100, 1), tip: () => TIPS.margin },
      { id: "laterWear", blanks: bothYears("depreciation", "money", 0, MOST), finer: true },
      { id: "laterEquipment", blanks: bothYears("equipmentSpending", "money", 0, MOST), finer: true },
      { id: "laterTied", blanks: bothYears("workingCapitalIncrease", "money", -MOST, MOST), finer: true },
    ],
  },
  {
    lesson: "session.5_06_costs_of_debt_and_capital",
    questions: [
      { id: "owes", blanks: [amount("debt")] },
      { id: "interest", blanks: [loanInterest], shown: (b) => b.debt > 0, tip: (b) => TIPS.interest(percent(usualLoan(b.country))) },
      { id: "swing", blanks: [rate("beta", 0, 5, 0.1, "number")], picks: { options: VALUE.swings, get: (b) => b.beta, set: (b, beta) => ({ ...b, beta }) }, tip: () => TIPS.swing },
      { id: "safe", blanks: [rate("riskFreeRate", 0, 40, 0.5)], finer: true, tip: about((c, inside) => (c.name === "United States" ? null : TIPS.safe(inside, percent(c.safe), c.safe > findCountry("United States")!.safe))) },
      { id: "extra", blanks: [rate("marketPremium", 0, 30, 0.5)], finer: true, tip: () => TIPS.extra },
      { id: "country", blanks: [rate("countryPremium", 0, 40, 0.5)], finer: true, tip: about((c, inside) => TIPS.country(inside, percent(c.extra))) },
    ],
  },
  {
    lesson: "session.5_09_terminal_value",
    questions: [
      { id: "forever", blanks: [rate("stableGrowth", -20, 40, 0.5)], tip: about((c, inside) => TIPS.forever(inside, percent(c.inflation), percent(c.safe))) },
      { id: "spare", blanks: [amount("excessCash")] },
      { id: "range", blanks: [rate("sensitivity", 0.25, 5, 0.25)], finer: true },
    ],
  },
];

/** The questions in a step that go with these numbers: those everybody gets, or those folded away. */
export const asked = (step: number, mine: boolean, b: Inputs, folded = false): Question[] => STEPS[step].questions.filter((q) => (q.finer ?? false) === folded && (mine || !q.ownOnly) && (q.shown?.(b) ?? true));
/** The first question in a step they haven't been through yet. */
export const waitingIn = (step: number, answered: readonly QuestionId[], b: Inputs): QuestionId | null => asked(step, true, b).find((q) => !answered.includes(q.id))?.id ?? null;
