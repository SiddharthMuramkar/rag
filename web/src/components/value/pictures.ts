// The four pictures and what they say, built from the sums the way a lesson's picture is written: data for SceneView.

import { PICTURES as SAY, type QuestionId } from "@/copy/value";
import type { Scene, SceneView, Tone } from "@/generated/lesson-steps";
import type { GuidedValuation } from "@/lib/finance/guidedValuation";
import { percent, rough, THOUSAND, type Money } from "./money";
import { waitingIn, type Inputs } from "./questions";

/** A lesson picture with one thing to say and nothing to move. */
export const picture = (title: string, view: SceneView, say: string): Scene => ({ title, controls: [], values: [], view, say: [{ when: null, text: say }], task: null });

/** A number as a picture's formula. */
export const formula = (n: number): string => String(Math.round((Number.isFinite(n) ? n : 0) * 1000) / 1000);
const amount = (thousands: number): string => formula(thousands * THOUSAND);

interface Block { label: string; value: string }

/** From one amount to another, step by step. With no steps between them the drawing would have no height, so it's one bar. */
export function pathView(start: Block, steps: readonly Block[], end: string, fmt: string): SceneView {
  return steps.length === 0
    ? { kind: "bars", line: null, groups: [], fmt, items: [{ ...start, tone: "blue", note: null }] }
    : { kind: "bridge", start: { ...start, tone: "blue" }, moves: steps.map((s) => ({ ...s, tone: "auto" })), end_label: end, fmt };
}

/**
 * Everything that pulls a year's sales down to what's left. Wear and tear isn't here: no cash leaves for it. A business of
 * their own is drawn as they describe it, so nothing is taken off before they've said so.
 */
function cash({ inputs, result, money, answered }: Shown): Scene {
  const [year] = result.years;
  const taken = ([
    ["costs", SAY.costs, inputs.operatingExpenses],
    ["oneTime", SAY.oneTime, inputs.includeUnusualExpense ? inputs.unusualExpense : 0],
    ["tax", SAY.tax, year.taxes],
    ["equipment", SAY.equipment, inputs.equipmentSpending],
    ["tied", SAY.tied, inputs.workingCapitalIncrease],
  ] as const).filter(([id, , off]) => answered.includes(id) && off !== 0);
  const finished = waitingIn(0, answered, inputs) === null;
  const left = (finished ? year.fcff : taken.reduce((rest, [, , off]) => rest - off, inputs.revenue)) * THOUSAND;
  const view = pathView({ label: SAY.sales, value: amount(inputs.revenue) }, taken.map(([, label, off]) => ({ label, value: amount(-off) })), SAY.left, "$");
  return picture(SAY.cash, view, left <= 0 ? SAY.cashShort(money.exact(-left)) : (finished ? SAY.cashLeft : SAY.cashSoFar)(money.exact(inputs.revenue * THOUSAND), money.exact(left)));
}

function years({ result, money }: Shown): Scene {
  // The first year is what they told us. The other two are guesses, and get rounded like any guess.
  const left = result.years.map((y, n) => (n === 0 ? Math.round(y.fcff * THOUSAND) : rough(y.fcff * THOUSAND, 3)));
  const [first, last] = [left[0], left[2]];
  const said = last <= 0 ? SAY.yearsShort(money.exact(-last))
    : left.every((x) => x === first) ? SAY.yearsSame(money.exact(first))
    : last > first ? SAY.yearsUp(money.exact(first), money.exact(last)) : SAY.yearsDown(money.exact(first), money.exact(last));
  return picture(SAY.years, {
    kind: "timeline", count: "3", first: 1, value: `at([${left.map(formula).join(",")}], i-1)`,
    rate: null, tone: left.some((x) => x < 0) ? "auto" : "violet", fmt: "$", unit: SAY.year, total_label: null,
  }, said);
}

function wanted({ result }: Shown): Scene {
  const bar = (label: string, rate: number | null, tone: Tone) => ({ label, value: formula((rate ?? 0) / 100), tone, note: null });
  const [owners, all] = [bar(SAY.owners, result.costOfEquity, "blue"), bar(SAY.together, result.wacc, "violet")];
  const { borrowed } = result;
  const back = percent(result.wacc ?? 0);
  return picture(SAY.wanted, {
    kind: "bars", line: null, groups: [], fmt: "%1",
    items: borrowed > 0 ? [bar(SAY.bank, result.afterTaxCostOfDebt, "amber"), owners, all] : [owners],
  }, borrowed === 0 ? SAY.wantedOwners(back) : borrowed >= 100 ? SAY.wantedLenders(back) : SAY.wantedBoth(percent(Math.max(1, Math.round(borrowed))), back));
}

/** The owners' part at each return in the range, leaving out any that has no answer. */
export function rangeOf(result: GuidedValuation): Array<{ rate: number; worth: number }> {
  return result.scenarios.flatMap((s) => (s.ownerValue === null || s.discountRate === null ? [] : [{ rate: s.discountRate, worth: s.ownerValue * THOUSAND }]));
}

export function rangeSaid(result: GuidedValuation, money: Money): string {
  const worths = rangeOf(result).map((r) => r.worth);
  const [low, high] = [Math.min(...worths), Math.max(...worths)];
  if ((result.base.operatingValue ?? 0) <= 0) return SAY.usesCash;
  if (high <= 0) return SAY.owesMore;
  if (low <= 0) return SAY.upTo(money.about(high));
  return money.about(low) === money.about(high) ? SAY.about(money.about(high)) : SAY.range(money.about(low), money.about(high));
}

function worth({ result, money }: Shown): Scene {
  return picture(SAY.worth, {
    kind: "bars", line: null, groups: [], fmt: "$big",
    // An estimate is drawn as rounded as it is said, or the picture would look surer than the sentence.
    items: rangeOf(result).map(({ rate, worth: w }) => ({ label: SAY.ifThey(percent(rate)), value: formula(rough(w)), tone: w < 0 ? "red" : "violet", note: null })),
  }, rangeSaid(result, money));
}

export interface Shown {
  inputs: Inputs;
  result: GuidedValuation;
  money: Money;
  answered: readonly QuestionId[];
}

const BY_STEP = [cash, years, wanted, worth];

/** The picture for a step, or null when there is nothing to draw yet. */
export function pictureFor(step: number, shown: Shown): Scene | null {
  if (step < 2 && shown.inputs.revenue <= 0) return null;
  if (step === 3 && shown.result.issue !== null) return null;
  return BY_STEP[step](shown);
}

/** The same sentence without its bold marks. */
export const plainly = (said: string): string => said.replaceAll("**", "");
