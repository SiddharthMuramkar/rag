// Every step of the sums, in order: once for the table on the page, and once for the file somebody can keep.

import { PICTURES, QUESTIONS_COPY, SUMS, VALUE } from "@/copy/value";
import type { GuidedValuation } from "@/lib/finance/guidedValuation";
import { answerTo } from "./asking";
import { percent, THOUSAND, writingIn } from "./money";
import { plainly, rangeOf, rangeSaid, type Shown } from "./pictures";
import { STEPS } from "./questions";

export interface Line { label: string; amounts: number[]; total?: boolean }

const all = (n: number): number => n * THOUSAND;

export function yearLines({ years, base }: GuidedValuation): Line[] {
  const line = (label: string, amount: (y: (typeof years)[number]) => number, total = false): Line => ({ label, amounts: years.map((y) => all(amount(y))), total });
  const worth = base.timeline?.bars.filter((b) => !b.isTerminal).map((b) => all(b.presentValue ?? 0));
  return [
    line(SUMS.sales, (y) => y.revenue),
    // Years 2 and 3 are set by how much is kept, so what it costs to run is whatever is left over.
    line(SUMS.costs, (y) => y.ebit + y.depreciation - y.revenue),
    line(SUMS.wear, (y) => -y.depreciation),
    line(SUMS.profit, (y) => y.ebit, true),
    line(SUMS.tax, (y) => -y.taxes),
    line(SUMS.wearBack, (y) => y.depreciation),
    line(SUMS.equipment, (y) => -y.equipmentSpending),
    line(SUMS.tied, (y) => -y.workingCapitalIncrease),
    line(SUMS.left, (y) => y.fcff, true),
    ...(worth ? [{ label: SUMS.today, amounts: worth }] : []),
  ];
}

export function addedUp({ inputs, result: { base } }: Pick<Shown, "inputs" | "result">): Line[] {
  if (base.timeline === null || base.operatingValue === null || base.ownerValue === null) return [];
  const line = (label: string, amount: number, total = false): Line => ({ label, amounts: [all(amount)], total });
  return [
    line(SUMS.firstYears, base.timeline.pvOfCashFlows ?? 0),
    line(SUMS.laterYears, base.timeline.pvOfTerminalValue ?? 0),
    line(SUMS.whole, base.operatingValue, true),
    line(SUMS.spare, inputs.excessCash),
    line(SUMS.owes, -inputs.debt),
    line(SUMS.owners, base.ownerValue, true),
  ];
}

export const rangeLines = ({ result, money }: Shown): Array<[string, string]> => rangeOf(result).map(({ rate, worth }) => [SUMS.worthAt(percent(rate)), money.about(worth)]);

/** The whole thing as plain text. */
export function asText(shown: Shown): string {
  const { inputs, result, money } = shown;
  const part = (title: string, lines: string[]): string[] => ["", title, ...lines];
  const answers = STEPS.flatMap((s) => s.questions).filter((q) => (q.id !== "oneTime" || inputs.unusualExpense !== 0) && (q.shown?.(inputs) ?? true));
  return [
    VALUE.title,
    `${PICTURES.worth}: ${plainly(rangeSaid(result, money))}`,
    ...part(SUMS.answers, answers.map((q) => `${QUESTIONS_COPY[q.id].short}: ${answerTo(q, inputs, writingIn(money), VALUE.then)}`)),
    ...part(SUMS.heading, yearLines(result).map((l) => `${l.label}: ${l.amounts.map(money.exact).join(", ")}`)),
    ...part(SUMS.added, addedUp(shown).map((l) => `${l.label}: ${money.exact(l.amounts[0])}`)),
    ...part(SUMS.range, rangeLines(shown).map(([label, worth]) => `${label}: ${worth}`)),
    "",
    VALUE.practice,
    "",
  ].join("\n");
}

/** Hands over a file, made on this device. The mark at the start tells a spreadsheet how to read letters like é. */
export function saveText(text: string, name: string = VALUE.fileName): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", text], { type: `text/${name.endsWith(".csv") ? "csv" : "plain"};charset=utf-8` }));
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
