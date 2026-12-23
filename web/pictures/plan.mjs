// What the picture test looks at, and what it already knows about.

/** Gives the gallery's cards the size of the picture on the real lesson page, on a laptop of 1280 by 800. */
const LESSON_PAGE = `
  section > .grid { grid-template-columns: repeat(3, 686px) !important; gap: 16px !important }
  [data-step] > div { height: 722px !important }
`;

/** `quick`: also part of a quick run. `colors`: also checked for words that are too faint, which takes longer. */
export const SCREENS = [
  { name: "on a small phone", width: 340, height: 800 },
  { name: "on a phone", width: 390, height: 900, quick: true, colors: true },
  { name: "on the lesson page", width: 2150, height: 800, styles: LESSON_PAGE, quick: true, colors: true },
  { name: "in the gallery on a laptop", width: 1640, height: 700 },
];

/** Where the controls are. `at` is the word for it in the gallery's own address. */
export const POSITIONS = [
  { at: "start", name: "at the start", quick: true, colors: true },
  { at: "done", name: "with the goal reached", quick: true, colors: true },
  { at: "high", name: "at the far end", quick: true, colors: true },
  { at: "low", name: "at the near end", quick: true },
  ...[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((share) => ({ at: String(share / 100), name: `${share}% of the way` })),
];

/** A sorting picture has no controls. It is looked at after every tap instead. */
export const SORTING = { at: "start", name: "while sorting" };
export const SORTED = { at: "start", name: "with every card sorted", colors: true };

export const MODES = ["light", "dark"];

/** Faults we know and accept, each with the reason. Keep this short: a fault belongs here only when nothing can be done about it. */
export const ACCEPTED = [
  {
    lesson: "6_36_continuity_consistency",
    step: 1,
    says: "covers 3 small dots",
    why: "On the smallest phone, sixty dots leave no free place for a label. It hides three of them, and nothing anyone has to read.",
  },
];
