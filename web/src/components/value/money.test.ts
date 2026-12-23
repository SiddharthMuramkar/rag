import { describe, expect, it } from "vitest";
import { inBox, moneyIn, nudged, readNumber, rough } from "./money";

describe("reading a number somebody typed", () => {
  it.each([
    ["600000", 600000], ["600,000", 600000], ["$600,000", 600000], ["₹ 12,00,000", 1200000], ["600k", 600000], ["1.5 million", 1500000], ["2m", 2000000], [".5", 0.5], ["-2,000", -2000], ["−2000", -2000], ["", 0], ["  ", 0], ["12 lakh", 1200000], ["1.5 crore", 15000000], ["₹2cr", 20000000],
  ])("takes %j as an amount", (typed, amount) => expect(readNumber(typed, "money")).toBe(amount));

  it.each([["5", 5], ["5%", 5], ["4.5", 4.5], ["4,5 %", 4.5], ["-3", -3], ["5.", 5]])("takes %j as a rate", (typed, rate) => expect(readNumber(typed, "percent")).toBe(rate));

  it.each([["abc", "money"], ["12 apples", "money"], ["1.2.3", "money"], ["-", "money"], ["5k", "percent"], ["1,2,3", "percent"], ["3 million", "millions"]] as const)("can't read %j as %s", (typed, unit) => {
    expect(readNumber(typed, unit)).toBeNull();
  });
});

describe("writing an amount", () => {
  it("is exact for what they told us and rounded for what we worked out", () => {
    const { exact, about } = moneyIn("USD");
    expect([exact(600000), exact(-1234.6), exact(-0.2)]).toEqual(["$600,000", "−$1,235", "$0"]);
    expect([about(1454230), about(996000), about(43210), about(-2.34e9), about(0)]).toEqual(["$1.5 million", "$1 million", "$43,000", "−$2.3 billion", "$0"]);
  });

  it("uses their own currency, and still works for a code nobody knows", () => {
    expect(moneyIn("EUR").about(1454230)).toBe("€1.5 million");
    expect(moneyIn("KES").exact(1200)).toMatch(/^KES\s1,200$/);
    expect(moneyIn("").exact(1200)).toBe("1,200");
  });

  it("counts in lakhs and crores where people do", () => {
    const { exact, about, close, typed } = moneyIn("INR");
    expect([exact(1200000), typed(1200000), about(1454230), about(11370000), close(11370000), about(43210)]).toEqual(["₹12,00,000", "12,00,000", "₹15 lakh", "₹1.1 crore", "₹1.14 crore", "₹43,000"]);
  });

  it("has one figure more for amounts that get added up", () => expect(moneyIn("USD").close(1088054)).toBe("$1.09 million"));

  it("writes a picture's amounts, and leaves its rates and words alone", () => {
    const { inPicture } = moneyIn("INR");
    expect([inPicture(1200000, "$"), inPicture(1200000, "$big"), inPicture(1200000, "$bigs"), inPicture(-428000, "+$"), inPicture(5, "+$"), inPicture(0.095, "%1"), inPicture("Tax", "$")]).toEqual(["₹12,00,000", "₹12 lakh", "₹12 lakh", "−₹4,28,000", "+₹5", "9.5%", "Tax"]);
  });

  it("keeps two figures that matter", () => expect([1454230, 1449999, 99.9, 12.6, -8765].map((n) => rough(n))).toEqual([1500000, 1400000, 100, 13, -8800]));
  it("leaves the symbol out of the box", () => {
    expect([inBox(600000), inBox(26.6667, 1), inBox(-5), inBox(-0)]).toEqual(["600,000", "26.7", "−5", "0"]);
    expect([moneyIn("USD").typed(-600000), moneyIn("AED").typed(1200)]).toEqual(["−600,000", "1,200"]);
  });
});

it("Less and More land on round numbers", () => {
  expect([nudged(4.76, 1, true), nudged(4.76, 1, false), nudged(5, 1, true), nudged(5, 1, false)]).toEqual([5, 4, 6, 4]);
  expect([nudged(1.6, 0.1, true), nudged(1.7000000000000002, 0.1, false), nudged(0, 0.5, false)]).toEqual([1.7, 1.6, -0.5]);
});
