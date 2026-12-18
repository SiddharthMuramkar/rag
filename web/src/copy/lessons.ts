// Learner-visible copy for the Lessons home (/learn). Plain English only:
// "lesson", "step", "short test", "class". Course-authored text (class and
// lesson titles) is never stored here; it comes from the API and is rendered
// inside [data-course-content].

export const LESSONS_PAGE = {
  title: "Lessons",
  metaTitle: "Lessons · Diversified",
  metaDescription: "Pick up where you left off, or open any lesson that is ready for you.",
  loading: "Loading your lessons…",
  classesHeading: "All classes",
  tryAgain: "Try again",
} as const;

export const RESUME_CARD = {
  continueHeading: "Continue where you left off",
  firstHeading: "Start your first lesson",
  continueAction: "Continue",
  startAction: "Start",
  doneHeading: "You've finished every lesson",
  doneLine: "Open any lesson below whenever you'd like to go over it again.",
} as const;

export const LESSON_ROW = {
  finishTest: "Finish your short test",
  opensAfterPrefix: "Opens after you finish",
} as const;

export type LessonsPageStrings = typeof LESSONS_PAGE;
export type ResumeCardStrings = typeof RESUME_CARD;
export type LessonRowStrings = typeof LESSON_ROW;

/**
 * One plain sentence per class, keyed by the class id the API sends
 * (Track.track_id). Written for a newcomer; never the raw course purpose text.
 */
export const CLASS_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "track.1_accounting":
    "How to read a company's financial statements and what the numbers say about it.",
  "track.2_statistics":
    "How to describe, compare and reason about numbers, including chance and uncertainty.",
  "track.3_foundations":
    "The basics of money over time: risk, interest, bonds, shares and inflation.",
  "track.4_corporate_finance":
    "How a business decides what to invest in, how to pay for it and what to give back to its owners.",
  "track.5_valuation": "How to work out what a business is worth, one step at a time.",
  "track.6_investment_philosophies":
    "The main ways people invest, and what each one believes about markets.",
  "track.7_corporate_life_cycle":
    "How a company changes from start-up to decline, and what that means for its value.",
};

/** The plain one-liner for a class, or null when none has been written for it. */
export function classDescription(trackId: string): string | null {
  return Object.hasOwn(CLASS_DESCRIPTIONS, trackId) ? CLASS_DESCRIPTIONS[trackId] : null;
}

/** "4 of 12 lessons done" ("1 of 1 lesson done" when the class has one lesson). */
export function lessonsDone(done: number, total: number): string {
  return `${done} of ${total} ${total === 1 ? "lesson" : "lessons"} done`;
}

/** Plain-text form of the locked-row reason: "Opens after you finish {title}". */
export function opensAfter(previousTitle: string): string {
  return `${LESSON_ROW.opensAfterPrefix} ${previousTitle}`;
}
