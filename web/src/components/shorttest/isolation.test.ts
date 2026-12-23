/** @vitest-environment node */

// What keeps the short test on its own: it never pulls in lesson, tutor or search code, so nothing on the page can
// give an answer away, and it has no clock.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const FILES = readdirSync(HERE).filter((name) => /\.(ts|tsx)$/.test(name) && !/\.test\.|^testFixtures/.test(name));
const sources = FILES.map((name) => ({ name, source: readFileSync(join(HERE, name), "utf8") }));

describe("the short test on its own", () => {
  it("never imports lesson, tutor, lab or search code", () => {
    expect(FILES).toContain("ShortTestPage.tsx");
    const banned = /(^|\/)(lesson|lessons|chat|tutor|retrieval|agent|curriculum|mastery|progress|lab|labs|player)(\/|$)/i;
    const offenders = sources.flatMap(({ name, source }) => [...source.matchAll(/from\s+["']([^"']+)["']/g)].filter(([, spec]) => banned.test(spec)).map(([, spec]) => `${name}: ${spec}`));
    expect(offenders).toEqual([]);
  });

  it("has no clock", () => {
    for (const { name, source } of sources) expect({ name, clock: /setInterval\s*\(|countdown|timeLeft|secondsLeft/i.test(source) }).toEqual({ name, clock: false });
  });
});
