// What this device remembers about each lesson: the step, the answers, how each picture was left, and what the backend
// still has to be told.

import type { AskKind, StepAnswer } from "@/generated/classroom";
import type { StepNumber } from "@/generated/lesson-steps";
import type { Positions } from "@/lib/scene/state";

/** Steps 1 to 3, then the wrap-up. */
export type Place = StepNumber | 4;
export type Key = "1" | "2" | "3";
export type Answers = Partial<Record<Key, StepAnswer>>;

/** A question on its way to the tutor. The backend gives the same reply again for the same id. */
export interface Asked {
  id: string;
  step: StepNumber;
  kind: AskKind;
  message: string;
}

export interface Work {
  /** Whose work this is. A shared computer may hold someone else's copy of the same lesson. */
  learner?: string;
  place: Place;
  furthest: StepNumber;
  answers: Answers;
  positions: Partial<Record<Key, Positions>>;
  /** Something here hasn't reached the backend yet. */
  unsent?: boolean;
  /** A question that hasn't been answered yet. */
  asked?: Asked;
  /** Local control positions for breakdown widgets, keyed by turn_id. */
  breakdownPositions?: Record<string, Positions>;
}

export const EMPTY: Work = { place: 1, furthest: 1, answers: {}, positions: {} };
export const KEYS: readonly Key[] = ["1", "2", "3"];

const PREFIX = "diversified:lesson:";
export const storeKey = (id: string): string => PREFIX + id;

/** The saved text as it is, so a page can tell whether anything changed. */
export function storedText(id: string): string | null {
  try {
    return window.localStorage.getItem(storeKey(id));
  } catch {
    return null;
  }
}

// A copy can be damaged, or come from an older version of the page. The backend refuses what a lesson can't have written,
// and would refuse it again at every save, so only what makes sense is kept.
type Found = Record<string, unknown>;
const isFound = (x: unknown): x is Found => typeof x === "object" && x !== null && !Array.isArray(x);
const isWhole = (x: unknown, from: number, to: number): x is number => Number.isInteger(x) && (x as number) >= from && (x as number) <= to;
const isSetting = (x: unknown): boolean => typeof x === "boolean" || Number.isFinite(x) || (typeof x === "string" && x.length <= 40);
const KINDS: readonly unknown[] = ["ask", "simpler", "example", "deeper", "breakdown"];
const SAFE_ID = /^[\w.:-]{1,80}$/;

const perStep = <T>(found: unknown, mend: (part: Found) => T | null): Partial<Record<Key, T>> =>
  Object.fromEntries(KEYS.flatMap((k) => {
    const part = isFound(found) && isFound(found[k]) ? mend(found[k]) : null;
    return part === null ? [] : [[k, part]];
  }));
const mendAnswer = ({ choice, correct, tries }: Found): StepAnswer | null =>
  isWhole(choice, 0, 3) ? { choice, correct: correct === true, tries: isWhole(tries, 1, 99) ? tries : 1 } : null;
const mendPositions = (found: Found): Positions => Object.fromEntries(Object.entries(found).filter(([name, value]) => name.length <= 40 && isSetting(value)).slice(0, 8)) as Positions;
const mendBreakdownPositions = (found: unknown): Record<string, Positions> => {
  if (!isFound(found)) return {};
  const entries: Array<[string, Positions]> = [];
  for (const [turnId, raw] of Object.entries(found)) {
    if (entries.length >= 20) break;
    if (!SAFE_ID.test(turnId) || !isFound(raw)) continue;
    const mended = mendPositions(raw);
    if (Object.keys(mended).length > 0) entries.push([turnId, mended]);
  }
  return Object.fromEntries(entries);
};
const isAsked = (a: unknown): a is Asked =>
  isFound(a) && typeof a.id === "string" && SAFE_ID.test(a.id) && isWhole(a.step, 1, 3) && KINDS.includes(a.kind) && typeof a.message === "string" && a.message.length <= 2000;

export function readWork(text: string | null): Work | null {
  try {
    const w: unknown = text ? JSON.parse(text) : null;
    if (!isFound(w) || typeof w.place !== "number") return null;
    const place = isWhole(w.place, 1, 4) ? w.place : 1;
    const furthest = Math.max(isWhole(w.furthest, 1, 3) ? w.furthest : 1, Math.min(place, 3));
    const breakdownPositions = mendBreakdownPositions(w.breakdownPositions);
    return {
      learner: typeof w.learner === "string" ? w.learner : undefined,
      place: place as Place,
      furthest: furthest as StepNumber,
      answers: perStep(w.answers, mendAnswer),
      positions: perStep(w.positions, mendPositions),
      ...(w.unsent === true ? { unsent: true } : {}),
      ...(isAsked(w.asked) ? { asked: w.asked } : {}),
      ...(Object.keys(breakdownPositions).length > 0 ? { breakdownPositions } : {}),
    };
  } catch {
    return null;
  }
}

export const readStored = (id: string): Work | null => readWork(storedText(id));

export function keepLesson(id: string, work: Work): void {
  try {
    window.localStorage.setItem(storeKey(id), JSON.stringify(work));
  } catch {
    // Private mode or a full disk: the page still has it, and the backend gets it.
  }
}

/** The backend has what was here when this text was read. Anything that changed since then still has to go. */
export function markSent(id: string, text: string | null): void {
  const work = readWork(text);
  if (work?.unsent && storedText(id) === text) keepLesson(id, { ...work, unsent: false });
}

/** The same work, the way the backend takes it. */
export function progressBody(w: Work) {
  return { step: w.furthest, answers: Object.fromEntries(Object.entries(w.answers).map(([k, a]) => [k, a.choice])), positions: w.positions };
}

function storedLessons(): string[] {
  try {
    return Object.keys(window.localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));
  } catch {
    return [];
  }
}

/** Lessons this device saw someone reach the end of, leaving out the ones already known. */
export const finishedHere = (known: readonly string[]): string[] => storedLessons().filter((id) => !known.includes(id) && readStored(id)?.place === 4);

/** Lessons with something the backend hasn't got yet. */
export const unsentLessons = (): string[] => storedLessons().filter((id) => readStored(id)?.unsent);

export const forgetLesson = (id: string): void => window.localStorage.removeItem(storeKey(id));

export const forgetLessons = (): void => storedLessons().forEach(forgetLesson);
