// Learner-visible copy for /progress and /history (W1-D).
// Never "ledger", "stored vs effective", "decay schedule" or "certified".
// Every string here must pass assertNoJargon (see src/copy/bannedJargon.json).

export const PROGRESS_COPY = {
  title: "Your progress",
  intro: "See how far you've come and what's worth another look.",
  loading: "Loading your progress…",
  conceptMapHeading: "Concept Map",
  conceptMapIntro: "See how ideas connect across all seven courses and which ones open next.",
  openConceptMap: "Open Concept Map",
  conceptMapStats: {
    totalIdeas: "Total ideas",
    mastered: "Mastered",
    practicing: "Practicing",
    refresh: "Worth a refresh",
  },
  briefsHeading: "Decision Brief timeline",
  briefsIntro:
    "Your written calls across Real-World Labs, kept in order as your analysis deepens.",
  briefsEmpty:
    "Complete Lab 1.1 to choose your Anchor Company and save your first Decision Brief here.",
  anchorCompanyLabel: "Anchor Company",
  versusLabel: "vs",
  verdictLabel: "Your call",
  falsifierLabel: "What would change your mind",
  baselineLabel: "Baseline snapshot",
  classesHeading: "Your courses",
  whatYouKnow: "What you know",
  whatYouKnowIntro: "Each idea from the course, and how well you know it so far.",
  refreshHeading: "Worth a quick refresh",
  refreshIntro: "A short look back keeps these ideas fresh.",
  refreshEmpty: "Nothing needs a refresh right now.",
  revisit: "Revisit the lesson",
  nothingYet: "You haven't started any lessons yet.",
  goToLessons: "Go to lessons",
  errorTitle: "We couldn't load your progress.",
  tryAgain: "Try again",
} as const;

export const HISTORY_COPY = {
  title: "History",
  intro: "These results are from the earlier version of the course.",
  progressPointer: "For the current course, see ",
  progressLink: "Your progress",
  loading: "Loading your history…",
  empty: "Nothing here yet.",
  emptyPage: "No more results.",
  pagesLabel: "More short tests",
  lessonsHeading: "Lessons",
  attemptsHeading: "Short tests",
  passed: "Passed",
  needsReview: "Needs review",
  mastered: "Mastered",
  finished: "Finished",
  started: "Started",
  notStarted: "Not started",
  newer: "Newer results",
  older: "Older results",
  errorTitle: "We couldn't load your history.",
  tryAgain: "Try again",
  signInPrompt: "Sign in to see your history.",
  signIn: "Sign in",
} as const;

export type ProgressCopy = typeof PROGRESS_COPY;
export type HistoryCopy = typeof HISTORY_COPY;

/** "Course 3" (the course title follows as course text). */
export function classLabel(n: number): string {
  return `Course ${n}`;
}

/** "4 of 12 lessons done". Never a ratio readout like "04/12". */
export function lessonsDone(done: number, total: number): string {
  return `${done} of ${total} ${total === 1 ? "lesson" : "lessons"} done`;
}

/** "Best 80%" / "Last 65%" for a past lesson. */
export function bestScore(percent: string): string {
  return `Best ${percent}`;
}

export function lastScore(percent: string): string {
  return `Last ${percent}`;
}

/** "Score 7 of 10" (or "Score 7" when there is no maximum) for a past short test. */
export function scoreOf(score: number, max: number | null): string {
  return max === null ? `Score ${score}` : `Score ${score} of ${max}`;
}

/** "2 tries" / "1 try". */
export function triesLabel(n: number): string {
  return `${n} ${n === 1 ? "try" : "tries"}`;
}

/** "No revisions" / "1 revision" / "2 revisions" for a saved Decision Brief. */
export function revisionsLabel(count: number): string {
  if (count <= 0) return "No revisions";
  return count === 1 ? "1 revision" : `${count} revisions`;
}
