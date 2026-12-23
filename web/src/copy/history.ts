// Every word on /history: what someone did before the course was rewritten.

import type { LegacyAttempt, LegacyLesson } from "@/generated/api";

const percent = (share: number): string => `${Math.round(share * 100)}%`;
const when = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short" });

/** "2 tries, best 80%, last 65%" or, for one try, "1 try, 80%". */
function tries({ attempts, best_score, last_score }: LegacyLesson): string {
  if (attempts === 0) return "";
  if (attempts === 1) return `1 try, ${percent(best_score)}`;
  return `${attempts} tries, best ${percent(best_score)}${last_score === null ? "" : `, last ${percent(last_score)}`}`;
}

export const HISTORY = {
  title: "From the earlier course",
  metaDescription: "What you did before the course was rewritten.",
  intro: "The course has been rewritten since. This is what you did before, kept as it was.",
  now: "See what you can do now",
  loading: "Finding what you did before",
  lessons: "Lessons",
  tests: "Short tests",
  /** "Finished, and you knew it well. 2 tries, best 80%, last 65%." */
  lesson: (l: LegacyLesson): string => {
    const how = l.mastered ? "Finished, and you knew it well" : l.finished ? "Finished" : l.started ? "Started" : "";
    return [how, tries(l)].filter(Boolean).map((part) => `${part}.`).join(" ");
  },
  /** "10 of 12, passed." The date follows on its own. */
  test: ({ score, max_score, passed }: LegacyAttempt): string => {
    const got = score === null ? "" : max_score === null ? `${score} points` : `${score} of ${max_score}`;
    const outcome = passed === null ? "" : passed ? "passed" : "not passed";
    const said = [got, outcome].filter(Boolean).join(", ");
    return said ? `${said.charAt(0).toUpperCase()}${said.slice(1)}.` : "";
  },
  taken: (iso: string): string => when.format(new Date(iso)),
  older: "Show older tests",
  empty: "There's nothing here. This page is for people who took the course before it was rewritten.",
  lost: "We can't reach your results right now. They're safe.",
  tryAgain: "Try again",
  signedOut: "You're signed out. Sign in to see what you did before.",
  signIn: "Sign in",
} as const;
