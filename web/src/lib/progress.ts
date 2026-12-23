// What a learner has done, boiled down from the backend's full answer to what the pages around a lesson need.

import type { CurriculumOverviewResponse } from "@/generated/api";
import type { StepNumber } from "@/generated/lesson-steps";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { PRACTICE_LABS, type PracticeLab } from "@/lib/curriculum/practiceLabs";

export interface Progress {
  /** Every lesson is open, in any order. */
  openAll: boolean;
  /** The lesson the backend would carry on with. */
  resume: string | null;
  /** Finished lessons, newest first. */
  done: readonly string[];
  /** The ones finished in the last few days, too soon to have forgotten. */
  fresh: readonly string[];
  /** Finished practice labs. */
  labsDone: readonly string[];
  /** Lessons and labs that can be opened now. */
  open: readonly string[];
  /** The step reached in each lesson that was begun and not finished. */
  steps: Readonly<Record<string, StepNumber>>;
  /** A short test that was started and not handed in. */
  halfTest: { lesson: string; test: string } | null;
  testsTaken: number;
  /** Lessons whose short test showed a gap that hasn't been closed since. */
  shaky: readonly string[];
}

const FRESH_MS = 3 * 24 * 60 * 60 * 1000;

/** Every lesson of all seven courses, in order. */
export const LESSON_ORDER: readonly string[] = COURSE_CATALOG.flatMap((c) => c.lessons.map((l) => l.id));

/** Progress in a lesson from before it was rewritten has another kind of id, and starts at step 1 again. */
function stepFrom(beatId: string | null): StepNumber {
  const n = Number(beatId?.match(/\.rung_([123])$/)?.[1] ?? 1);
  return n as StepNumber;
}

export function readProgress(data: CurriculumOverviewResponse): Progress {
  const lessons = data.tracks.flatMap((t) => t.modules.flatMap((m) => m.sessions));
  const labs = data.tracks.flatMap((t) => t.labs).filter((l) => l.enabled);
  const half = lessons.findLast((l) => l.in_progress_assessment_id !== null);
  const finishedAt = (l: (typeof lessons)[number]) => (l.completed_at ? Date.parse(l.completed_at) : 0);
  return {
    openAll: data.unlock_all,
    resume: data.resume_session_id,
    // Reversed first, so lessons with no recorded time still come out latest in the course first.
    done: lessons.filter((l) => l.completed).reverse().sort((a, b) => finishedAt(b) - finishedAt(a)).map((l) => l.session.session_id),
    fresh: lessons.filter((l) => l.completed && Date.now() - finishedAt(l) < FRESH_MS).map((l) => l.session.session_id),
    labsDone: labs.filter((l) => l.completed).map((l) => l.lab_id),
    open: [...lessons.filter((l) => l.unlocked).map((l) => l.session.session_id), ...labs.filter((l) => l.unlocked).map((l) => l.lab_id)],
    steps: Object.fromEntries(lessons.filter((l) => l.started && !l.completed).map((l) => [l.session.session_id, stepFrom(l.current_beat_id)])),
    halfTest: half?.in_progress_assessment_id ? { lesson: half.session.session_id, test: half.in_progress_assessment_id } : null,
    testsTaken: lessons.filter((l) => l.assessment_passed !== null).length,
    shaky: lessons.filter((l) => l.assessment_passed === false).map((l) => l.session.session_id),
  };
}

const NOTHING: Progress = { openAll: false, resume: null, done: [], fresh: [], labsDone: [], open: [], steps: {}, halfTest: null, testsTaken: 0, shaky: [] };

/** The same progress with these lessons finished too, counted the way the backend will count them. */
export function withFinished(p: Progress | null, ids: readonly string[]): Progress | null {
  if (ids.length === 0) return p;
  const inOrder = LESSON_ORDER.filter((id) => ids.includes(id));
  const before = p ?? { ...NOTHING, resume: inOrder.at(-1) ?? null };
  const opened = inOrder.flatMap((id) => {
    const next = LESSON_ORDER[LESSON_ORDER.indexOf(id) + 1];
    return [id, ...PRACTICE_LABS.filter((l) => l.after === id).map((l) => l.id), ...(next ? [next] : [])];
  });
  return {
    ...before,
    done: [...[...inOrder].reverse(), ...before.done],
    fresh: [...before.fresh, ...inOrder],
    open: [...before.open, ...opened],
    steps: Object.fromEntries(Object.entries(before.steps).filter(([id]) => !ids.includes(id))),
  };
}

export const isOpen = (p: Progress, id: string): boolean => p.openAll || p.open.includes(id);

/** Where to carry on: the lesson they're in, or the first open one after it that isn't done. Null when all are done. */
export function whereNext(p: Progress): string | null {
  const from = Math.max(LESSON_ORDER.indexOf(p.resume ?? ""), 0);
  const left = [...LESSON_ORDER.slice(from), ...LESSON_ORDER.slice(0, from)].filter((id) => !p.done.includes(id));
  return left.find((id) => isOpen(p, id)) ?? left[0] ?? null;
}

/** The practice lab that goes with the lesson they finished last, unless they've done it. An offer, never a gate. */
export function practiceNow(p: Progress): PracticeLab | null {
  return PRACTICE_LABS.find((l) => l.after === p.done[0] && !p.labsDone.includes(l.id)) ?? null;
}

/** The lesson that has to be finished before a closed lesson or lab opens. */
export function comesFirst(id: string): string | null {
  return PRACTICE_LABS.find((l) => l.id === id)?.after ?? LESSON_ORDER[LESSON_ORDER.indexOf(id) - 1] ?? null;
}
