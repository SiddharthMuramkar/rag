// Finance words a learner can tap for a one-line meaning. Each word is explained in full by the lesson that taught it.

export interface TaughtWord {
  term: string;
  /** Every spelling to look for, longest first. */
  forms: string[];
  say: string;
  slug: string;
  step: number;
}

export type Piece = { text: string; bold?: boolean; word?: TaughtWord };

let cached: Promise<TaughtWord[]> | null = null;

/** Fetched once. When that fails, the next lesson asks again. */
export function loadWords(): Promise<TaughtWord[]> {
  cached ??= import("@/generated/lesson-words.json").then((m) => m.default as TaughtWord[], (gone) => {
    cached = null;
    throw gone;
  });
  return cached;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Split paragraphs into plain, bold and tappable pieces. A word becomes tappable the first time it appears, unless
 * `here` is the step that teaches it. Bold text is where a word is being explained, so it is left alone.
 */
export function findWords(paragraphs: readonly string[], words: readonly TaughtWord[], here?: { slug: string; step: number }): Piece[][] {
  const byForm = new Map(words.filter((w) => !(w.slug === here?.slug && w.step === here.step)).flatMap((w) => w.forms.map((f) => [f.toLowerCase(), w] as const)));
  const forms = [...byForm.keys()].sort((a, b) => b.length - a.length);
  const finder = forms.length ? new RegExp(`(?<![\\w-])(${forms.map(escape).join("|")})(?![\\w-])`, "gi") : null;
  const seen = new Set<string>();
  return paragraphs.map((text) =>
    text.split(/\*\*(.+?)\*\*/g).flatMap((part, i): Piece[] => {
      if (i % 2) {
        const taught = byForm.get(part.toLowerCase());
        if (taught) seen.add(taught.term);
        return [{ text: part, bold: true }];
      }
      if (!finder || !part) return part ? [{ text: part }] : [];
      const out: Piece[] = [];
      let from = 0;
      for (const m of part.matchAll(finder)) {
        const word = byForm.get(m[0].toLowerCase());
        if (!word || seen.has(word.term)) continue;
        seen.add(word.term);
        if (m.index > from) out.push({ text: part.slice(from, m.index) });
        out.push({ text: m[0], word });
        from = m.index + m[0].length;
      }
      if (from < part.length) out.push({ text: part.slice(from) });
      return out;
    }),
  );
}
