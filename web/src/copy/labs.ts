// Every word on the practice pages that isn't written in content/labs.

export const LABS = {
  kind: "Practice",
  intro: (minutes: number, findOut: string) => `In about ${minutes} minutes, you'll find out ${findOut}.`,
  suggested: "A good one to start with",
  suggestedNext: "A good one to try next",
  startWith: (name: string) => `Start with ${name}`,
  opening: "Opening…",
  others: "Or pick one you know",
  done: "Done",
  source: "Every number comes from the company's own yearly report.",
  optional: "This is extra. Your next lesson is open whether you do it or not.",

  back: "Companies",
  backLabel: "Back to the companies",
  steps: "Steps in this practice",
  goTo: (n: number, title: string) => `Go to step ${n}: ${title}`,
  step: (n: number, year: string) => `Step ${n} of 4, with rounded figures for ${year}`,

  mind: "What would change your mind?",
  ownWords: "Or say it in your own words",
  ownWordsLabel: "What would change your mind, in your own words",
  askMore: "Ask anything about this",
  send: "Send",
  tutorAway: "I can't reach the tutor right now. Everything else here still works.",
  tutorAwayDecided: "I can't reach the tutor right now, so that was written in advance.",
  notSaved: "Not saved yet. Trying again.",

  nextLesson: "Next lesson",
  another: "Try another company",
  report: (name: string) => `See the report ${name}'s numbers came from`,
  findIt: "Find these numbers in it yourself",
  findHow: "A yearly report is long, so have your browser search the page for these words. Every company words them a little differently.",

  lockedTitle: "This practice comes a little later",
} as const;
