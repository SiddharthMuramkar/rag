// What a finished test says about where to go next.

import type { AssessmentResultView, QuestionResultView } from "@/generated/api";
import type { WhereMissed } from "@/copy/shortTest";
import { lessonHref, LESSONS_HREF, stepHref } from "@/lib/links";

const count = (questions: readonly QuestionResultView[], step: number): number => questions.filter((q) => q.step === step).length;
const stepsOf = (questions: readonly QuestionResultView[]): number[] => [...new Set(questions.map((q) => q.step as number))].sort((a, b) => a - b);

/**
 * Which steps the missed questions come from, and which one to open first: the one behind most of them. When no step
 * stands out it's the earliest, because the later ones build on it.
 */
export function whereMissed(questions: readonly QuestionResultView[]): WhereMissed {
  const missed = questions.filter((q) => !q.correct);
  const steps = stepsOf(missed);
  const most = steps.find((step) => count(missed, step) * 2 > missed.length);
  const start = most ?? steps[0] ?? 1;
  return {
    of: questions.length,
    missed: missed.length,
    blank: missed.filter((q) => q.picked_option_id === null).length,
    steps,
    start,
    title: missed.find((q) => q.step === start)?.step_title ?? "",
    lead: steps.length === 1 ? "all" : most ? "most" : "none",
  };
}

/** What the test showed they can do: the goal of every step whose questions they all got right. */
export function shown(questions: readonly QuestionResultView[]): string[] {
  const missed = stepsOf(questions.filter((q) => !q.correct));
  return stepsOf(questions).filter((step) => !missed.includes(step)).flatMap((step) => questions.find((q) => q.step === step)?.step_goal ?? []);
}

export type MainStep = { to: "step"; step: number; href: string } | { to: "lesson"; href: string; title: string } | { to: "lessons"; href: string };

/** The one button worth pressing now. */
export function mainStep(result: AssessmentResultView): MainStep {
  if (!result.passed) {
    const { start } = whereMissed(result.questions);
    return { to: "step", step: start, href: stepHref(result.session_id, start) };
  }
  if (result.next_session_id) return { to: "lesson", href: lessonHref(result.next_session_id), title: result.next_session_title ?? "" };
  return { to: "lessons", href: LESSONS_HREF };
}

/** Replies to right answers open with "Right.", which only makes sense to somebody who picked it. */
export function asExplanation(reply: string): string {
  const rest = reply.replace(/^(?:That's right|Right|Yes|Exactly)[.,:]\s+/, "");
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
