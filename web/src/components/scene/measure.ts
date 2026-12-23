// How much room words take, worked out from their letters. A picture can then be laid out before the browser has drawn it,
// and the server and the browser lay it out the same way.

/** Letter widths of the site's typeface at weight 540, in hundredths of the type size. Digits all count as wide as in a column of numbers.
 *  U+2060 is the invisible mark that `together` puts behind a minus sign. */
const WIDTHS: ReadonlyArray<readonly [width: number, letters: string]> = [
  [0, "\u2060"], [26, "ijl I’\u00a0"], [31, ",.:·!';"], [36, "`t|()[]/\\f"], [39, "r\u2011"], [47, "-_^”“{}"], [52, '"*?'], [57, "sxzkLa₹¥"], [59, "JcvyFeEnhou"],
  [63, "bdpqg#PZ$S"], [65, "0123456789RT&B+<=>~×−"], [71, "KYXAVD"], [75, "CUHGN"], [77, "OQ"], [84, "w¼½¾↑↓₪"], [90, "mM"], [98, "…→@%W₩"],
];
const LETTER = new Map(WIDTHS.flatMap(([width, letters]) => [...letters].map((c) => [c, width / 100] as const)));

/** Width of one line of text in pixels. */
export const textWidth = (text: string, size: number, weight = 540): number =>
  [...text].reduce((sum, c) => sum + (LETTER.get(c) ?? 0.65), 0) * size * (0.99 + (weight - 540) * 0.00018);

/** Short names such as Coca-Cola stay in one piece, and a minus sign stays with its number. */
export const together = (text: string): string => text.replace(/\b\w{1,6}-\w{1,6}\b/g, (m) => m.replace("-", "\u2011")).replace(/−(?=[\d\p{Sc}])/gu, "−\u2060");

/** The pieces a text can break into, each with the space or hyphen that ends it. */
const chunks = (text: string): string[] => together(text).match(/[^ -]*[ -]|[^ -]+/g) ?? [];

export const longestWord = (text: string, size = 13, weight = 540): number => Math.max(0, ...chunks(text).map((c) => textWidth(c.trimEnd(), size, weight)));

/** How many lines a text takes at a given width, breaking where the browser would. */
export function linesOf(text: string, width: number, size = 13, weight = 540): number {
  let [lines, used] = [1, 0];
  for (const chunk of chunks(text)) {
    if (used > 0 && used + textWidth(chunk.trimEnd(), size, weight) > width) [lines, used] = [lines + 1, 0];
    used += textWidth(chunk, size, weight);
  }
  return lines;
}

/** How many rows a line of chips takes when it wraps. */
export function rowsOf(widths: readonly number[], gap: number, w: number): number {
  let [rows, used] = [1, 0];
  for (const need of widths) {
    if (used > 0 && used + gap + need > w) [rows, used] = [rows + 1, need];
    else used += (used > 0 ? gap : 0) + need;
  }
  return rows;
}
