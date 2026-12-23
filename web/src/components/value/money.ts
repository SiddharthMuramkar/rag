// Writes amounts and rates the way a person would. The sums keep amounts in thousands. Everything on the page is whole.

import { COUNTRIES } from "@/lib/finance/countries";
import { formatValue } from "@/lib/scene/text";
import type { Value } from "@/lib/scene/expr";
import type { Unit, Writing } from "./asking";

export const THOUSAND = 1000;

const names = new Intl.DisplayNames(["en"], { type: "currency", fallback: "code" });
export const currencyName = (code: string): string => names.of(code) ?? code;

/** Offered in the list, by name. Any other three-letter code someone saved earlier still works. */
export const CURRENCIES: readonly string[] = [...new Set(COUNTRIES.map((c) => c.currency))].sort((a, b) => currencyName(a).localeCompare(currencyName(b)));

type Sizes = ReadonlyArray<readonly [number, string]>;
const MILLIONS: Sizes = [[1e12, " trillion"], [1e9, " billion"], [1e6, " million"]];
const LAKHS: Sizes = [[1e7, " crore"], [1e5, " lakh"]];
/** Where people count in lakhs and crores, and group digits that way: 12,00,000. */
const IN_LAKHS = ["INR", "PKR", "BDT", "NPR", "LKR"];
const typedSizes: Readonly<Record<string, number>> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9, lac: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 };

/** Only the figures that matter, so an estimate never looks surer than it is: 1,454,230 becomes 1,500,000. */
export function rough(amount: number, figures = 2): number {
  if (amount === 0 || !Number.isFinite(amount)) return 0;
  const size = 10 ** (Math.floor(Math.log10(Math.abs(amount))) - figures + 1);
  return Math.round(amount / size) * size;
}

/** An estimate, in words from a million up: "1.5 million", "450,000". `write` adds the currency. */
export function roughly(amount: number, write: (n: number) => string, figures = 2, sizes: Sizes = MILLIONS): string {
  const near = rough(amount, figures);
  const unit = sizes.find(([size]) => Math.abs(near) >= size);
  return unit ? write(near / unit[0]) + unit[1] : write(near);
}

export interface Money {
  /** "$", "€", or "" for a currency this browser can't name. */
  symbol: string;
  /** "$600,000" */
  exact: (amount: number) => string;
  /** "$1.5 million" or "$450,000": for anything that is an estimate. */
  about: (amount: number) => string;
  /** One figure more, "$1.45 million", for amounts somebody might add up. */
  close: (amount: number) => string;
  /** "600,000", for the box it's typed in. Its symbol stands beside it. */
  typed: (amount: number) => string;
  /** Writes the amounts in a picture, which on its own only knows dollars. */
  inPicture: (value: Value, fmt: string) => string;
}

/** A formatter for one currency, or for plain numbers when the code isn't one a browser knows. */
function writer(code: string, decimals: number): Intl.NumberFormat {
  const locale = IN_LAKHS.includes(code) ? "en-IN" : "en-US";
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: decimals });
  } catch {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: decimals });
  }
}

/** A real minus sign, not a hyphen. */
export const signed = (text: string): string => text.replace("-", "−");

export function moneyIn(code: string): Money {
  const [whole, tenths, hundredths] = [0, 1, 2].map((decimals) => writer(code, decimals));
  const sizes = IN_LAKHS.includes(code) ? LAKHS : MILLIONS;
  // Rounding a small loss would otherwise print "-0".
  const exact = (amount: number): string => signed(whole.format(Math.round(amount) || 0));
  const about = (amount: number): string => roughly(amount, (n) => signed(tenths.format(n)), 2, sizes);
  return {
    symbol: whole.formatToParts(0).find((p) => p.type === "currency")?.value ?? "",
    exact,
    about,
    close: (amount) => roughly(amount, (n) => signed(hundredths.format(n)), 3, sizes),
    typed: (amount) => signed(whole.formatToParts(Math.round(amount) || 0).filter((p) => p.type !== "currency" && p.type !== "literal").map((p) => p.value).join("")),
    inPicture: (value, fmt) => {
      const plus = fmt.startsWith("+");
      if (typeof value !== "number" || !/^\+?\$/.test(fmt)) return formatValue(value, fmt);
      const text = fmt.includes("big") ? about(value) : exact(value);
      return plus && Math.round(value) > 0 ? `+${text}` : text;
    },
  };
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const twoDecimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const percent = (rate: number): string => signed(`${oneDecimal.format(rate)}%`);
export const decimal = (n: number): string => signed(twoDecimals.format(n));

/** How any other number looks in the box it's typed in. */
export const inBox = (value: number, digits = 2): string => signed((digits === 1 ? oneDecimal : twoDecimals).format(value || 0));

/** In a rate, a comma can only be a decimal point. Anywhere else it stands between thousands. */
const isSmall = (unit: Unit): boolean => unit === "percent" || unit === "number" || unit === "years";

/** What someone typed, or null when it isn't a number. "$1,200", "12k", "1.5 million", "2 lakh", "4.5%" and "4,5%" all work. */
export function readNumber(typed: string, unit: Unit): number | null {
  const tidy = typed.toLowerCase().replace("−", "-").replace(/[\p{Sc}\s%]/gu, "");
  const found = /^(-?(?:\d+\.?\d*|\.\d+))([a-z]*)$/.exec(isSmall(unit) ? tidy.replace(",", ".") : tidy.replaceAll(",", ""));
  if (!found) return tidy === "" ? 0 : null;
  const size = found[2] === "" ? 1 : unit === "money" ? typedSizes[found[2]] : undefined;
  return size === undefined ? null : Number(found[1]) * size;
}

/** One press of Less or More, which always lands on a round number. */
export function nudged(value: number, by: number, up: boolean): number {
  const at = value / by;
  return Math.round((up ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1) * by * 1e6) / 1e6;
}

/** How the four steps write each kind of number. */
export const writingIn = (money: Money): Writing => {
  const plain = { said: decimal };
  return { money: { before: money.symbol, said: money.exact, typed: money.typed }, percent: { after: "%", digits: 1, said: percent }, number: plain, years: plain, millions: plain, price: plain, count: plain };
};
