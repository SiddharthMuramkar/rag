import { describe, expect, it } from "vitest";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { COMPANIES, loadPractice, PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";
import { COURSE_QUESTIONS } from "./courses";
import { HISTORY } from "./history";
import { CHROME_TIERS, findJargon } from "./jargon";
import { LABS } from "./labs";
import { LAB_TITLES, LESSONS } from "./lessons";
import { PROGRESS } from "./progress";
import { ACCOUNT_MENU } from "./strings";
import * as value from "./value";
import * as workbook from "./workbook";

/** Words and marks these pages never use, from the product's own writing rules. */
const NEVER = /\b(simply|just|unlock\w*|journey|seamless\w*|empower\w*|dive in|master\w*|game-changer|beats?|sessions?)\b|[!—–]| - /i;

/** Every line in a copy object, with the ones that take a number or a name filled in. Addresses aren't words. */
function linesOf(copy: unknown): string[] {
  if (typeof copy === "function") return linesOf((copy as (...args: string[]) => unknown)("1", "12", "3", "4"));
  if (typeof copy === "object" && copy !== null) return Object.values(copy).flatMap(linesOf);
  return String(copy).startsWith("https://") ? [] : [String(copy)];
}

describe("the words on the pages around a lesson", () => {
  it("are plain: no jargon, no hype and no dashes standing in for commas", () => {
    for (const line of [LESSONS, LAB_TITLES, LABS, PROGRESS, ACCOUNT_MENU].flatMap(linesOf)) {
      expect(line, line).not.toMatch(NEVER);
      expect(findJargon(line, CHROME_TIERS), line).toEqual([]);
    }
  });

  it("have a question for every course", () => {
    expect(Object.keys(COURSE_QUESTIONS).sort()).toEqual(COURSE_CATALOG.map((c) => c.slug).sort());
  });

  it("stay as plain for the earlier course and for valuing a business", () => {
    for (const line of [HISTORY, value, workbook].flatMap(linesOf)) {
      expect(line, line).not.toMatch(NEVER);
      expect(findJargon(line, CHROME_TIERS), line).toEqual([]);
    }
  });

  it("count lessons the way someone would say it", () => {
    expect([LESSONS.count(0, 12), LESSONS.count(4, 12), LESSONS.count(12, 12)]).toEqual(["12 lessons", "4 of 12 done", "All 12 done"]);
    expect([PROGRESS.lessonsDone(1), PROGRESS.testsTaken(2), PROGRESS.more(1)]).toEqual(["1 lesson done", "2 short tests taken", "Show 1 more lesson"]);
  });

  it("say how much of a lesson is left, at two to three minutes a step", () => {
    expect(([1, 2, 3] as const).map(LESSONS.stepsLeft)).toEqual(["Step 1 of 3, about 8 minutes left", "Step 2 of 3, about 5 minutes left", "Step 3 of 3, about 3 minutes left"]);
  });

  it("have a sentence for every choice in a practice, and quote one they don't know", async () => {
    const practices = await Promise.all(PRACTICE_LABS.map((lab) => loadPractice(lab.id, COMPANIES[0].slug)));
    const choices = practices.flatMap((p) => p!.decision.questions.flatMap((q) => q.calls.map((c) => c.value)));
    expect(choices).toHaveLength(9);
    for (const choice of choices) expect(PROGRESS.decision("Costco", choice, null), choice).not.toMatch(/[“—]/);
    expect(PROGRESS.decision("Costco", "Hold", null)).toBe("You looked at Costco and decided “Hold”.");
  });

  it("turn a goal into a question", () => {
    expect(PROGRESS.stillAsk("read a receipt.")).toBe("Can you still read a receipt?");
  });
});
