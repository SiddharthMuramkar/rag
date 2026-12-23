import { describe, expect, it } from "vitest";
import { findLessons, markWords } from "./findLessons";
import { COURSE_CATALOG } from "./curriculum/courseCatalog";
import { loadOutline } from "./lessons";

const ids = (typed: string, outline: Parameters<typeof findLessons>[1] = null) => findLessons(typed, outline).found.map((f) => f.id);
const nameOf = (id: string) => COURSE_CATALOG.flatMap((c) => c.lessons).find((l) => l.id === id)!.name;
const BANK = "session.1_01_financial_statements_overview";

describe("findLessons", () => {
  it("finds a lesson by a word in its name, in any of the seven courses", () => {
    expect(ids("inflation")[0]).toBe("session.3_10_inflation");
    expect(ids("Bitcoin")).toEqual(["session.6_40_bitcoin_and_crypto"]);
    expect(ids("infl")[0]).toBe("session.3_10_inflation");
  });

  it("finds a lesson by what the professor calls it", () => {
    const { found } = findLessons("terminal value", null);
    expect(found.map((f) => f.id)).toEqual(["session.4_32_valuation_terminal_value", "session.5_09_terminal_value"]);
    expect(found[0].line).toBe("Valuation: Terminal Value");
  });

  it("finds a lesson by the question one of its steps asks, and says which", async () => {
    const outline = await loadOutline();
    const { found, near } = findLessons("why is there less in the bank", outline);
    expect(found[0]).toEqual({ id: BANK, line: "You made $18,000. So why is there less in the bank?" });
    expect(near).toBe(false);
  });

  it("finds a lesson by what it teaches when no title says it", async () => {
    const { found } = findLessons("less cash", await loadOutline());
    expect(found[0].id).toBe(BANK);
    expect(found[0].line).toMatch(/ends up with less cash/);
  });

  it("puts a match in the name before a match further down, and shows what the professor calls it", () => {
    const { found } = findLessons("inflation", null);
    expect(found[0]).toEqual({ id: "session.3_10_inflation", line: "Inflation" });
    expect(ids("dividends")).toContain("session.7_08_dividends_across_life_cycle");
    expect(ids("dividends")).toContain("session.4_24_dividend_trends_measures");
  });

  it("offers the nearest lessons when none has every word", async () => {
    const near = findLessons("less money in my bank account today", await loadOutline());
    expect(near.near).toBe(true);
    expect(near.found.length).toBeGreaterThan(2);
    expect(near.found.every(({ id, line }) => /money|bank|account/.test(`${nameOf(id)} ${line}`.toLowerCase()))).toBe(true);
  });

  it("finds nothing for a word that is nowhere, and stays quiet for blanks", () => {
    expect(findLessons("zebra", null)).toMatchObject({ found: [], near: false });
    expect(findLessons("  ?! ", null)).toEqual({ found: [], near: false, words: [] });
  });

  it("still searches when only small words were typed", () => {
    expect(ids("what is")).toContain("session.3_04_what_is_risk");
  });

  it("takes any characters as plain text", () => {
    expect(() => findLessons("(a+)+$ [\\", null)).not.toThrow();
  });
});

describe("markWords", () => {
  it("marks whole words that begin with what was typed and keeps the text intact", () => {
    const pieces = markWords("You made $18,000. So why is there less in the bank?", ["less", "bank"]);
    expect(pieces.map((p) => p.text).join("")).toBe("You made $18,000. So why is there less in the bank?");
    expect(pieces.filter((p) => p.hit).map((p) => p.text)).toEqual(["less", "bank"]);
  });

  it("doesn't mark the middle of a word", () => {
    expect(markWords("A blessing", ["less"]).some((p) => p.hit)).toBe(false);
  });
});
