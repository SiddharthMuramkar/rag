// The server and the browser each have a copy of the formula engine. This proves they agree on every published picture,
// at the start and at the far ends of every control. The expected values are written by the Python engine.

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SceneErrorBoundary } from "@/components/scene/SceneErrorBoundary";
import { ticks } from "@/components/scene/kit";
import { BridgePic, TimelinePic } from "@/components/scene/views/blocks";
import { CardsPic, ReceiptPic } from "@/components/scene/views/cards";
import { PeoplePic } from "@/components/scene/views/people";
import { DotsPic } from "@/components/scene/views/spread";
import { TowersPic } from "@/components/scene/views/towers";
import type { Scene, StepLesson } from "@/generated/lesson-steps";
import { LESSON_SLUGS } from "@/generated/lessons";
import { evaluateFormula, FormulaError, MAX_EACH_TOTAL_OPS, MAX_PARSE_DEPTH, type Value } from "./expr";
import { roundHalfUp } from "./functions";
import { readScene, takeaway, type Positions } from "./state";
import { fillTemplate, formatValue } from "./text";

type Row = [Positions, string, Value[], string[]];

const FORMULAS = new Set(["value", "x", "y", "lo", "hi", "slope", "base", "count", "chance", "mean", "sd", "split", "on", "win", "rate"]);
const EXTRA = { x: 1.7, i: 3 };
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;

function walk(node: unknown, out: Array<["f" | "t", string]> = []): Array<["f" | "t", string]> {
  if (Array.isArray(node)) {
    for (const v of node) {
      if (typeof v === "string") {
        if (v.includes("{")) out.push(["t", v]);
      } else walk(v, out);
    }
  } else if (node && typeof node === "object") {
    for (const key of Object.keys(node).sort()) {
      const v = (node as Record<string, unknown>)[key];
      if (typeof v !== "string") walk(v, out);
      else if (FORMULAS.has(key)) out.push(["f", v]);
      else if (v.includes("{")) out.push(["t", v]);
    }
  }
  return out;
}

const close = (a: Value, b: Value): boolean => {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => close(v, b[i]));
  return a === b;
};

function check(scene: Scene, rows: Row[]): string[] {
  const parts = walk(scene.view);
  const wrong: string[] = [];
  for (const [at, said, nums, texts] of rows) {
    const r = readScene(scene, at);
    const where = JSON.stringify(at);
    if (takeaway(scene, r) !== said) wrong.push(`${where} says "${takeaway(scene, r)}", expected "${said}"`);
    parts.filter(([k]) => k === "f").forEach(([, f], i) => {
      const got = r.read(f, EXTRA);
      if (!close(got, nums[i])) wrong.push(`${where} ${f} = ${String(got)}, expected ${String(nums[i])}`);
    });
    parts.filter(([k]) => k === "t").forEach(([, t], i) => {
      const got = fillTemplate(t, (f) => r.read(f, EXTRA));
      if (got !== texts[i]) wrong.push(`${where} "${got}", expected "${texts[i]}"`);
    });
  }
  return wrong;
}

describe("lesson pictures show the same numbers in the browser as on the server", () => {
  const expected = read<Record<string, Row[][]>>("../../test/fixtures/scene-values.json");
  it("covers every published lesson", () => expect(Object.keys(expected).sort()).toEqual([...LESSON_SLUGS].sort()));
  it.each(LESSON_SLUGS.map((s) => [s]))("%s", (slug) => {
    const lesson = read<StepLesson>(`../../generated/lessons/${slug}.json`);
    const wrong = lesson.steps.flatMap((s, i) => check(s.scene, expected[slug][i]).map((w) => `step ${s.step}: ${w}`));
    expect(wrong).toEqual([]);
  });
});

function makeScene(view: Scene["view"], values: Scene["values"] = []): Scene {
  return { title: "Test", controls: [], values, view, say: [{ when: null, text: "Done." }], task: null };
}

const noop = () => undefined;

describe("scene engine 15-rule hardening parity (SPEC-v4 §6.3 Layer 1)", () => {
  it("Rules 1-2: guards 1 + rate <= 0, overflow, complex values, and bad arity/types", () => {
    for (const formula of [
      "pv(100, -1, 1)",
      "pv(100, -1.5, 2)",
      "fv(100, -1, 2)",
      "fv(100, -2, 3)",
      "annuity(100, -1, 5)",
      "annuity(100, -1.2, 5)",
      "growing(100, 0.02, -1, 5)",
      "growing(100, 0.02, -1.5, 5)",
      "npv(-1, [-100, 110])",
      "npv(-1.5, [-100, 110])",
      "fv(100, 10, 1000)",
      "1 / 0",
      "growing(100, -2, 1, 0.5)",
      "(-2) ^ 0.5",
    ]) {
      expect(evaluateFormula(formula, {})).toBe(0);
    }
    for (const broken of ["pv(100)", 'abs("text")', "sum(123)", "pick()", "if(1, 2)"]) {
      expect(() => evaluateFormula(broken, {})).toThrow(FormulaError);
    }
  });

  it("Rule 3: clamps roundHalfUp digits to [-6, 6] and guards overflow/non-finite", () => {
    expect(roundHalfUp(1e305, 6)).toBe(0);
    expect(roundHalfUp(Number.POSITIVE_INFINITY, 2)).toBe(0);
    expect(roundHalfUp(Number.NaN, 2)).toBe(0);
    expect(roundHalfUp(12.34, Number.POSITIVE_INFINITY)).toBe(0);
    expect(roundHalfUp(1.23456789, 100)).toBe(1.234568);
    expect(roundHalfUp(12_345_678, -20)).toBe(12_000_000);
    expect(evaluateFormula("round(1e305, 6)", {})).toBe(0);
    expect(Object.is(evaluateFormula("round(-0.0001, 2)", {}), 0)).toBe(true);
  });

  it("Rule 4: returns 0 for empty or one-sided irr() cash flows", () => {
    for (const formula of ["irr([])", "irr([0])", "irr([10, 20])", "irr([-10, -20])", "irr([0, 0, 0])"]) {
      expect(evaluateFormula(formula, {})).toBe(0);
    }
    expect(evaluateFormula("irr([-100, 121])", {}) as number).toBeCloseTo(0.21, 6);
  });

  it("Rule 5: raises FormulaError on empty min/max identically to Python", () => {
    for (const formula of ["min([])", "max([])", "min()", "max()", "min([], [])"]) {
      expect(() => evaluateFormula(formula, {})).toThrow(FormulaError);
    }
    expect(evaluateFormula("min([3, 1], 2)", {})).toBe(1);
    expect(evaluateFormula("max([3, 1], 5)", {})).toBe(5);
  });

  it("Rule 6: enforces MAX_PARSE_DEPTH = 32 without stack overflow", () => {
    expect(MAX_PARSE_DEPTH).toBe(32);
    const okParens = "(".repeat(MAX_PARSE_DEPTH) + "1" + ")".repeat(MAX_PARSE_DEPTH);
    expect(evaluateFormula(okParens, {})).toBe(1);
    const deepParens = "(".repeat(MAX_PARSE_DEPTH + 1) + "1" + ")".repeat(MAX_PARSE_DEPTH + 1);
    expect(() => evaluateFormula(deepParens, {})).toThrow(FormulaError);
    const deepUnary = "-".repeat(MAX_PARSE_DEPTH + 1) + "1";
    expect(() => evaluateFormula(deepUnary, {})).toThrow(FormulaError);
  });

  it("Rule 7: enforces MAX_EACH_TOTAL_OPS = 8000 on nested each() loops", () => {
    expect(MAX_EACH_TOTAL_OPS).toBe(8000);
    expect(evaluateFormula("sum(each(i, 1, 90, sum(each(j, 1, i, 1))))", {})).toBe((90 * 91) / 2);
    expect(() => evaluateFormula("each(i, 1, 100, sum(each(j, 1, 100, 1)))", {})).toThrow(FormulaError);
  });

  it("Rules 8 & 12: validates format precision 0..6 and emits signed yr values", () => {
    expect(formatValue(1.234567, "$6")).toBe("$1.234567");
    expect(formatValue(0.123456, "%6")).toBe("12.345600%");
    for (const bad of ["$7", "$101", "$-1", "%7", "n7", "x7", "$abc", "%1.5"]) {
      expect(() => formatValue(12.34, bad)).toThrow(FormulaError);
    }
    expect(formatValue(-5, "yr")).toBe("−5 years");
    expect(formatValue(5, "+yr")).toBe("+5 years");
    expect(formatValue(-1, "yr")).toBe("−1 year");
    expect(formatValue(0, "yr")).toBe("0 years");
    expect(formatValue(0, "+yr")).toBe("0 years");
    expect(formatValue(1, "+yr")).toBe("+1 year");
  });

  it("Rule 9: strips leading + on ReceiptPic role='minus' lines", () => {
    const view: Extract<Scene["view"], { kind: "receipt" }> = {
      kind: "receipt",
      heading: "Tax bill",
      fmt: "+$",
      lines: [
        { label: "Gross", value: "100", role: "plus", term: null },
        { label: "Tax", value: "30", role: "minus", term: null },
        { label: "Net", value: "70", role: "total", term: null },
      ],
    };
    const { container } = render(createElement(ReceiptPic, { view, r: readScene(makeScene(view)), w: 500, h: 300, onSet: noop }));
    const minusVal = container.querySelector('[data-role="minus"] [data-off="true"]');
    expect(minusVal?.textContent).toBe("−$30");
  });

  it("Rule 11: ticks() stays finite and bounded under 24 entries on extreme ranges", () => {
    for (const [lo, hi] of [
      [-1e308, 1e308],
      [0, 1e308],
      [Number.NaN, 10],
      [10, Number.POSITIVE_INFINITY],
      [5, 5],
      [10, 5],
    ]) {
      const out = ticks(lo, hi);
      expect(out.length).toBeLessThan(24);
      expect(out.every((v) => Number.isFinite(v))).toBe(true);
    }
    expect(ticks(0, 100).length).toBeGreaterThan(1);
  });

  it("Rules 10, 13 & 15: TimelinePic handles rate <= -1 and negative rates, and interpolates labels; BridgePic & TowersPic handle labels, duplicate keys, and 0==0 balance", () => {
    const timelineNeg: Extract<Scene["view"], { kind: "timeline" }> = {
      kind: "timeline",
      count: "3",
      first: 1,
      value: "100",
      rate: "-1",
      tone: "blue",
      fmt: "$",
      unit: "{u}",
      total_label: "{tot}",
    };
    const tScene = makeScene(timelineNeg, [
      { id: "u", formula: '"Period"' },
      { id: "tot", formula: '"Worth today"' },
    ]);
    const tRender = render(createElement(TimelinePic, { view: timelineNeg, r: readScene(tScene), w: 560, h: 300, onSet: noop }));
    expect(tRender.container.textContent).toContain("Period 1");
    expect(tRender.container.textContent).toContain("Worth today");
    expect(tRender.container.textContent).not.toContain("{u}");
    expect(tRender.container.textContent).not.toContain("NaN");

    // Negative rate (-0.5) makes today > full without throwing or clipping domain
    const timelineNegHalf: Extract<Scene["view"], { kind: "timeline" }> = { ...timelineNeg, rate: "-0.5" };
    const tHalf = render(createElement(TimelinePic, { view: timelineNegHalf, r: readScene(tScene), w: 560, h: 300, onSet: noop }));
    expect(tHalf.container.textContent).toContain("$800");

    // BridgePic interpolates end_label through r.text()
    const bridge: Extract<Scene["view"], { kind: "bridge" }> = {
      kind: "bridge",
      start: { label: "Start", value: "100", tone: "blue" },
      moves: [{ label: "Lift", value: "25", tone: "auto" }],
      end_label: "Ending {tag}",
      fmt: "$",
    };
    const bScene = makeScene(bridge, [{ id: "tag", formula: '"Cash"' }]);
    const bRender = render(createElement(BridgePic, { view: bridge, r: readScene(bScene), w: 560, h: 300, onSet: noop }));
    expect(bRender.container.textContent).toContain("Ending Cash");
    expect(bRender.container.textContent).not.toContain("{tag}");

    // TowersPic: duplicate part labels, 0 == 0 balance shows "="
    const zeroTowers: Extract<Scene["view"], { kind: "towers" }> = {
      kind: "towers",
      fmt: "$",
      show_total: true,
      balance: true,
      towers: [
        {
          label: "Left",
          parts: [
            { label: "Cash", value: "0", tone: "blue" },
            { label: "Cash", value: "0", tone: "green" },
          ],
        },
        {
          label: "Right",
          parts: [
            { label: "Debt", value: "0", tone: "amber" },
            { label: "Equity", value: "0", tone: "violet" },
          ],
        },
      ],
    };
    const zRender = render(createElement(TowersPic, { view: zeroTowers, r: readScene(makeScene(zeroTowers)), w: 560, h: 300, onSet: noop }));
    expect(zRender.container.querySelector(".sc-equals")?.textContent).toBe("=");

    // TowersPic: non-zero parts assign data-pattern 0..3 on blocks and mirror on .sc-key i swatches
    const patternedTowers: Extract<Scene["view"], { kind: "towers" }> = {
      kind: "towers",
      fmt: "$",
      show_total: true,
      balance: true,
      towers: [
        {
          label: "Assets",
          parts: [
            { label: "Buildings", value: "100", tone: "blue" },
            { label: "Tiny reserve", value: "2", tone: "green" },
          ],
        },
        {
          label: "Funding",
          parts: [
            { label: "Equity", value: "40", tone: "blue" },
            { label: "Debt", value: "30", tone: "amber" },
            { label: "Leases", value: "20", tone: "red" },
            { label: "Other", value: "12", tone: "violet" },
          ],
        },
      ],
    };
    const pRender = render(createElement(TowersPic, { view: patternedTowers, r: readScene(makeScene(patternedTowers)), w: 560, h: 300, onSet: noop }));
    expect(pRender.container.querySelectorAll('.sc-block[data-pattern="1"]').length).toBeGreaterThan(0);
    expect(pRender.container.querySelectorAll('.sc-block[data-pattern="2"]').length).toBeGreaterThan(0);
    expect(pRender.container.querySelectorAll('.sc-block[data-pattern="3"]').length).toBeGreaterThan(0);
    expect(pRender.container.querySelectorAll('.sc-key i[data-pattern="1"]').length).toBeGreaterThan(0);
  });
});

describe("WCAG 1.4.1 non-color cues, bundle lock, and SceneErrorBoundary (§9.2 & §9.4)", () => {
  it("renders inline win mark + sr-only label on CardsPic, group cues on PeoplePic, and hollow/solid cues on DotsPic", () => {
    const cards: Extract<Scene["view"], { kind: "cards" }> = {
      kind: "cards",
      cards: [
        { title: "Winner", big: "12%", lines: ["Line"], tone: "green", icon: null, win: "1" },
        { title: "Runner-up", big: "6%", lines: ["Line"], tone: "blue", icon: null, win: "0" },
      ],
    };
    const cRender = render(createElement(CardsPic, { view: cards, r: readScene(makeScene(cards)), w: 560, h: 300, onSet: noop }));
    expect(cRender.container.querySelectorAll(".sc-win-mark")).toHaveLength(1);
    expect(cRender.container.querySelector(".sr-only")?.textContent).toBe("Meets the mark");

    const people: Extract<Scene["view"], { kind: "people" }> = {
      kind: "people",
      total: 10,
      icon: "person",
      groups: [
        { label: "One", count: "4", tone: "blue" },
        { label: "Two", count: "3", tone: "amber" },
        { label: "Three", count: "3", tone: "red" },
      ],
    };
    const pRender = render(createElement(PeoplePic, { view: people, r: readScene(makeScene(people)), w: 560, h: 300, onSet: noop }));
    expect(pRender.container.querySelectorAll('.sc-figure[data-group="1"]').length).toBeGreaterThan(0);
    expect(pRender.container.querySelectorAll(".sc-count-swatch")).toHaveLength(3);

    const dots: Extract<Scene["view"], { kind: "dots" }> = {
      kind: "dots",
      count: 10,
      value: "i - 5",
      axis: { label: "Score", lo: "-6", hi: "6", fmt: "n" },
      split: "0",
      low_label: "Below",
      high_label: "Above",
      low_tone: "red",
      high_tone: "green",
    };
    const dRender = render(createElement(DotsPic, { view: dots, r: readScene(makeScene(dots)), w: 560, h: 300, onSet: noop }));
    expect(dRender.container.querySelectorAll('circle[data-side="low"]').length).toBeGreaterThan(0);
    expect(dRender.container.querySelectorAll('circle[data-side="high"]').length).toBeGreaterThan(0);
    expect(dRender.container.querySelectorAll(".sc-end-swatch")).toHaveLength(2);
  });

  it("SceneErrorBoundary catches render errors without stack traces, invokes return callback, and resets on resetKey", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const onReturn = vi.fn();
    function Boom({ broken }: { broken: boolean }) {
      if (broken) throw new Error("SECRET_STACK_DETAIL_991");
      return createElement("div", { "data-testid": "ok" }, "Recovered");
    }
    const { container, rerender } = render(
      createElement(SceneErrorBoundary, { resetKey: "v1", onReturn }, createElement(Boom, { broken: true })),
    );
    expect(container.textContent).not.toContain("SECRET_STACK_DETAIL_991");
    const btn = container.querySelector<HTMLButtonElement>("button.scene-fallback-btn");
    expect(btn?.textContent).toBe("Return to lesson widget");
    fireEvent.click(btn!);
    expect(onReturn).toHaveBeenCalledTimes(1);

    rerender(createElement(SceneErrorBoundary, { resetKey: "v2", onReturn }, createElement(Boom, { broken: false })));
    expect(container.querySelector('[data-testid="ok"]')?.textContent).toBe("Recovered");
    errSpy.mockRestore();
  });

  it("keeps SceneView.tsx and SceneErrorBoundary.tsx free of lucide-react and @/lib/cn imports", () => {
    for (const rel of ["../../components/scene/SceneView.tsx", "../../components/scene/SceneErrorBoundary.tsx"]) {
      const src = readFileSync(new URL(rel, import.meta.url), "utf8");
      expect(src).not.toMatch(/from\s+["']lucide-react["']/);
      expect(src).not.toMatch(/from\s+["']@\/lib\/cn["']/);
    }
  });
});
