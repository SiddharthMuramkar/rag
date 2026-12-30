// Learner-visible copy for Notebook review & abilities. Every string must pass assertNoJargon (see bannedJargon.json).

/** Each choice in a practice, as the end of a sentence about the company. */
const CALLS: Readonly<Record<string, string>> = {
  "Cash-Backed": "its profit is backed by real cash",
  "Mixed — Watch Closely": "its profit is only partly backed by cash",
  "Cash Mirage": "its profit isn't turning into cash",
  "Safe Cushion": "it's safe to lend to",
  "Watch Leverage": "its debt needs watching",
  "Fragile Credit": "it's risky to lend to",
  Watchlist: "you'd keep an eye on it",
  "Dig Deeper": "you'd look deeper before owning it",
  Pass: "you wouldn't own it",
};
/** A choice we have no sentence for is shown the way it was picked. */
const callOf = (choice: string): string => CALLS[choice] ?? `“${choice}”`;

export const PROGRESS = {
  title: "What you can do now",
  metaDescription: "Everything the lessons you've finished have left you able to do.",
  intro: "From the lessons you've finished, newest first. Open any line to go back to where you learned it.",
  loading: "Finding what you can do",
  from: "From",
  more: (n: number) => (n === 1 ? "Show 1 more lesson" : `Show ${n} more lessons`),
  soFar: "So far",
  lessonsDone: (n: number) => (n === 1 ? "1 lesson done" : `${n} lessons done`),
  testsTaken: (n: number) => (n === 1 ? "1 short test taken" : `${n} short tests taken`),
  again: "Worth another look",
  againText: "If one of these feels hazy, a quick look back is enough.",
  /** "You can read a receipt." becomes "Can you still read a receipt?" */
  stillAsk: (rest: string) => `Can you still ${rest.replace(/\.$/, "")}?`,
  decided: "What you decided",
  decision: (company: string, first: string, second: string | null) => `You looked at ${company} and decided ${callOf(first)}${second ? `, and ${callOf(second)}` : ""}.`,
  changeMind: "What would change your mind:",

  firstText: "This page fills up as you finish lessons. The first one adds these three lines.",
  halfwayText: "This page fills up as you finish lessons. Finish the one you're in and all three lines are yours.",
  unreached: "We can't reach your progress right now. It's safe, and every lesson still opens.",
  tryAgain: "Try again",
  earned: "Done",
} as const;
