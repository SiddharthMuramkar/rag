// The sums a picture is laid out with: if these are off, words run into each other before anyone sees them.

import { describe, expect, it } from "vitest";
import { linesOf, longestWord, rowsOf, textWidth, together } from "./measure";

describe("how wide words are", () => {
  it("counts narrow letters as narrow, and grows with the size and weight of the type", () => {
    expect(textWidth("illicit", 13)).toBeLessThan(textWidth("mammoth", 13) * 0.6);
    expect(textWidth("Rent", 26)).toBeCloseTo(2 * textWidth("Rent", 13));
    expect(textWidth("Rent", 13, 700)).toBeGreaterThan(textWidth("Rent", 13, 400));
  });
  it("gives every amount with as many digits the same width, so a changing number doesn't push anything", () => {
    expect(textWidth("$1,111", 15)).toBeCloseTo(textWidth("$8,989", 15));
  });
  it("counts a space that may not break like any other space, and the invisible mark behind a minus sign as nothing", () => {
    expect(textWidth("one\u00a0\u00a0two", 13)).toBeCloseTo(textWidth("one  two", 13));
    expect(longestWord("−$5,000")).toBeCloseTo(textWidth("−$5,000", 13));
  });
});

describe("where words break", () => {
  it("fills each line before it starts the next", () => {
    const name = "What the bank wants back";
    expect(linesOf(name, textWidth(name, 13) + 1)).toBe(1);
    expect(linesOf(name, textWidth(name, 13) * 0.7)).toBe(2);
    expect(linesOf(name, longestWord(name))).toBeGreaterThan(2);
  });
  it("keeps short double names and a minus sign with its number in one piece, and lets long ones break at the hyphen", () => {
    expect(longestWord("Coca-Cola")).toBeCloseTo(textWidth("Coca‑Cola", 13));
    expect(longestWord("long-established")).toBeLessThan(textWidth("long-established", 13));
    expect(together("−$5")).not.toContain("−$");
  });
});

describe("rows of chips", () => {
  it("start a new row only when the next one doesn't fit", () => {
    expect(rowsOf([100, 100], 10, 210)).toBe(1);
    expect(rowsOf([100, 101], 10, 210)).toBe(2);
    expect(rowsOf([300, 20, 20], 10, 210)).toBe(2);
  });
});
