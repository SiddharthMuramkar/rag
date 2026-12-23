// What a question is, for any set of numbers: what it asks for, and where the answer goes. The words are kept apart, in
// src/copy. Both the four steps and the full version are lists of these.

/** `money` is whole money. `millions` and `count` are typed as they stand and followed by the word "million". */
export type Unit = "money" | "millions" | "price" | "count" | "percent" | "number" | "years";

/** One number to fill in. */
export interface Blank<B> {
  id: string;
  unit: Unit;
  min: number;
  max: number;
  /** How far one press of Less or More goes. Left out where a press could mean anything. */
  by?: number;
  /** There's nothing to work out until this one is more than zero. */
  needed?: boolean;
  /** For a question with more than one box. */
  label?: string;
  get: (b: B) => number;
  set: (b: B, value: number) => B;
}

export interface Question<B, Id extends string = string> {
  id: Id;
  blanks?: ReadonlyArray<Blank<B>>;
  /** A list to choose one thing from. With `first`, nothing is chosen until they choose, and it says so. */
  list?: { first?: string; options: ReadonlyArray<{ value: string; label: string }>; get: (b: B) => string; set: (b: B, value: string) => B };
  /** Ready-made answers for someone who doesn't know the number. */
  picks?: { options: ReadonlyArray<{ value: number; label: string }>; get: (b: B) => number; set: (b: B, value: number) => B };
  /** A yes or no. With `opens`, there's nothing to fill in until it's a yes. */
  tick?: { label: string; opens?: boolean; get: (b: B) => boolean; set: (b: B, on: boolean) => B };
  /** A name to type. */
  text?: { get: (b: B) => string; set: (b: B, value: string) => B };
  /** Questions that only matter after another answer. */
  shown?: (b: B) => boolean;
  /** For a business of their own, something about it or its country in place of the clinic's example. */
  tip?: (b: B) => string | null;
  /** The answer in a few words, where the numbers alone don't say it. */
  said?: (b: B, writing: Writing) => string;
}

/** How one kind of number is written: what stands beside its box, how it looks inside it, and how it reads in a sentence. */
export type Writing = Readonly<Record<Unit, { before?: string; after?: string; digits?: 1 | 2; typed?: (n: number) => string; said: (n: number) => string }>>;

/** An answer as one short piece of text. */
export function answerTo<B>(question: Question<B>, b: B, writing: Writing, join: (first: string, second: string) => string): string {
  if (question.said) return question.said(b, writing);
  if (question.text) return question.text.get(b);
  const { list } = question;
  if (list) return list.options.find((o) => o.value === list.get(b))?.label ?? list.get(b);
  const [first, second] = (question.blanks ?? []).map((blank) => writing[blank.unit].said(blank.get(b)));
  return second === undefined ? (first ?? "") : join(first, second);
}
