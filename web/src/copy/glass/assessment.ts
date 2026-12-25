// Restored Liquid Glass copy for the 5-question short test and its result.
// Plain English only — every string value must pass findJargon(text, CHROME_TIERS) === [].

import { TEST_LABELS } from "./labels";

export const TEST_COPY = {
  loading: "Loading your test…",
  /** Followed by the lesson title, which is course text. */
  headingPrefix: `${TEST_LABELS.shortTest} · `,
  calmLine: "Take your time. The tutor steps away during tests.",
  savesAsYouGo: "Your answers save as you go. You can leave and come back later.",
  questionsLabel: "Questions",
  answered: "answered",
  notAnswered: "not answered yet",
  hisOwn: "Adapted from Prof. Damodaran's own test",
  fromEarlierLesson: "From an earlier lesson",
  earlierLessonNote:
    "A quick check from an earlier lesson. Missing it won't hold you back from passing this lesson.",
  repeatNotice:
    "You've seen these practice questions for this lesson before, so some questions here may look familiar.",
  seenBefore: "Seen before",
  previous: "Previous",
  next: "Next",
  finish: "Finish test",
  finishing: "Checking your answers…",
  discard: "Discard this test",
  discardConfirm: "Yes, discard it",
  discardCancel: "Keep going",
  discardWarning: "Your answers will be cleared and this test won't count.",
  discardedTitle: "This test was discarded.",
  discardedBody: "It doesn't count toward your progress. Start a new one whenever you're ready.",
  startNew: "Start a new test",
  preparing: "Getting your test ready…",
  loadErrorTitle: "We couldn't open this test.",
  missing: "We couldn't find this test.",
  tryAgain: "Try again",
  backToLessons: "Back to lessons",
} as const;

export const ANSWER_COPY = {
  choiceLegend: "Choose one answer",
  numberLabel: "Your answer",
  numberPlaceholder: "Type a number",
  unitLabel: "Unit",
  unitPlaceholderDefault: "For example, %, $ or $ million",
  workLabel: "Show your working (optional)",
  workPlaceholder: "Write the steps you used",
  groupPlaceholder: "Choose…",
  explainLabel: "Your answer in your own words",
  explainPlaceholder: "Use the extract above to explain.",
  save: "Save answer",
  saving: "Saving…",
  saved: "Saved",
  pictureUnavailable: "This picture couldn't load. You can move on to the next question.",
} as const;

export const RESULT_COPY = {
  passed: TEST_LABELS.passed,
  notYet: `${TEST_LABELS.notYet}. Review these, then try again`,
  passedBody: "Nice work. You showed you understand this lesson.",
  notYetBody:
    "Look over the notes below, then try the test again from this lesson's practice questions whenever you're ready.",
  reviewListLabel: "What to review next",
  nextLessonOpen: "Your next lesson is open.",
  nextLessonPrefix: "Next lesson: ",
  reviewStep: "Review this step",
  reviewLesson: "Review the lesson",
  reviewWithTutor: "Review with Tutor",
  openingTutor: "Opening tutor…",
  optionalReviewHeading: "Optional review with the tutor",
  earlierLessonReviewPrefix: "From an earlier lesson: ",
  skillsChecked: "Skills checked",
  skillPassed: "Got it",
  skillNotYet: "Not yet",
  retake: "Take the test again",
  retaking: "Starting your retake…",
  backToLessons: "Back to lessons",
  optionalLabBadge: "Optional Real-World Lab",
  optionalLabNote: "Apply this lesson to a real company filing, or move straight to the next lesson.",
  startLabPrefix: "Start ",
} as const;

export type TestCopy = typeof TEST_COPY;
export type AnswerCopy = typeof ANSWER_COPY;
export type ResultCopy = typeof RESULT_COPY;

/** "Question 2 of 5" (1-based). */
export function questionOf(n: number, total: number): string {
  return `Question ${n} of ${total}`;
}

/** Accessible name for a question in the list: "Question 2, answered". */
export function questionNavLabel(n: number, answered: boolean, earlierLesson = false): string {
  const status = answered ? TEST_COPY.answered : TEST_COPY.notAnswered;
  return earlierLesson ? `Question ${n}, ${status}, from an earlier lesson` : `Question ${n}, ${status}`;
}

/** "For example, %" when the item names its unit. */
export function unitPlaceholder(unit: string | null): string {
  return unit ? `For example, ${unit}` : ANSWER_COPY.unitPlaceholderDefault;
}

/** Optional Real-World Lab label for a course (labs never block any lesson or course). */
export function classLabUnlockBadge(classNumber: number): string {
  return `Course ${classNumber} optional lab`;
}

export function classLabUnlockNote(classNumber: number): string {
  return `Apply Course ${classNumber} to a real company filing anytime, or move straight on.`;
}
