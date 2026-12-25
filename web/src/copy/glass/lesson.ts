// Restored Liquid Glass copy for the two-pane lesson (/learn/[sessionId]).
// Plain English only — every string value must pass findJargon(text, CHROME_TIERS) === [].

export const LESSON_PAGE = {
  opening: "Opening your lesson…",
  missingLesson: "We couldn't find that lesson.",
  loadError: "We couldn't open this lesson. Try again.",
  tryAgain: "Try again",
  backToLessons: "Back to lessons",
  dismiss: "Dismiss",
} as const;

export const CHAT = {
  regionLabel: "Conversation",
  thinking: "Thinking…",
  turnError: "That didn't go through. Try again.",
} as const;

export const COMPOSER = {
  formLabel: "Ask a question",
  inputLabel: "Ask a question",
  placeholder: "Ask a question or say what's confusing…",
  placeholderWithCheck: "Ask a question instead…",
  send: "Send",
  thinking: "Thinking…",
} as const;

export const ACTIONS = {
  confused: "I don't understand",
  continue: "Continue",
  // Sent to the tutor as the learner's words when they press "I don't understand".
  confusedMessage: "I don't understand — please break it down.",
} as const;

export const CHECK = {
  heading: "Check your understanding",
  freeTextLabel: "Your answer",
  openPlaceholder: "Type your answer…",
  freeTextPlaceholder: "Or type your own answer…",
  submit: "Check",
} as const;

export const PICTURE = {
  regionLabel: "Picture",
  empty: "When a picture helps, it appears here.",
  error: "This picture couldn't load. Try again.",
  saveError: "We couldn't save that change. Try again.",
} as const;

export const VISUAL_HISTORY = {
  toggleLabel: (count: number) => `Earlier visuals (${count})`,
  regionLabel: "Earlier visuals",
  currentLabel: "Current visual",
  viewingBanner: "Viewing an earlier visual",
  backToCurrent: "Back to current",
} as const;

export const LADDER = {
  nextStep: "Next step",
  jumpWrapUp: "Jump to wrap-up",
  jumpWrapUpMessage: "Let's jump to the wrap-up for this lesson.",
  optionalPracticeHeading: "Optional practice",
  skipPractice: "Skip practice",
  skipPracticeMessage: "I'd like to skip optional practice and go to the wrap-up.",
  digDeeper: "Dig deeper",
  startTestNow: "Start",
} as const;

export const SPLITTER = {
  label: "Resize the conversation and picture",
} as const;

export const STEPS = {
  listLabel: "Lesson steps",
  done: "Done",
  now: "Now",
  notYet: "Not open yet",
} as const;

export const CONCEPT_SHEET = {
  close: "Close",
  loading: "Loading…",
  loadError: "We couldn't load this idea. Try again.",
  learnFirst: "Learn first:",
  leadsTo: "Leads to:",
  alsoWrittenAs: "Also written as:",
  taughtIn: "Taught in:",
  yourProgress: "Your progress:",
} as const;

export const WRAP_UP = {
  readyTitle: "You're ready for a short test",
  notReadyTitle: "A short test closes this lesson",
  takeTest: "Take the test",
  openingTest: "Opening the test…",
  finishTitle: "Finish when you're ready",
  finishLesson: "Finish lesson",
  finishing: "Finishing…",
  finished: "Lesson finished",
  nextLessonPlain: "Go to the next lesson",
  testError: "We couldn't open the test. Try again.",
  finishError: "We couldn't finish the lesson. Try again.",
} as const;

/** Alias kept for restored components importing the wrap-up copy group. */
export const READINESS = WRAP_UP;

// Render as `${NEXT_LESSON_PREFIX} <span data-course-content>{title}</span>`.
export const NEXT_LESSON_PREFIX = "Next lesson:";

export function nextLessonLabel(title: string): string {
  return `${NEXT_LESSON_PREFIX} ${title}`;
}

export const LOCKED = {
  // Render as `${LOCKED.opensAfter} <span data-course-content>{title}</span>`.
  opensAfter: "This lesson opens after you finish",
  goToPrevious: "Go to that lesson",
  fallbackBody: "Finish the lessons before this one to open it.",
} as const;

export function lockedAfter(previousTitle: string): string {
  return `${LOCKED.opensAfter} ${previousTitle}`;
}

export type LessonPageStrings = typeof LESSON_PAGE;
export type ComposerStrings = typeof COMPOSER;
export type WrapUpStrings = typeof WRAP_UP;
export type ReadinessStrings = typeof READINESS;
