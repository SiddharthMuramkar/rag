// Learner-visible copy for the live /map Concept Map page.
// Every string here must pass assertNoJargon (see src/copy/bannedJargon.json).

export const MAP_COPY = {
  title: "Concept Map",
  intro:
    "See how ideas connect across all seven courses, what you have mastered so far, and what opens next.",
  loading: "Loading your concept map…",
  errorTitle: "We couldn't load your concept map.",
  tryAgain: "Try again",
  viewProgress: "View your progress",
  summaryLabel: "Concept map overview",
  stats: {
    total: "Total ideas",
    mastered: "Mastered",
    practicing: "Practicing",
    refresh: "Worth a refresh",
  },
} as const;

export type MapCopy = typeof MAP_COPY;
