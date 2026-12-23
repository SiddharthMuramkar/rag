// What this device remembers about each practice: the page, the answers, the pictures, and what was decided.
// The names start differently from a lesson's, because anything named like a lesson counts as one.

import { EMPTY, readWork, type Work } from "./lessonMemory";

export interface PracticeWork extends Work {
  /** What they decided, in the order the page asks. */
  calls: readonly string[];
  /** What would change their mind: one of our ideas, or their own words. */
  changeMind: string;
  /** "unsent" until the backend has what they decided. */
  decision: "none" | "unsent" | "sent";
}

export const NOTHING_YET: PracticeWork = { ...EMPTY, calls: [], changeMind: "", decision: "none" };

const PREFIX = "diversified:practice:";
const nameOf = (labId: string, ticker: string): string => `${PREFIX}${labId}:${ticker}`;

export function readPractice(labId: string, ticker: string): PracticeWork | null {
  try {
    const text = window.localStorage.getItem(nameOf(labId, ticker));
    const work = readWork(text);
    if (!work || !text) return null;
    const { calls, changeMind, decision } = JSON.parse(text) as Partial<PracticeWork>;
    return {
      ...work,
      calls: Array.isArray(calls) ? calls.map(String) : [],
      changeMind: typeof changeMind === "string" ? changeMind : "",
      decision: decision === "sent" || decision === "unsent" ? decision : "none",
    };
  } catch {
    return null;
  }
}

export function keepPractice(labId: string, ticker: string, work: PracticeWork): void {
  try {
    window.localStorage.setItem(nameOf(labId, ticker), JSON.stringify(work));
  } catch {
    // Private mode or a full disk: the page still has it, and the backend gets the decision.
  }
}

/** Clears this device of every practice. The backend keeps the decisions. */
export function forgetPractices(): void {
  for (const name of Object.keys(window.localStorage)) if (name.startsWith(PREFIX)) window.localStorage.removeItem(name);
}
