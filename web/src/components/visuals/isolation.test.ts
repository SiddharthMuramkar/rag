/** @vitest-environment node */

// Static isolation & architecture guards for the neutral native A2UI visuals package:
// safe to import from both Lessons and isolated Mastery Tests with zero chart/state libraries.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const VISUALS_DIR = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    const isSource = /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name);
    return isSource ? [full] : [];
  });
}

const FILES = sourceFiles(VISUALS_DIR);

function importsOf(source: string): string[] {
  return Array.from(source.matchAll(/from\s+["']([^"']+)["']/g), (match) => match[1]);
}

describe("visuals package neutral isolation & lean-core guardrails", () => {
  it("never imports lesson, lab, tutor, retrieval, legacy widgets, or chart/state libraries", () => {
    const bannedImports =
      /(^|\/)(lesson|lessons|labs|chat|tutor|retrieval|agent|widgets|recharts|chart\.js|d3|echarts|victory|nivo|zustand|jotai|redux|mobx)(\/|$)/i;
    for (const file of FILES) {
      const source = readFileSync(file, "utf8");
      const offenders = importsOf(source).filter((spec) => bannedImports.test(spec));
      expect({ file, offenders }).toEqual({ file, offenders: [] });
      expect({ file, lessonApi: /\/api\/(?:bff\/api\/)?lesson/i.test(source) }).toEqual({
        file,
        lessonApi: false,
      });
    }
  });

  it("has no clocks, countdowns, or gamification strings", () => {
    for (const file of FILES) {
      const source = readFileSync(file, "utf8");
      expect({ file, interval: /setInterval\s*\(/.test(source) }).toEqual({
        file,
        interval: false,
      });
      expect({
        file,
        bannedFeature: /\b(countdown|leaderboard|streak|gamif|badge_points)\b/i.test(source),
      }).toEqual({ file, bannedFeature: false });
    }
  });

  it("keeps the core VisualRenderer.tsx lean (<= 260 LOC)", () => {
    const rendererPath = join(VISUALS_DIR, "VisualRenderer.tsx");
    const lines = readFileSync(rendererPath, "utf8").split("\n").length;
    expect(lines).toBeLessThanOrEqual(260);
  });
});
