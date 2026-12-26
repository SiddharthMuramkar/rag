/**
 * Normalizes Damodaran course Markdown before it reaches a Markdown renderer.
 *
 * 1. Remove `<u>` and `</u>` tags and keep their inner text (no raw HTML injection).
 * 2. Escape currency dollar signs as `\$` so math renderers never treat "$100 ... $200" as math,
 *    while preserving genuine inline math containing LaTeX syntax (`\`, `^`, `_`, `{`, `}`).
 * 3. Leave fenced code blocks, inline code spans, and display math (`$$...$$`) untouched.
 * 4. Idempotent: applying twice yields the same string.
 */

const U_TAG = /<\/?u(?:\s[^>]*)?>/gi;
const PROTECTED_SPAN = /(```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$)/;
const LATEX_SYNTAX = /[\\^_{}]/;
const DIGIT = /\d/;

function isCurrencyOpener(text: string, index: number): boolean {
  const next = text[index + 1] ?? "";
  if (DIGIT.test(next)) return true;
  return next === "." && DIGIT.test(text[index + 2] ?? "");
}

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
      out += "$$";
      i += 2;
      continue;
    }

    const closer = findInlineCloser(text, i + 1);
    const enclosesLatex = closer !== -1 && LATEX_SYNTAX.test(text.slice(i + 1, closer));

    if (isCurrencyOpener(text, i) && !enclosesLatex) {
      out += "\\$";
      i += 1;
      continue;
    }

    if (closer !== -1) {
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
