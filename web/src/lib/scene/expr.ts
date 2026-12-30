// Small, safe formula language behind every lesson picture: the browser's twin of core/scene/expr.py. A formula is read once and becomes
// a function, because a picture works it out hundreds of times while a control moves. parity.test.ts proves both give the same answers.
// Python checks every formula before a lesson is published, so the messages here are short.

import { FUNCTIONS } from "./functions";

export type Value = number | string | number[];
export type Scope = Readonly<Record<string, Value>>;
type Budget = { ops: number };
/** A formula that has been read: hand it named values and it gives the answer. */
type Sum = (scope: Scope, budget: Budget) => Value;
type Token = [kind: "num", val: number] | [kind: "str" | "name" | "op", val: string];

const MAX_EACH_ITEMS = 400;
export const MAX_PARSE_DEPTH = 32;
export const MAX_EACH_TOTAL_OPS = 8000;

export class FormulaError extends Error {}

const TOKEN =
  /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)(%)?|([A-Za-z_]\w*)|"([^"]*)"|(<=|>=|==|!=|[-+*/^()<>,[\]]))/y;

function tokens(src: string): Token[] {
  const out: Token[] = [];
  const text = src.trimEnd();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const [, number, percent, name, words, op] = TOKEN.exec(text) ?? fail(src);
    if (number) out.push(["num", Number(number) / (percent ? 100 : 1)]);
    else if (name) out.push([/^(and|or|not)$/.test(name) ? "op" : "name", name]);
    else if (op) out.push(["op", op]);
    else out.push(["str", words]);
  }
  return out;
}

const fail = (what: string): never => { throw new FormulaError(`Cannot work out "${what}"`); };

/** Pictures never show infinity or NaN: anything unrepresentable becomes 0. */
export const finite = (x: number): number => (Number.isFinite(x) ? x : 0);

const num = (v: Value): number => (typeof v === "number" ? v : fail(String(v)));

const SIGNS: Record<string, (a: number, b: number) => number> = {
  "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => (b ? a / b : 0), "^": (a, b) => a ** b,
};
const COMPARE: Record<string, (a: number, b: number) => boolean> = {
  "<=": (a, b) => a <= b, ">=": (a, b) => a >= b, "==": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, ">": (a, b) => a > b,
};

const signed = (sign: string, a: Sum, b: Sum): Sum => {
  const work = SIGNS[sign];
  return (s, budget) => finite(work(num(a(s, budget)), num(b(s, budget))));
};

/** Reads a formula from the loosest signs, `or`, down to the tightest, `^`. */
function read(src: string): Sum {
  const toks = tokens(src);
  let i = 0;
  let depth = 0;
  const nested = <T,>(work: () => T): T => {
    depth += 1;
    if (depth > MAX_PARSE_DEPTH) throw new FormulaError(`Formula nesting exceeds ${MAX_PARSE_DEPTH} levels`);
    try {
      return work();
    } finally {
      depth -= 1;
    }
  };
  const take = (op: string): boolean => {
    const hit = toks[i]?.[0] === "op" && toks[i][1] === op;
    if (hit) i += 1;
    return hit;
  };
  const expect = (op: string) => { if (!take(op)) fail(src); };
  /** Parts with any of these signs between them, worked out from left to right. */
  const chain = (part: () => Sum, signs: string[], join: (sign: string, a: Sum, b: Sum) => Sum) => (): Sum => {
    let left = part();
    for (;;) {
      const sign = signs.find(take);
      if (!sign) return left;
      left = join(sign, left, part());
    }
  };
  const list = (closer: string): Sum[] => {
    const items: Sum[] = [];
    while (!take(closer)) {
      if (items.length) expect(",");
      items.push(either());
    }
    return items;
  };
  const atom = (): Sum => {
    const [kind, val] = toks[i] ?? fail(src);
    i += 1;
    if (kind === "name") {
      if (!take("(")) return (s) => (Object.hasOwn(s, val) ? s[val] : fail(val));
      const slot = String(toks[i]?.[1] ?? "");
      const slotIsName = toks[i]?.[0] === "name" && toks[i + 1]?.[0] === "op" && toks[i + 1][1] === ",";
      return nested(() => call(val, slot, slotIsName, list(")")));
    }
    if (kind !== "op") return () => val;
    if (val === "[") {
      return nested(() => {
        const items = list("]");
        return (s, budget) => items.map((item) => num(item(s, budget)));
      });
    }
    if (val !== "(") fail(src);
    return nested(() => {
      const inner = either();
      expect(")");
      return inner;
    });
  };
  const power = (): Sum => { const base = atom(); return take("^") ? signed("^", base, nested(unary)) : base; };
  const unary = (): Sum => {
    if (!take("-")) return power();
    const a = nested(unary);
    return (s, budget) => -num(a(s, budget));
  };
  const add = chain(chain(unary, ["*", "/"], signed), ["+", "-"], signed);
  const compare = (): Sum => {
    const a = add();
    const sign = Object.keys(COMPARE).find(take);
    if (!sign) return a;
    const b = add();
    return (s, budget) => {
      const [x, y] = [a(s, budget), b(s, budget)];
      return Number(typeof x === "string" || typeof y === "string" ? (sign === "==") === (x === y) : COMPARE[sign](num(x), num(y)));
    };
  };
  const negated = (): Sum => {
    if (!take("not")) return compare();
    const a = nested(negated);
    return (s, budget) => (num(a(s, budget)) ? 0 : 1);
  };
  const both = chain(negated, ["and"], (_, a, b) => (s, budget) => (num(a(s, budget)) && num(b(s, budget)) ? 1 : 0));
  const either = chain(both, ["or"], (_, a, b) => (s, budget) => (num(a(s, budget)) || num(b(s, budget)) ? 1 : 0));
  const whole = either();
  if (i < toks.length) fail(src);
  return whole;
}

/** `slot` is the first word between the brackets: the name that `each` counts with. */
function call(name: string, slot: string, slotIsName: boolean, args: Sum[]): Sum {
  const [first, second, third] = args;
  if (name === "if") {
    return (s, budget) => {
      if (args.length !== 3) fail(name);
      return num(first(s, budget)) ? second(s, budget) : third(s, budget);
    };
  }
  if (name === "pick") {
    return (s, budget) => {
      if (!args.length) fail(name);
      const key = first(s, budget);
      const k = args.findIndex((a, at) => at % 2 === 1 && at < args.length - 1 && a(s, budget) === key);
      return k > 0 ? args[k + 1](s, budget) : args.length % 2 ? fail(name) : args[args.length - 1](s, budget);
    };
  }
  if (name === "each") {
    return (s, budget) => {
      if (args.length !== 4 || !slotIsName) fail(name);
      const [lo, hi] = [Math.trunc(num(second(s, budget))), Math.trunc(num(third(s, budget)))];
      if (hi - lo >= MAX_EACH_ITEMS) fail(name);
      const here: Record<string, Value> = { ...s, [slot]: lo };
      const out: number[] = [];
      for (let k = lo; k <= hi; k += 1) {
        budget.ops += 1;
        if (budget.ops > MAX_EACH_TOTAL_OPS) {
          throw new FormulaError(`each() exceeded ${MAX_EACH_TOTAL_OPS} total iterations`);
        }
        here[slot] = k;
        out.push(num(args[3](here, budget)));
      }
      return out;
    };
  }
  const fn = Object.hasOwn(FUNCTIONS, name)
    ? (FUNCTIONS as unknown as Record<string, (...values: Value[]) => Value>)[name]
    : null;
  return (s, budget) => {
    if (!fn) throw new FormulaError(`Unknown function "${name}"`);
    try {
      const out = fn(...args.map((a) => a(s, budget)));
      return typeof out === "number" ? finite(out) : out;
    } catch (err) {
      if (err instanceof FormulaError) throw err;
      throw new FormulaError(`Bad arguments for ${name}()`);
    }
  };
}

const known = new Map<string, Sum>();

/** Work out a formula for some named values. True is 1 and false is 0. */
export function evaluateFormula(src: string, scope: Scope): Value {
  let sum = known.get(src);
  if (!sum) known.set(src, (sum = read(src)));
  return sum(scope, { ops: 0 });
}
