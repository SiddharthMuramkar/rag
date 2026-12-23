import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COURSE_QUESTIONS } from "./courses";
import { ATTRIBUTION, COURSES_PAGE, FOOTER, HOME, LOGIN, SITE, SITE_DESCRIPTION, lessonCount } from "./landing";
import { PRIVACY, TERMS } from "./legal";
import { LOST } from "./lost";

/** Every string inside a copy object. Lines with a number or code in them are filled in with 3. */
function lines(copy: unknown): string[] {
  if (typeof copy === "string") return [copy];
  if (typeof copy === "function") return lines((copy as (value: unknown) => unknown)(3));
  return Object.values(copy as object).flatMap(lines);
}

const COST = HOME.asked.find((q) => q.question === "Does it cost anything?");
const LEGAL = lines([PRIVACY, TERMS]).filter((line) => line !== ATTRIBUTION);
const OURS = lines([SITE, { ...HOME, asked: HOME.asked.filter((q) => q !== COST) }, COURSES_PAGE, LOGIN, FOOTER, LOST, COURSE_QUESTIONS, SITE_DESCRIPTION, lessonCount]);

describe("the words on the public pages", () => {
  it.each([
    ["talk down or sell", /\b(simply|just|easy|easily|unlock|journey|seamless|empower|dive in|master|game.?changer)\b/i],
    ["shout", /!/],
    ["use a dash as a comma", / [-–—] |—/],
    ["promise anything about price", /\b(free|price|pricing|cost|costs|subscription|trial|discount)\b|\$\d/i],
    ["promise anything about returns", /\b(get rich|profits?|guarantee\w*|financial freedom|passive income)\b/i],
  ])("never %s", (_, banned) => {
    expect(OURS.length).toBeGreaterThan(60);
    expect(OURS.filter((line) => banned.test(line))).toEqual([]);
  });

  it("answer the question about money with what's true today, and promise nothing", () => {
    expect(COST?.answer).toMatch(/\btoday\b/);
    expect(COST?.answer).not.toMatch(/\b(free|always|never|forever|will|won't|stay\w*)\b/i);
  });

  it("keep privacy and terms as plain as the rest", () => {
    expect(LEGAL.length).toBeGreaterThan(40);
    expect(LEGAL.filter((line) => /[!—–]| - |\b(simply|just|easy|easily|pursuant|hereby|herein|liab\w+|third.part\w+|service providers?|data|session|functionality)\b/i.test(line))).toEqual([]);
  });

  it("name everything this site keeps in the browser, a new thing included", () => {
    // Read from the code itself. components/lesson is the older lesson page, which nobody reaches any more.
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|^copy|components\/lesson\//.test(f));
    const using = files.map((f) => readFileSync(join("src", f), "utf8")).filter((code) => /(local|session)Storage|STORAGE_KEY/.test(code));
    const keys = new Set(using.flatMap((code) => [...code.matchAll(/["'`]((?:diversified:|ragbot-)[a-z-]+)/g)].map((m) => m[1])));
    expect(keys.size).toBeGreaterThanOrEqual(6);
    for (const key of keys) expect(LEGAL.join(" "), key).toContain(key);
  });
});
