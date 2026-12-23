// Maths available inside picture formulas. Mirrors core/scene/functions.py 1:1.

/** Round the way people expect (0.5 goes up), identically in Python and the browser. */
export function roundHalfUp(x: number, digits = 0): number {
  const p = 10 ** Math.trunc(digits);
  const r = Math.floor(Math.abs(x) * p + 0.5 + 1e-9) / p;
  return x < 0 ? -r : r;
}

const annuity = (amount: number, rate: number, years: number): number =>
  rate === 0 ? amount * years : (amount * (1 - (1 + rate) ** -years)) / rate;

const growing = (amount: number, growth: number, rate: number, years: number): number =>
  Math.abs(rate - growth) < 1e-9
    ? (amount * years) / (1 + rate)
    : (amount * (1 - ((1 + growth) / (1 + rate)) ** years)) / (rate - growth);

const perp = (amount: number, rate: number, growth = 0): number => (rate > growth ? amount / (rate - growth) : 0);

const npv = (rate: number, flows: number[]): number =>
  flows.reduce((sum, cf, t) => sum + cf / (1 + rate) ** t, 0);

function irr(flows: number[]): number {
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

type NumOrList = number | number[];

export const FUNCTIONS = {
  abs: (x: number) => Math.abs(x),
  min: (...xs: NumOrList[]) => Math.min(...xs.flat()),
  max: (...xs: NumOrList[]) => Math.max(...xs.flat()),
  round: roundHalfUp,
  floor: (x: number) => Math.floor(x),
  ceil: (x: number) => Math.ceil(x),
  sqrt: (x: number) => (x > 0 ? Math.sqrt(x) : 0),
  exp: (x: number) => Math.exp(Math.min(x, 700)),
  ln: (x: number) => (x > 0 ? Math.log(x) : 0),
  clamp: (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi),
  pv: (amount: number, rate: number, years: number) => amount / (1 + rate) ** years,
  fv: (amount: number, rate: number, years: number) => amount * (1 + rate) ** years,
  annuity,
  growing,
  perp,
  npv,
  irr,
  npdf,
  ncdf,
  nq,
  rand,
  gauss: (i: number) => nq(rand(i)),
  call: callValue,
  put: putValue,
  sum: total,
  avg,
  sd,
  median,
  at: (xs: number[], i: number) => (xs.length ? xs[Math.min(Math.max(Math.trunc(i), 0), xs.length - 1)] : 0),
  len: (xs: number[]) => xs.length,
} as const;
