/**
 * Normalizes Damodaran course Markdown before it reaches react-markdown.
 *
 * Approach (keep markdown.test.ts in sync):
 * 1. Remove `<u>` and `</u>` tags and keep their inner text. Slide chunks wrap emphasis in <u>.
 *    The renderer never renders raw HTML (no rehype-raw), so the tags would otherwise show as text.
 * 2. Escape currency dollar signs as `\$`. remark-math reads `$...$` as inline math, so
 *    "$9,585.00 ... $15,524" would become one math span. A `$` directly followed by a digit
 *    (or `.` + digit) is currency, unless its closing `$` on the same paragraph encloses LaTeX-only
 *    syntax (`\`, `^`, `_`, `{`, `}`). Such a span is real math and is left as it is.
 * 3. Never touch code (fenced blocks and inline code spans) or display math (`$$...$$`).
 * 4. Nothing else changes. The function is idempotent: applying it twice gives the same result.
 *
 * Known limit: a real inline math span with no LaTeX syntax that starts with a digit
 * (for example "$5$") is treated as currency and shows its dollar signs.
 */

// Matches <u>, </u> and <u attr="...">, but not <ul>, <usb> and similar tags.
const U_TAG = /<\/?u(?:\s[^>]*)?>/gi;

// Capture group: fenced code, inline code and display math. split() keeps these at odd indices.
const PROTECTED_SPAN = /(```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$)/;

const LATEX_SYNTAX = /[\\^_{}]/;
const DIGIT = /\d/;

function isCurrencyOpener(text: string, index: number): boolean {
  const next = text[index + 1] ?? "";
  if (DIGIT.test(next)) return true;
  return next === "." && DIGIT.test(text[index + 2] ?? "");
}

/**
 * Index of the next unescaped single `$` that closes an inline span, or -1.
 * The search stops at a blank line (paragraph end), at `$$`, and at the end of text.
 */
function findInlineCloser(text: string, from: number): number {
  let j = from;
  while (j < text.length) {
    const ch = text[j];
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (ch === "\n" && /^[ \t]*\n/.test(text.slice(j + 1))) return -1;
    if (ch === "$") {
      if (text[j + 1] === "$") return -1;
      return j;
    }
    j += 1;
  }
  return -1;
}

function escapeCurrencyDollars(text: string): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    if (ch === "\\") {
      // Keep an existing escape pair as it is, so `\$` stays a literal dollar.
      out += text.slice(i, i + 2);
      i += 2;
      continue;
    }

    if (ch !== "$") {
      out += ch;
      i += 1;
      continue;
    }

    if (text[i + 1] === "$") {
      // A `$$` that is not inside a protected display block. Leave it alone.
      out += "$$";
      i += 2;
      continue;
    }

    const closer = findInlineCloser(text, i + 1);
    const enclosesLatex =
      closer !== -1 && LATEX_SYNTAX.test(text.slice(i + 1, closer));

    if (isCurrencyOpener(text, i) && !enclosesLatex) {
      out += "\\$";
      i += 1;
      continue;
    }

    if (closer !== -1) {
      // Real inline math: copy the whole span, closer included, so its `$` is not re-read.
      out += text.slice(i, closer + 1);
      i = closer + 1;
      continue;
    }

    out += "$";
    i += 1;
  }
  return out;
}

export function normalizeDamodaranMarkdown(text: string): string {
  const withoutUnderline = text.replace(U_TAG, "");
  return withoutUnderline
    .split(PROTECTED_SPAN)
    .map((part, index) => (index % 2 === 1 ? part : escapeCurrencyDollars(part)))
    .join("");
}
