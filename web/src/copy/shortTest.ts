// Every word the short test says that isn't part of a question.

const NUMBERS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight"] as const;
const inWords = (n: number): string => NUMBERS[n] ?? String(n);
const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** "2", "2 and 4", "1, 2 and 4" */
const and = (items: readonly number[]): string => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
/** A title inside a sentence. Its own full stop would end the sentence early. */
const named = (title: string): string => `“${title.replace(/\.$/, "")}”`;

/** Where the questions somebody missed come from. `start` is the step to open first, and `lead` is how many of them it covers. */
export interface WhereMissed { of: number; missed: number; blank: number; steps: readonly number[]; start: number; title: string; lead: "all" | "most" | "none" }

export const SHORT_TEST = {
  title: "Short test",
  back: "Back to the lesson",
  backShort: "Lesson",
  lessons: "Go to your lessons",

  // Taking it
  dots: "Questions in this test",
  dot: (n: number, answered: boolean) => `Question ${n}, ${answered ? "answered" : "not answered yet"}`,
  question: (n: number, of: number) => `Question ${n} of ${of}`,
  hisOwn: "Adapted from Prof. Damodaran's own test",
  calm: "There's no clock, and your answers save as you go.",
  noTutor: "The tutor sits this one out, so you can see what you know on your own. It'll be back in the lesson afterwards.",
  previous: "Back",
  next: "Next",
  finish: "See how you did",
  finishing: "One moment…",
  stillBlank: (numbers: readonly number[]) => `${numbers.length === 1 ? "Question" : "Questions"} ${and(numbers)} ${numbers.length === 1 ? "is" : "are"} still blank. That's fine, or you can go back.`,
  goTo: (n: number) => `Go to question ${n}`,

  // When something is in the way
  loading: "Getting your questions…",
  offline: "You're offline. Carry on: your answers are kept here and save when you're back.",
  offlineNow: "You're offline. This opens once you're back online.",
  notSaved: "Your last answer hasn't saved yet. It's kept here, and we're still trying.",
  noResultYet: "We can't reach the server to work out your result. Your answers are safe, so try again in a moment.",
  tryAgain: "Try again",
  trouble: {
    unreachable: { title: "The test didn't load", text: "That's usually the connection. Anything you've already answered is safe." },
    missing: { title: "We can't find this test", text: "The link may be incomplete, or the test may belong to another account." },
    replaced: { title: "This lesson has a new test", text: "The questions have changed since you started this one, so it can't be opened any more. Your lesson is where you left it." },
    signed_out: { title: "You've been signed out", text: "Your answers are safe. Sign in, and you'll come straight back to this question." },
  },
  signIn: "Sign in",
  startNew: "Start the new test",
  opening: "Opening it…",
  didNotOpen: "That didn't open. Try again in a moment.",

  // Afterwards
  headline: (right: number, of: number, passed: boolean) => `${right ? `${right} of ${of}.` : `None of the ${inWords(of)} yet.`} ${passed ? "You know this." : right * 2 >= of ? "Nearly there." : "Worth another look."}`,
  where: ({ of, missed, blank, steps, start, title, lead }: WhereMissed): string => {
    const step = `step ${start}, ${named(title)}`;
    if (missed === 0) return "There's nothing here you need to go back for.";
    if (missed === 1) return `The one you ${blank ? "left blank" : "missed"} comes from ${step}.`;
    if (blank === missed) return `You left ${inWords(blank)} blank, which is fine. Here's how each of them works out.`;
    if (lead === "all") return `${missed === 2 ? "Both" : `All ${inWords(missed)}`} you missed come from ${step}, so one look back should do it.`;
    if (lead === "most") return `Most of what you missed comes from ${step}, so start there.`;
    if (steps.length === 2) return `What you missed comes from steps ${and(steps)}. Start with ${step}. Step ${steps[1]} builds on it.`;
    return `${missed === of ? "They're all" : `The other ${inWords(missed)} are`} explained here. Then go back to ${step}, because the other steps build on it.`;
  },
  goBack: (step: number) => `Go back to step ${step}`,
  stepLink: (step: number, title: string) => `Step ${step}: ${title}`,
  nextLesson: "Next lesson",
  nextUp: (title: string) => `Next comes ${named(title)}.`,
  onward: "Go on to the next lesson",
  again: "Take it again",
  toLookAt: (n: number) => `${sentence(inWords(n))} to look at again`,
  gotRight: "What you got right",
  picked: "You picked",
  answer: "The right answer",
  leftBlank: "You left this one blank.",
  lab: { title: "Want to try this on a real company?", open: "Open the practice" },
} as const;
