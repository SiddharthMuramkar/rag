// Finds lessons by the words a beginner would type: in the lesson's name, what the professor calls it, its three step
// titles, and what each step leaves them able to do. "why is there less in the bank" counts as much as "balance sheets".

import { COURSE_CATALOG } from "./curriculum/courseCatalog";
import { lessonSlug, plainTitle } from "./links";
import { type StepOutline } from "./lessons";

export type Outline = Readonly<Record<string, readonly StepOutline[]>>;

export interface Found {
  id: string;
  /** The step title or goal that matched, or what the professor calls the lesson when its name says why it's here. */
  line: string;
}

export interface Search {
  found: readonly Found[];
  /** No lesson has every word, so these are the nearest. */
  near: boolean;
  /** The words that counted, for marking them in the results. */
  words: readonly string[];
}

/** Words that say nothing about a lesson, unless they're all someone typed. */
const SMALL = new Set("a about an and any are as at be because by can could did do does for from get got had has have he her his how i if im in into is it its lesson me mine more my not of on or our she should so some than that the their them then there these they this to up us was we were what when where which who why will with would you your".split(" "));

/** Lower case, no punctuation, one space round every word, so " cash" finds words that begin with "cash". */
const flat = (text: string): string => ` ${text.toLowerCase().normalize("NFKD").replace(/['’\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** "loans" also finds "loan", and "companies" finds "company". */
const forms = (word: string): string[] => (word.length > 3 && word.endsWith("s") ? [word, word.slice(0, -1), word.replace(/ies$/, "y")] : [word]);
const begins = (flatText: string, word: string): boolean => forms(word).some((f) => flatText.includes(` ${f}`));

interface Line { text: string; flat: string; weight: number }
interface Entry { id: string; lines: Line[] }

const line = (text: string, weight: number): Line => ({ text, flat: flat(text), weight });

function buildIndex(outline: Outline | null): Entry[] {
  return COURSE_CATALOG.flatMap((c) => c.lessons).map(({ id, name, title }) => {
    const steps = outline?.[lessonSlug(id)] ?? [];
    return { id, lines: [line(name, 3), line(plainTitle(title), 2.8), ...steps.map((s) => line(s.title, 2.5)), ...steps.map((s) => line(s.goal, 1))] };
  });
}

let built: { from: Outline | null; index: Entry[] } | null = null;

export function findLessons(typed: string, outline: Outline | null): Search {
  const phrase = flat(typed).trim();
  if (!phrase) return { found: [], near: false, words: [] };
  if (built?.from !== outline || built === null) built = { from: outline, index: buildIndex(outline) };
  const all = phrase.split(" ");
  const telling = all.filter((w) => !SMALL.has(w));
  const words = telling.length ? telling : all;
  const rated = built.index.map(({ id, lines }) => {
    const hits = lines.map((l) => words.filter((w) => begins(l.flat, w)).length);
    // The line with the most of their words explains the match best; a title beats a goal when they tie.
    const worth = (i: number) => hits[i] * 10 + lines[i].weight;
    const best = hits.reduce((top, _, i) => (worth(i) > worth(top) ? i : top), 0);
    const matched = words.filter((w) => lines.some((l) => begins(l.flat, w))).length;
    const whole = all.length > 1 && lines.some((l) => l.flat.includes(` ${phrase}`));
    return { id, matched, line: lines[best || 1].text, score: worth(best) + (whole ? 100 : 0) };
  });
  const most = Math.max(...rated.map((r) => r.matched));
  const near = most > 0 && most < words.length;
  const chosen = most >= words.length / 2.5 ? rated.filter((r) => r.matched === most && most > 0) : [];
  chosen.sort((a, b) => b.score - a.score);
  return { found: chosen.map(({ id, line: why }) => ({ id, line: why })), near: near && chosen.length > 0, words };
}

/** Cut a text into pieces, saying which ones are words the learner typed. */
export function markWords(text: string, words: readonly string[]): Array<{ text: string; hit: boolean }> {
  return text.split(/([\p{L}\p{N}'’]+)/u).filter(Boolean).map((piece) => ({ text: piece, hit: words.some((w) => begins(flat(piece), w)) }));
}
