// A real lesson's test for the component tests: open, as the server hands it over, and finished, as it hands it back.

import { readFileSync } from "node:fs";
import type { AssessmentAttemptView, AssessmentResultView, QuestionResultView } from "@/generated/api";
import type { StepLesson } from "@/generated/lesson-steps";

export const LESSON = JSON.parse(readFileSync("../content/lessons/1_02_income_statements.json", "utf8")) as StepLesson;
export const TEST_ID = "asmt.first";

const itemId = (n: number): string => `item.1_02_income_statements_t${n + 1}`;
const options = (n: number) => LESSON.test[n].choices.map((choice, i) => ({ option_id: `opt_${i + 1}`, label: choice.text }));

/** An open test. `saved` holds the answers already saved, as question number to answer number, both from 0. */
export function openTest(saved: Record<number, number> = {}, over: Partial<AssessmentAttemptView> = {}): AssessmentAttemptView {
  return {
    assessment_id: TEST_ID,
    session_id: LESSON.session_id,
    session_title: "When a sale counts, and what it cost",
    status: "in_progress",
    items: LESSON.test.map((question, n) => ({ item_id: itemId(n), prompt: question.prompt, options: options(n), his_own: question.his_own })),
    draft_answers: Object.fromEntries(
      Object.entries(saved).map(([n, i]) => [itemId(Number(n)), { item_id: itemId(Number(n)), answer: { selected_option_id: `opt_${i + 1}` }, answered_at: "2026-12-22T10:01:00Z" }]),
    ),
    ...over,
  };
}

/** How one question went: right, missed, or left blank. */
export type Mark = "right" | "missed" | "blank";

/** One explained question. Give a step to pretend it comes from another one. */
export function question(n: number, mark: Mark, from = LESSON.test[n].step): QuestionResultView {
  const { prompt, choices, his_own } = LESSON.test[n];
  const right = choices.findIndex((c) => c.correct);
  const picked = mark === "blank" ? null : mark === "right" ? right : choices.findIndex((c) => !c.correct);
  const step = LESSON.steps[from - 1];
  return {
    item_id: itemId(n),
    prompt,
    answers: options(n),
    picked_option_id: picked === null ? null : `opt_${picked + 1}`,
    right_option_id: `opt_${right + 1}`,
    correct: mark === "right",
    reply_to_pick: picked === null ? null : choices[picked].reply,
    reply_to_right: choices[right].reply,
    his_own,
    session_id: LESSON.session_id,
    step: from,
    step_title: step.title,
    step_goal: step.goal,
  };
}

/** A finished test, one mark per question. */
export function finished(marks: readonly Mark[], over: Partial<AssessmentResultView> = {}): AssessmentResultView {
  const questions = marks.map((mark, n) => question(n, mark));
  return {
    assessment_id: TEST_ID,
    session_id: LESSON.session_id,
    session_title: "When a sale counts, and what it cost",
    submitted_at: "2026-12-22T10:09:00Z",
    passed: questions.filter((q) => q.correct).length * 3 >= marks.length * 2,
    questions,
    next_session_id: "session.1_03_balance_sheets",
    next_session_title: "What a business owns, and what it owes",
    next_lab_milestone: null,
    ...over,
  };
}
