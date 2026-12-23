// The full version's three pictures: what a share might be worth, where the business's worth goes, and ten years of cash.

import { formula, pathView, picture } from "@/components/value/pictures";
import { WORKBOOK_PICTURES as SAY } from "@/copy/workbook";
import type { Scene } from "@/generated/lesson-steps";
import { computeSensitivityGrid, type FcffInputs, type FcffOutput } from "@/lib/finance/fcffValuator";
import { isLarge, type CompanyWriting } from "./writing";

export interface Worked {
  company: FcffInputs;
  output: FcffOutput;
  writing: CompanyWriting;
}

export interface Range { low: number; middle: number; high: number }

/**
 * What a share is worth when two guesses are a little off at once: people want 0.75 points more back and it keeps 2 points
 * less, or the other way round. Null when there is no answer.
 */
export function rangeOf({ company, output }: Pick<Worked, "company" | "output">): Range | null {
  if (!output.hasAnswer) return null;
  const { cells } = computeSensitivityGrid(company, output, "wacc_margin");
  const [low, middle, high] = [cells[3][1], cells[2][2], cells[1][3]];
  return low === null || middle === null || high === null ? null : { low, middle, high };
}

export function rangeSaid({ low, high }: Range, price: number, writing: CompanyWriting): string {
  const said = high <= 0 ? SAY.nothing
    : low <= 0 ? SAY.upTo(writing.aboutShare(high))
    : writing.aboutShare(low) === writing.aboutShare(high) ? SAY.about(writing.aboutShare(high)) : SAY.between(writing.aboutShare(low), writing.aboutShare(high));
  return said + (price > 0 ? SAY.sells(writing.price.said(price)) : "");
}

/** Past this many times the tallest bar, a line for today's price would flatten the bars, so only the sentence says it. */
const IN_VIEW = 2;

export function rangePicture({ company, writing }: Worked, range: Range): Scene {
  const { low, middle, high } = range;
  const price = company.currentStockPrice;
  const tallest = Math.max(...[low, middle, high].map(Math.abs));
  const bar = (label: string, worth: number) => ({ label, value: formula(worth), tone: worth < 0 ? "red" as const : "violet" as const, note: null });
  return picture(SAY.range(writing.named), {
    kind: "bars", groups: [],
    fmt: `${writing.named ? "n" : "$"}${isLarge(tallest) ? "" : "1"}`,
    items: [bar(SAY.low, low), bar(SAY.middle, middle), bar(SAY.high, high)],
    line: price > 0 && price <= tallest * IN_VIEW ? { value: formula(price), label: SAY.price } : null,
  }, rangeSaid(range, price, writing));
}

/** Dollars are written out in the picture. Anything else is a number of millions, and the title says of what. */
const scaled = (writing: CompanyWriting) => ({ fmt: writing.named ? "n" : "$big", amount: (millions: number) => formula(writing.named ? millions : millions * 1e6), titled: (title: string) => (writing.named ? SAY.inMillions(title, writing.named) : title) });

export function splitPicture({ company, output, writing }: Worked): Scene {
  const { fmt, amount, titled } = scaled(writing);
  const moves = ([
    [SAY.debt, -company.bookDebt],
    [SAY.others, -company.minorityInterests],
    [SAY.cash, company.cash],
    [SAY.holdings, company.crossHoldings],
    [SAY.staff, -output.options.totalOptionValue],
  ] as const).filter(([, change]) => change !== 0);
  const [whole, left] = [output.valueOfOperatingAssets, output.valueOfCommonEquity];
  const view = pathView({ label: SAY.whole, value: amount(whole) }, moves.map(([label, change]) => ({ label, value: amount(change) })), SAY.shareholders, fmt);
  return picture(titled(SAY.split), view, left > 0 ? SAY.splitSaid(writing.about(whole), writing.about(left)) : SAY.splitShort(writing.about(whole)));
}

export function tenYearsPicture({ output, writing }: Worked): Scene {
  const { fmt, amount, titled } = scaled(writing);
  const left = output.projections.map((y) => y.fcff);
  const far = Math.round(output.diagnostics.terminalShareOfOperatingValue * 100);
  return picture(titled(SAY.ten), {
    kind: "timeline", count: "10", first: 1, value: `at([${left.map(amount).join(",")}],i-1)`,
    rate: null, tone: left.some((x) => x < 0) ? "auto" : "violet", fmt, unit: SAY.year, total_label: null,
  }, SAY.from(writing.about(left[0]), writing.about(left[9])) + (far > 0 && far < 100 ? SAY.far(far) : ""));
}
