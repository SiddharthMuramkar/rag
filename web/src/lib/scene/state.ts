// Works out what a lesson picture shows for the current control positions. Mirrors core/scene/state.py.

import type { Scene } from "@/generated/lesson-steps";
import { evaluateFormula, type Scope, type Value } from "./expr";
import { roundHalfUp } from "./functions";
import { fillTemplate, formatValue, type Write } from "./text";

export type Positions = Record<string, number | string | boolean>;

/** One legal position per control: unknown names dropped, numbers clamped and snapped to their step. */
export function cleanControls(scene: Scene, raw: Readonly<Positions> = {}): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const c of scene.controls ?? []) {
    const given = Object.hasOwn(raw, c.id) ? raw[c.id] : undefined;
    if (c.type === "slider") {
      const n = typeof given === "number" && !Number.isNaN(given) ? given : c.start;
      if (c.stops?.length) {
        out[c.id] = c.stops.reduce((best, stop) => (Math.abs(stop - n) < Math.abs(best - n) ? stop : best));
        continue;
      }
      const steps = roundHalfUp((Math.min(Math.max(n, c.min), c.max) - c.min) / c.step);
      out[c.id] = roundHalfUp(Math.min(c.min + steps * c.step, c.max), 9);
    } else if (c.type === "switch") {
      out[c.id] = Number(given === undefined || typeof given === "string" ? Boolean(c.start) : Boolean(given));
    } else {
      out[c.id] = typeof given === "string" && c.options.some((o) => o.value === given) ? given : c.start;
    }
  }
  return out;
}

export interface SceneReader {
  scope: Scope;
  /** Evaluate a formula, optionally with extra names such as `x` or `i`. */
  read: (formula: string, extra?: Scope) => Value;
  num: (formula: string, extra?: Scope) => number;
  /** One formula at many values of one name: the points of a curve, the bars of a timeline. */
  along: (formula: string, name: string, values: readonly number[]) => number[];
  text: (template: string) => string;
  /** Writes a number the way this picture's page does. */
  write: Write;
}

/** Evaluate every named value for one set of positions and hand back small helpers for the views. */
export function readScene(scene: Scene, raw: Readonly<Positions> = {}, write: Write = formatValue): SceneReader {
  const scope: Record<string, Value> = cleanControls(scene, raw);
  for (const item of scene.values ?? []) scope[item.id] = evaluateFormula(item.formula, scope);
  const read = (formula: string, extra?: Scope): Value =>
    evaluateFormula(formula, extra ? { ...scope, ...extra } : scope);
  return {
    scope,
    read,
    num: (formula, extra) => {
      const v = read(formula, extra);
      return typeof v === "number" ? v : 0;
    },
    along: (formula, name, values) => {
      const here: Record<string, Value> = { ...scope };
      return values.map((value) => {
        here[name] = value;
        const v = evaluateFormula(formula, here);
        return typeof v === "number" ? v : 0;
      });
    },
    text: (template) => fillTemplate(template, (f) => read(f), write),
    write,
  };
}

/** The one sentence under the picture for its current state, with **bold** marks kept. */
export function takeaway(scene: Scene, reader: SceneReader): string {
  const rule = scene.say.find((s) => s.when == null || Boolean(reader.read(s.when)));
  return rule ? reader.text(rule.text) : "";
}

/** True when the learner has done the one thing the picture asks them to try. */
export const taskDone = (scene: Scene, reader: SceneReader): boolean =>
  scene.task != null && Boolean(reader.read(scene.task.done));
