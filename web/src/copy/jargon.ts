// Framework-free jargon finder shared by Vitest, Playwright specs and Node scripts.
// The banned list lives in bannedJargon.json, which pytest reads too. Patterns are
// written to compile the same way in JS (new RegExp) and Python (re.compile).

import bannedJargon from "./bannedJargon.json";

export type JargonTier = "system" | "chrome";

/** Tiers to apply outside course content (headers, menus, buttons, states). */
export const CHROME_TIERS: readonly JargonTier[] = ["system", "chrome"];
/** Tiers to apply inside course content ([data-course-content]) and tutor output. */
export const COURSE_CONTENT_TIERS: readonly JargonTier[] = ["system"];

export interface JargonRule {
  id: string;
  tier: JargonTier;
  pattern: string;
  caseSensitive: boolean;
  why: string;
}

export interface JargonHit {
  /** Rule id from bannedJargon.json, e.g. "widget" or "session". */
  id: string;
  tier: JargonTier;
  /** The exact matched text. */
  match: string;
  /** A short, single-line snippet of the text around the match. */
  text: string;
}

interface RawRule {
  id: string;
  pattern: string;
  case_sensitive: boolean;
  why: string;
}

interface CompiledRule extends JargonRule {
  regex: RegExp;
}

const SNIPPET_RADIUS = 30;

function compileTier(tier: JargonTier, entries: readonly RawRule[]): CompiledRule[] {
  return entries.map((entry) => ({
    id: entry.id,
    tier,
    pattern: entry.pattern,
    caseSensitive: entry.case_sensitive,
    why: entry.why,
    regex: compileJargonPattern(entry.pattern, entry.case_sensitive),
  }));
}

/** Compiles one pattern the way every consumer must: "g" plus "i" unless case-sensitive. */
export function compileJargonPattern(pattern: string, caseSensitive: boolean): RegExp {
  return new RegExp(pattern, caseSensitive ? "g" : "gi");
}

const COMPILED: Readonly<Record<JargonTier, readonly CompiledRule[]>> = {
  system: compileTier("system", bannedJargon.tiers.system),
  chrome: compileTier("chrome", bannedJargon.tiers.chrome),
};

export const JARGON_LIST_VERSION: number = bannedJargon.version;

/** The rules for the given tiers, in file order (system first). */
export function jargonRules(
  tiers: readonly JargonTier[] = CHROME_TIERS,
): readonly JargonRule[] {
  return orderedTiers(tiers).flatMap((tier) =>
    COMPILED[tier].map((rule) => ({
      id: rule.id,
      tier: rule.tier,
      pattern: rule.pattern,
      caseSensitive: rule.caseSensitive,
      why: rule.why,
    })),
  );
}

function orderedTiers(tiers: readonly JargonTier[]): JargonTier[] {
  return (["system", "chrome"] as const).filter((tier) => tiers.includes(tier));
}

function snippetAround(text: string, start: number, end: number): string {
  const from = Math.max(0, start - SNIPPET_RADIUS);
  const to = Math.min(text.length, end + SNIPPET_RADIUS);
  const prefix = from > 0 ? "…" : "";
  const suffix = to < text.length ? "…" : "";
  return `${prefix}${text.slice(from, to)}${suffix}`.replace(/\s+/g, " ").trim();
}

/** Every banned term in `text` for the given tiers, in rule order then position. */
export function findJargon(text: string, tiers: readonly JargonTier[]): JargonHit[] {
  if (!text) return [];
  const hits: JargonHit[] = [];
  for (const tier of orderedTiers(tiers)) {
    for (const rule of COMPILED[tier]) {
      for (const match of text.matchAll(rule.regex)) {
        const start = match.index ?? 0;
        const end = start + match[0].length;
        hits.push({
          id: rule.id,
          tier,
          match: match[0],
          text: snippetAround(text, start, end),
        });
      }
    }
  }
  return hits;
}

export function hasJargon(text: string, tiers: readonly JargonTier[]): boolean {
  return findJargon(text, tiers).length > 0;
}

/** One line per hit, e.g. `[chrome:session] "Session" in "…Next session…"`. */
export function formatJargonHit(hit: JargonHit, where?: string): string {
  const location = where ? ` in ${where}` : "";
  return `[${hit.tier}:${hit.id}] "${hit.match}"${location}: "${hit.text}"`;
}
