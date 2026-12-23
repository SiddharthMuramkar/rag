// What this device remembers about each lesson: the step, the answers and how each picture was left.

import type { StepAnswer } from "@/generated/classroom";
import type { StepNumber } from "@/generated/lesson-steps";
import type { Positions } from "@/lib/scene/state";

/** Steps 1 to 3, then the wrap-up. */
export type Place = StepNumber | 4;
export type Key = "1" | "2" | "3";
export type Answers = Partial<Record<Key, StepAnswer>>;

export interface Work {
  /** Whose work this is. A shared computer may hold someone else's copy of the same lesson. */
  learner?: string;
  place: Place;
  furthest: StepNumber;
  answers: Answers;
  positions: Partial<Record<Key, Positions>>;
}

export const EMPTY: Work = { place: 1, furthest: 1, answers: {}, positions: {} };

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

export function readWork(text: string | null): Work | null {
  try {
    const w = text ? (JSON.parse(text) as Partial<Work>) : null;
    if (!w || typeof w.place !== "number") return null;
    const clampStep = (n: unknown, max: number) => Math.min(Math.max(Math.trunc(Number(n)) || 1, 1), max);
    return { learner: typeof w.learner === "string" ? w.learner : undefined, place: clampStep(w.place, 4) as Place, furthest: clampStep(w.furthest, 3) as StepNumber, answers: w.answers ?? {}, positions: w.positions ?? {} };
  } catch {
    return null;
  }
}

export const readStored = (id: string): Work | null => readWork(storedText(id));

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

export const forgetLesson = (id: string): void => window.localStorage.removeItem(storeKey(id));

export const forgetLessons = (): void => storedLessons().forEach(forgetLesson);
