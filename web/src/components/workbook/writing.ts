// How a company's numbers are written: amounts in millions, the price of a share, rates and counts.

import type { Writing } from "@/components/value/asking";
import { decimal, percent, roughly, signed } from "@/components/value/money";
import { WORKBOOK } from "@/copy/workbook";

const MILLION = 1e6;
const upTo = (digits: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: digits });
const [whole, tenths, cents] = [upTo(0), upTo(1), upTo(2)];

export interface CompanyWriting extends Writing {
  /** What an amount in millions comes to, for an estimate: "SAR 38 billion". */
  about: (millions: number) => string;
  /** A share's worth, for an estimate. Nobody can guess one to the cent. */
  aboutShare: (worth: number) => string;
  /** Null for dollars, which a picture can write. Any other currency goes in its title. */
  named: string | null;
}

export function writingFor(currency: string): CompanyWriting {
  const symbol = currency.trim();
  const put = (format: Intl.NumberFormat) => (n: number): string => `${n < 0 ? "−" : ""}${symbol}${symbol.length > 1 ? " " : ""}${format.format(Math.abs(n))}`;
  const millions = { before: symbol, after: WORKBOOK.million, said: (n: number) => `${put(tenths)(n)} ${WORKBOOK.million}` };
  return {
    money: millions,
    millions,
    price: { before: symbol, said: put(cents) },
    count: { after: WORKBOOK.million, said: (n) => `${tenths.format(n)} ${WORKBOOK.million}` },
    percent: { after: "%", said: (n) => `${decimal(n)}%` },
    number: { said: decimal },
    years: { said: WORKBOOK.years },
    about: (n) => roughly(n * MILLION, put(tenths)),
    aboutShare: (worth) => put(isLarge(worth) ? whole : tenths)(worth),
    named: symbol === "$" ? null : symbol,
  };
}

/** From ten up, a share's worth is whole. Below that, one decimal says something. */
export const isLarge = (worth: number): boolean => Math.abs(worth) >= 10;

/** A column of shares' worths, all as exact as the one in the middle. The heading says which currency. */
export function likeEachOther(middle: number): (worth: number) => string {
  const digits = isLarge(middle) ? 0 : 1;
  const format = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (worth) => signed(format.format(worth || 0));
}

/** A share of one, as the percentage people read. */
export const share = (part: number): string => percent(part * 100);
