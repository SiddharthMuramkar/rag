// Every word on the lesson list that isn't a lesson's own title.

import type { StepNumber } from "@/generated/lesson-steps";
import { PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";

/** A step takes two to three minutes. */
const MINUTES_LEFT: Readonly<Record<StepNumber, number>> = { 1: 8, 2: 5, 3: 3 };

export const LESSONS = {
  metaTitle: "Lessons · Diversified",
  metaDescription: "Carry on where you stopped, or find another lesson.",
  heading: "Lessons",
  finding: "Finding your place",

  hello: "Hello. You're about to open a clinic.",
  helloText: "It's a pretend one, and you own it. Following its money is how you'll learn finance. You don't need to know anything first.",
  start: "Start the first lesson",
  carryOn: "Carry on",
  startNext: "Start the next lesson",
  threeSteps: "Three short steps, about 8 minutes",
  stepsLeft: (step: StepNumber) => `Step ${step} of 3, about ${MINUTES_LEFT[step]} minutes left`,
  fromStep: (step: number) => `From step ${step}:`,
  fromLast: "From your last lesson:",

  practiceFirst: "Want to try that on a real company first?",
  allDone: "You've done every lesson",
  allDoneText: (n: number) => `All ${n} of them stay open, so go back to any one whenever you like.`,
  seeProgress: "See what you can do now",

  halfTest: (lesson: string) => `Your short test on “${lesson}” is half done.`,
  finishTest: "Finish it",

  lost: "We can't reach your progress right now, so this is how it looked last time. Every lesson still opens.",
  lostNew: "If you've been here before, your progress is safe. We can't reach it right now, but every lesson still opens.",
  tryAgain: "Try again",
  signedOut: "You're signed out. Sign in and your progress comes back.",
  signIn: "Sign in",

  all: "All lessons",
  find: "Find a lesson",
  clear: "Clear the search",
  found: (n: number) => (n === 1 ? "1 lesson" : `${n} lessons`),
  near: "No lesson has all of those words. These come closest.",
  none: (typed: string) => `Nothing matches “${typed}”.`,
  noneHelp: "Try a simpler word. You can also ask the tutor in any lesson.",

  openAll: "Open every lesson",
  openAllOff: "Lessons open one at a time. Turn this on to go in any order.",
  openAllOn: "Every lesson is open. Go in any order.",

  count: (done: number, total: number) => (done === 0 ? `${total} lessons` : done >= total ? `All ${total} done` : `${done} of ${total} done`),
  startHere: "Start here",
  here: "You're here",
  next: "Next",
  done: "Done",
  notOpen: "Not open yet",
  practice: "Practice",
  opening: "Opening…",
  opensAfter: (title: string) => `This one opens after you finish “${title}”.`,
  goThere: "Go to that lesson",

  further: "When you're further along",
  value: "Value a business yourself",
  valueText: "Someone offers to buy your clinic. Work out what it might be worth, then try it with a business of your own. It makes more sense after the Valuation course.",
} as const;

/** What each practice lab asks, in plain words. */
export const LAB_TITLES: Readonly<Record<string, string>> = Object.fromEntries(PRACTICE_LABS.map((lab) => [lab.id, lab.title]));
