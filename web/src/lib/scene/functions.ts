// Maths available inside picture formulas. Mirrors core/scene/functions.py 1:1.

import { FormulaError, type Value } from "./expr";

const asNum = (v: unknown): number => {
  if (typeof v !== "number") throw new FormulaError("Expected a number");
  return v;
};

const asList = (v: unknown): number[] => {
  if (!Array.isArray(v)) throw new FormulaError("Expected a list");
  return v;
};

const checkArity = (args: unknown[], lo: number, hi = lo): void => {
  if (args.length < lo || args.length > hi) throw new FormulaError("Wrong number of arguments");
};

function flattenNums(xs: Value[]): number[] {
  const out: number[] = [];
  for (const item of xs) {
    if (Array.isArray(item)) {
      for (const v of item) {
        if (typeof v !== "number") throw new FormulaError("min/max requires numbers");
        out.push(v);
      }
    } else if (typeof item === "number") {
      out.push(item);
    } else {
      throw new FormulaError("min/max requires numbers");
    }
  }
  if (!out.length) throw new FormulaError("min/max requires at least one number");
  return out;
}

/** Round the way people expect (0.5 goes up), identically in Python and the browser. */
export function roundHalfUp(x: number, digits = 0): number {
  if (!Number.isFinite(x) || !Number.isFinite(digits)) return 0;
  const d = Math.min(Math.max(Math.trunc(digits), -6), 6);
  const p = 10 ** d;
  const scaled = Math.abs(x) * p;
  if (!Number.isFinite(scaled)) return 0;
  const r = Math.floor(scaled + 0.5 + 1e-9) / p;
  if (r === 0) return 0;
  return x < 0 ? -r : r;
}

const pv = (amount: number, rate: number, years: number): number =>
  1 + rate <= 0 ? 0 : amount / (1 + rate) ** years;

const fv = (amount: number, rate: number, years: number): number =>
  1 + rate <= 0 ? 0 : amount * (1 + rate) ** years;

const annuity = (amount: number, rate: number, years: number): number => {
  if (1 + rate <= 0) return 0;
  return rate === 0 ? amount * years : (amount * (1 - (1 + rate) ** -years)) / rate;
};

const growing = (amount: number, growth: number, rate: number, years: number): number => {
  if (1 + rate <= 0) return 0;
  if (Math.abs(rate - growth) < 1e-9) return (amount * years) / (1 + rate);
  const ratio = (1 + growth) / (1 + rate);
  if (ratio <= 0) return 0;
  return (amount * (1 - ratio ** years)) / (rate - growth);
};

const perp = (amount: number, rate: number, growth = 0): number => (rate > growth ? amount / (rate - growth) : 0);

const npv = (rate: number, flows: number[]): number =>
  1 + rate <= 0 ? 0 : flows.reduce((sum, cf, t) => sum + cf / (1 + rate) ** t, 0);

function irr(flows: number[]): number {
  if (flows.length < 2 || !flows.some((cf) => cf > 0) || !flows.some((cf) => cf < 0)) return 0;
  let lo = -0.99;
  let hi = 10;
  if (npv(lo, flows) * npv(hi, flows) > 0) return 0;
  const rising = npv(lo, flows) < 0;
  for (let k = 0; k < 100; k += 1) {
    const mid = (lo + hi) / 2;
    if (npv(mid, flows) < 0 === rising) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const npdf = (x: number): number => Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);

/** A polynomial, its highest power first. */
const poly = (by: readonly number[], x: number): number => by.reduce((sum, k) => sum * x + k, 0);

export function ncdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = npdf(x) * t * poly([1.330274429, -1.821255978, 1.781477937, -0.356563782, 0.31938153], t);
  return x >= 0 ? 1 - tail : tail;
}

const A = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
const B = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572, 1];
const C = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
const D = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416, 1];

export function nq(raw: number): number {
  const p = Math.min(Math.max(raw, 1e-9), 1 - 1e-9);
  if (p < 0.02425 || p > 0.97575) {
    const q = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p)));
    const out = poly(C, q) / poly(D, q);
    return p < 0.5 ? out : -out;
  }
  const q = p - 0.5;
  const r = q * q;
  return (poly(A, r) * q) / poly(B, r);
}

export function rand(i: number): number {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function callValue(s: number, k: number, t: number, r: number, v: number, q = 0): number {
  if (t <= 0 || v <= 0 || s <= 0 || k <= 0) return Math.max(s - k, 0);
  const d1 = (Math.log(s / k) + (r - q + (v * v) / 2) * t) / (v * Math.sqrt(t));
  return s * Math.exp(-q * t) * ncdf(d1) - k * Math.exp(-r * t) * ncdf(d1 - v * Math.sqrt(t));
}

const putValue = (s: number, k: number, t: number, r: number, v: number): number =>
  t > 0 && v > 0 ? callValue(s, k, t, r, v) - s + k * Math.exp(-r * t) : Math.max(k - s, 0);

const total = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const avg = (xs: number[]): number => (xs.length ? total(xs) / xs.length : 0);

function sd(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = avg(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const n1 = (fn: (a: number) => number) => (...args: Value[]) => { checkArity(args, 1); return fn(asNum(args[0])); };
const n3 = (fn: (a: number, b: number, c: number) => number) => (...args: Value[]) => {
  checkArity(args, 3);
  return fn(asNum(args[0]), asNum(args[1]), asNum(args[2]));
};
const l1 = (fn: (xs: number[]) => number) => (...args: Value[]) => { checkArity(args, 1); return fn(asList(args[0])); };

export const FUNCTIONS = {
  abs: n1((x) => Math.abs(x)),
  min: (...xs: Value[]) => flattenNums(xs).reduce((a, b) => (b < a ? b : a)),
  max: (...xs: Value[]) => flattenNums(xs).reduce((a, b) => (b > a ? b : a)),
  round: (...args: Value[]) => {
    checkArity(args, 1, 2);
    return roundHalfUp(asNum(args[0]), args.length === 2 ? asNum(args[1]) : 0);
  },
  floor: n1((x) => Math.floor(x)),
  ceil: n1((x) => Math.ceil(x)),
  sqrt: n1((x) => (x > 0 ? Math.sqrt(x) : 0)),
  exp: n1((x) => Math.exp(Math.min(x, 700))),
  ln: n1((x) => (x > 0 ? Math.log(x) : 0)),
  clamp: n3((x, lo, hi) => Math.min(Math.max(x, lo), hi)),
  pv: n3(pv),
  fv: n3(fv),
  annuity: n3(annuity),
  growing: (...args: Value[]) => {
    checkArity(args, 4);
    return growing(asNum(args[0]), asNum(args[1]), asNum(args[2]), asNum(args[3]));
  },
  perp: (...args: Value[]) => {
    checkArity(args, 2, 3);
    return perp(asNum(args[0]), asNum(args[1]), args.length === 3 ? asNum(args[2]) : 0);
  },
  npv: (...args: Value[]) => { checkArity(args, 2); return npv(asNum(args[0]), asList(args[1])); },
  irr: l1(irr),
  npdf: n1(npdf),
  ncdf: n1(ncdf),
  nq: n1(nq),
  rand: n1(rand),
  gauss: n1((i) => nq(rand(i))),
  call: (...args: Value[]) => {
    checkArity(args, 5, 6);
    return callValue(asNum(args[0]), asNum(args[1]), asNum(args[2]), asNum(args[3]), asNum(args[4]), args.length === 6 ? asNum(args[5]) : 0);
  },
  put: (...args: Value[]) => {
    checkArity(args, 5);
    return putValue(asNum(args[0]), asNum(args[1]), asNum(args[2]), asNum(args[3]), asNum(args[4]));
  },
  sum: l1(total),
  avg: l1(avg),
  sd: l1(sd),
  median: l1(median),
  at: (...args: Value[]) => {
    checkArity(args, 2);
    const xs = asList(args[0]);
    const i = asNum(args[1]);
    return xs.length ? xs[Math.min(Math.max(Math.trunc(i), 0), xs.length - 1)] : 0;
  },
  len: l1((xs) => xs.length),
} as const;
