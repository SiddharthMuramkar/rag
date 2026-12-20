/** @vitest-environment node */

// Regression guard (Audit Lane A H1): every CSS custom property referenced via var(--...)
// in web/src/components/visuals/**/*.tsx must be defined in web/src/app/globals.css.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const VISUALS_DIR = fileURLToPath(new URL(".", import.meta.url));
const GLOBALS_CSS_PATH = resolve(VISUALS_DIR, "../../app/globals.css");

function collectTsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return collectTsxFiles(full);
    const isSource = name.endsWith(".tsx") && !name.endsWith(".test.tsx");
    return isSource ? [full] : [];
  });
}

function parseDefinedCssTokens(cssSource: string): Set<string> {
  const tokens = new Set<string>();
  for (const match of cssSource.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
    const token = match[1];
    if (token) tokens.add(token);
  }
  return tokens;
}

function parseReferencedCssTokens(source: string): string[] {
  const refs = new Set<string>();
  for (const match of source.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
    const token = match[1];
    if (token) refs.add(token);
  }
  return Array.from(refs).sort();
}

describe("visuals CSS custom property contract", () => {
  it("defines every var(--...) token referenced across web/src/components/visuals/**/*.tsx in globals.css", () => {
    const defined = parseDefinedCssTokens(readFileSync(GLOBALS_CSS_PATH, "utf8"));
    const files = collectTsxFiles(VISUALS_DIR);
    expect(files.length).toBeGreaterThan(0);

    const violations: Array<{ file: string; missing: string[] }> = [];
    for (const file of files) {
      const referenced = parseReferencedCssTokens(readFileSync(file, "utf8"));
      const missing = referenced.filter((token) => !defined.has(token));
      if (missing.length > 0) {
        violations.push({ file, missing });
      }
    }

    expect(violations).toEqual([]);
  });
});
