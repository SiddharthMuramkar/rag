// Plain labels for mastery levels, lesson status and short-test outcomes.
// Typed against the generated backend types so a new backend value fails typecheck.

import type { SessionOverview } from "@/generated/api";
import type { MasteryLevel } from "@/generated/domain";

export type { MasteryLevel };

/** How a lesson row reads on the Lessons home. */
export type LessonStatus = "done" | "next" | "locked";

export const MASTERY_LABELS: Readonly<Record<MasteryLevel, string>> = {
  unseen: "Not started",
  introduced: "New",
  working: "Practising",
  solid: "Mastered",
};

export const LESSON_STATUS_LABELS: Readonly<Record<LessonStatus, string>> = {
  done: "Done",
  next: "Up next",
  locked: "Locked",
};

export const TEST_LABELS = {
  endsWithTest: "Ends with a short test",
  shortTest: "Short test",
  passed: "You passed",
  notYet: "Not yet",
} as const;

export type TestLabels = typeof TEST_LABELS;

export const MASTERY_LEVELS: readonly MasteryLevel[] = [
  "unseen",
  "introduced",
  "working",
  "solid",
];

export const LESSON_STATUSES: readonly LessonStatus[] = ["done", "next", "locked"];

export function masteryLabel(level: MasteryLevel): string {
  return MASTERY_LABELS[level];
}

export function lessonStatusLabel(status: LessonStatus): string {
  return LESSON_STATUS_LABELS[status];
}

/** Completed wins; otherwise an open lesson is "next" and a closed one "locked". */
export function lessonStatusOf(
  session: Pick<SessionOverview, "completed" | "unlocked">,
): LessonStatus {
  if (session.completed) return "done";
  return session.unlocked ? "next" : "locked";
}

/** "You passed" or "Not yet" for a submitted short test. */
export function testOutcomeLabel(passed: boolean): string {
  return passed ? TEST_LABELS.passed : TEST_LABELS.notYet;
}
