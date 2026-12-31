// Number formats and sentence templates for lesson pictures. Mirrors core/scene/text.py.

import { finite, FormulaError, type Value } from "./expr";
import { roundHalfUp } from "./functions";

function parseDigits(suffix: string, fallback: number, fmt: string): number {
  if (!suffix) return fallback;
  if (!/^\d+$/.test(suffix)) throw new FormulaError(`Unknown number format "${fmt}"`);
  const d = Number(suffix);
  if (d > 6) throw new FormulaError(`Format precision must be between 0 and 6, got "${fmt}"`);
  return d;
}

type Units = ReadonlyArray<readonly [number, string]>;
const WORDS: Units = [[1e12, " trillion"], [1e9, " billion"], [1e6, " million"]];
const LETTERS: Units = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
/** One unit for a whole column of amounts, so what's printed adds up: what it counts in, its decimals and its name. */
const FIXED: Readonly<Record<string, readonly [number, number, string]>> = { $m: [1e6, 0, " million"], $ms: [1e6, 0, "M"], $b: [1e9, 1, " billion"], $bs: [1e9, 1, "B"] };

function group(x: number, digits: number): string {
  const [whole, frac] = Math.abs(roundHalfUp(x, digits)).toFixed(digits).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? `${grouped}.${frac}` : grouped;
}

function scaledTo(x: number, units: Units): string {
  const size = Math.abs(x);
  for (const [scale, unit] of units) {
    if (roundHalfUp(size) >= scale) {
      const scaled = size / scale;
      return group(scaled, roundHalfUp(scaled, 1) < 100 ? 1 : 0).replace(/\.0$/, "") + unit;
    }
  }
  return group(size, 0);
}

/** Render one value the way a person would write it. */
export function formatValue(value: Value, fmt = "n"): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) throw new FormulaError("Cannot print a list of numbers");
  const plus = fmt.startsWith("+");
  const f = plus ? fmt.slice(1) : fmt;
  const x = finite(value);
  let body: string;
  let shown: number;
  if (f === "s") return group(x, 0);
  if (f === "yr") {
    shown = roundHalfUp(x, 0);
    const years = group(x, 0);
    body = years === "1" ? `${years} year` : `${years} years`;
  } else if (f.startsWith("%")) {
    const d = parseDigits(f.slice(1), 0, fmt);
    body = `${group(x * 100, d)}%`;
    shown = roundHalfUp(x * 100, d);
  } else if (f === "$big" || f === "$bigs") {
    // "$9 billion" where people read, "$9B" where a picture is tight.
    body = `$${scaledTo(x, f === "$big" ? WORDS : LETTERS)}`;
    shown = roundHalfUp(x);
  } else if (f in FIXED) {
    const [scale, d, unit] = FIXED[f];
    shown = roundHalfUp(x / scale, d);
    body = shown ? `$${group(x / scale, d)}${unit}` : "$0";
  } else if (f.startsWith("$")) {
    const d = parseDigits(f.slice(1), 0, fmt);
    body = `$${group(x, d)}`;
    shown = roundHalfUp(x, d);
  } else if (f.startsWith("x")) {
    const d = parseDigits(f.slice(1), 1, fmt);
    body = `${group(x, d)}×`;
    shown = roundHalfUp(x, d);
  } else if (f.startsWith("n")) {
    const d = parseDigits(f.slice(1), 0, fmt);
    body = group(x, d);
    shown = roundHalfUp(x, d);
  } else {
    throw new FormulaError(`Unknown number format "${fmt}"`);
  }
  if (shown < 0) return `−${body}`;
  return plus && shown > 0 ? `+${body}` : body;
}

/** Turns a value into words for people. A page with other money than dollars hands its own to the picture. */
export type Write = (value: Value, fmt: string) => string;

/** The format to use for a row of amounts: spelled out if every one fits in `room` pixels, short if not. */
export function fitFormat(values: readonly number[], fmt: string, room: number, size: number, write: Write = formatValue): string {
  if (!fmt.endsWith("$big")) return fmt;
  return Math.max(...values.map((v) => write(v, fmt).length)) * size * 0.56 <= room ? fmt : `${fmt}s`;
}

const HOLE = /\{([^{}|]+)(?:\|([^{}]+))?\}/g;

/** Replace every {formula|format} in a sentence with its current value. */
export function fillTemplate(template: string, valueOf: (formula: string) => Value, write: Write = formatValue): string {
  return template.replace(HOLE, (_m, formula: string, fmt?: string) => write(valueOf(formula.trim()), (fmt ?? "n").trim()));
}
