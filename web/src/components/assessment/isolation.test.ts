/** @vitest-environment node */

// Static guards for the short test: it never pulls in lesson, chat, tutor or
// retrieval code, and it has no clocks (no setInterval, no countdown).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const TEST_ROUTE = fileURLToPath(new URL("../../app/test", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    const isSource = /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) && name !== "testFixtures.ts";
    return isSource ? [full] : [];
  });
}

const FILES = [...sourceFiles(HERE), ...sourceFiles(TEST_ROUTE)];

function importsOf(source: string): string[] {
  return Array.from(source.matchAll(/from\s+["']([^"']+)["']/g), (match) => match[1]);
}

describe("short test isolation", () => {
  it("finds the test sources", () => {
    expect(FILES.some((file) => file.endsWith("AssessmentSurface.tsx"))).toBe(true);
    expect(FILES.some((file) => file.endsWith("page.tsx"))).toBe(true);
  });

  it("never imports lesson, chat, tutor, labs or retrieval code", () => {
    const banned = /(^|\/)(lesson|lessons|chat|tutor|retrieval|agent|curriculum|mastery|progress|lab|labs)(\/|$)/i;
    for (const file of FILES) {
      const offenders = importsOf(readFileSync(file, "utf8")).filter((spec) => banned.test(spec));
      expect({ file, offenders }).toEqual({ file, offenders: [] });
    }
  });

  it("has no clocks: no setInterval and no countdown or timer", () => {
    for (const file of FILES) {
      const source = readFileSync(file, "utf8");
      expect({ file, interval: /setInterval\s*\(/.test(source) }).toEqual({ file, interval: false });
      expect({ file, countdown: /countdown|timeLeft|time left|secondsLeft|Timer\b/i.test(source) }).toEqual({
        file,
        countdown: false,
      });
    }
  });

  it("keeps every source file at 300 lines or fewer", () => {
    for (const file of FILES) {
      const lines = readFileSync(file, "utf8").split("\n").length;
      expect({ file, ok: lines <= 300 }).toEqual({ file, ok: true });
    }
  });
});
