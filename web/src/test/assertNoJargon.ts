// DOM jargon guard for component tests. Walks visible text and the text-bearing
// attributes. Text inside [data-course-content] is checked against the "system"
// tier only (course text may say "session" or "beat"); everything else is app
// chrome and is checked against "system" + "chrome".

import {
  CHROME_TIERS,
  COURSE_CONTENT_TIERS,
  findJargon,
  formatJargonHit,
  type JargonHit,
} from "@/copy/jargon";

export const COURSE_CONTENT_SELECTOR = "[data-course-content]";

export const CHECKED_ATTRIBUTES = [
  "aria-label",
  "title",
  "placeholder",
  "alt",
  "aria-description",
  "aria-valuetext",
] as const;

const SKIPPED_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);

export interface AssertNoJargonOptions {
  /** Rule ids (e.g. "session") or exact matched words (case-insensitive) to tolerate. */
  allow?: string[];
}

interface Located {
  hit: JargonHit;
  where: string;
}

function describeElement(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const role = element.getAttribute("role");
  return role ? `<${tag} role="${role}">` : `<${tag}>`;
}

function tiersFor(element: Element) {
  return element.closest(COURSE_CONTENT_SELECTOR) ? COURSE_CONTENT_TIERS : CHROME_TIERS;
}

function isSkipped(element: Element | null): boolean {
  for (let node = element; node; node = node.parentElement) {
    if (SKIPPED_TAGS.has(node.tagName)) return true;
  }
  return false;
}

/** Joins adjacent sibling text nodes (React splits "Turn {n}" into two nodes). */
function collectTextRuns(container: HTMLElement): Array<{ text: string; parent: Element }> {
  const runs: Array<{ text: string; parent: Element }> = [];
  const walker = container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let previous: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const textNode = node as Text;
    const parent = textNode.parentElement;
    if (!parent || isSkipped(parent)) {
      previous = null;
      continue;
    }
    const last = runs.at(-1);
    if (previous && last && previous.nextSibling === textNode && last.parent === parent) {
      last.text += textNode.data;
    } else {
      runs.push({ text: textNode.data, parent });
    }
    previous = textNode;
  }
  return runs;
}

function isAllowed(hit: JargonHit, allow: readonly string[]): boolean {
  const match = hit.match.toLowerCase();
  return allow.some((entry) => entry === hit.id || entry.toLowerCase() === match);
}

/** Every jargon hit in `container`, located by element. Does not throw. */
export function findJargonInDom(
  container: HTMLElement,
  opts: AssertNoJargonOptions = {},
): Array<{ hit: JargonHit; where: string }> {
  const allow = opts.allow ?? [];
  const found: Located[] = [];
  const push = (hits: JargonHit[], where: string) => {
    for (const hit of hits) {
      if (!isAllowed(hit, allow)) found.push({ hit, where });
    }
  };

  for (const run of collectTextRuns(container)) {
    if (!run.text.trim()) continue;
    push(findJargon(run.text, tiersFor(run.parent)), `text of ${describeElement(run.parent)}`);
  }

  const elements = [container, ...Array.from(container.querySelectorAll("*"))];
  for (const element of elements) {
    if (isSkipped(element)) continue;
    for (const name of CHECKED_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (!value) continue;
      push(findJargon(value, tiersFor(element)), `${name} of ${describeElement(element)}`);
    }
  }
  return found;
}

/** Throws one Error listing every jargon hit in `container`. */
export function assertNoJargon(container: HTMLElement, opts: AssertNoJargonOptions = {}): void {
  const found = findJargonInDom(container, opts);
  if (found.length === 0) return;
  const lines = found.map(({ hit, where }) => `  - ${formatJargonHit(hit, where)}`);
  throw new Error(`Found ${found.length} jargon term(s) learners would see:\n${lines.join("\n")}`);
}
