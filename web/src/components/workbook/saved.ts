// Everything on the page as a file any spreadsheet opens: who and what, ten years line by line, and how it adds up.

import { SAVED as S, TEN_YEARS } from "@/copy/workbook";
import type { ProjectionYear } from "@/lib/finance/fcffValuator";
import { rangeOf, type Worked } from "./pictures";

type Cell = string | number;
const COLUMNS = Object.keys(TEN_YEARS.columns) as Array<keyof typeof TEN_YEARS.columns>;
const RATES = new Set<keyof ProjectionYear>(["revenueGrowth", "operatingMargin", "taxRate", "costOfCapital", "roic"]);

export const yearName = ({ year }: ProjectionYear): string => (year > 10 ? TEN_YEARS.after : String(year));
export const rowsOf = ({ output }: Pick<Worked, "output">): readonly ProjectionYear[] => [...output.projections, output.terminalYear];

const quoted = (cell: Cell): string => { const text = String(cell); return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
const two = (n: number): string => n.toFixed(2);

export function asSpreadsheet({ company, output, writing }: Worked): string {
  const range = rangeOf({ company, output });
  const worth = (n: number | undefined): string => (n === undefined ? S.none : two(n));
  const lines: Cell[][] = [
    [S.company, company.companyName],
    [S.country, output.country.name],
    [S.industry, output.industry.name],
    [S.currency, writing.millions.before ?? ""],
    [S.scale, S.millions],
    [],
    [S.low, worth(range?.low)],
    [S.middle, worth(range?.middle)],
    [S.high, worth(range?.high)],
    [S.price, two(company.currentStockPrice)],
    [],
    [TEN_YEARS.year, ...COLUMNS.map((key) => TEN_YEARS.columns[key])],
    ...rowsOf({ output }).map((y) => [yearName(y), ...COLUMNS.map((key) => (RATES.has(key) ? `${two(y[key] * 100)}%` : two(y[key])))]),
    [],
    [S.tenYears, two(output.pvTenYearFcff)],
    [S.later, two(output.pvTerminalValue)],
    [S.whole, two(output.valueOfOperatingAssets)],
    [S.debt, two(-company.bookDebt)],
    [S.others, two(-company.minorityInterests)],
    [S.cash, two(company.cash)],
    [S.holdings, two(company.crossHoldings)],
    [S.staff, two(-output.options.totalOptionValue)],
    [S.shareholders, two(output.valueOfCommonEquity)],
    [S.shares, two(company.sharesOutstanding)],
  ];
  return lines.map((line) => line.map(quoted).join(",")).join("\n");
}

/** "Northstar Cloud" becomes "northstar-cloud.csv". */
export const fileNameFor = (name: string): string => `${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "company"}.csv`;
