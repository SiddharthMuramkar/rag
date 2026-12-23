// The server and the browser each have a copy of the formula engine. This proves they agree on every published picture,
// at the start and at the far ends of every control. The expected values are written by the Python engine.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Scene, StepLesson } from "@/generated/lesson-steps";
import { LESSON_SLUGS } from "@/generated/lessons";
import type { Value } from "./expr";
import { readScene, takeaway, type Positions } from "./state";
import { fillTemplate } from "./text";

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
