import { describe, expect, it } from "vitest";
import { normalizeDamodaranMarkdown } from "./markdown";

describe("normalizeDamodaranMarkdown: <u> tags", () => {
  it("removes <u> and </u> and keeps the inner text", () => {
    expect(normalizeDamodaranMarkdown("<u>Bold idea</u> follows.")).toBe("Bold idea follows.");
  });

  it("removes several pairs and uppercase or attributed variants", () => {
    expect(normalizeDamodaranMarkdown("<U>a</U> <u class=\"x\">b</u >")).toBe("a b");
  });

  it("does not touch other tags such as <ul> or <usb>", () => {
    expect(normalizeDamodaranMarkdown("<ul><li>x</li></ul> <usb>")).toBe("<ul><li>x</li></ul> <usb>");
  });
});

describe("normalizeDamodaranMarkdown: currency vs math", () => {
  it("escapes currency dollars that would otherwise pair up as math", () => {
    expect(normalizeDamodaranMarkdown("Equity went from $9,585.00 to $15,524 in a year.")).toBe(
      "Equity went from \\$9,585.00 to \\$15,524 in a year.",
    );
  });

  it("escapes a currency amount with a leading decimal point", () => {
    expect(normalizeDamodaranMarkdown("Only $.50 today")).toBe("Only \\$.50 today");
  });

  it("keeps inline math that contains LaTeX syntax", () => {
    const text = "Use $2 \\times 10^{6}$ shares and $x^2$.";
    expect(normalizeDamodaranMarkdown(text)).toBe(text);
  });

  it("keeps inline math that starts with a letter", () => {
    const text = "The term $\\beta$ is the beta.";
    expect(normalizeDamodaranMarkdown(text)).toBe(text);
  });

  it("escapes currency next to real inline math without touching the math", () => {
    expect(normalizeDamodaranMarkdown("Costs $5 and $x_t$ here")).toBe("Costs \\$5 and $x_t$ here");
  });

  it("keeps display math with $$ on its own lines", () => {
    const text = "Formula:\n\n$$\nWACC = (1-D)k_e + Dk_d(1-t)\n$$\n\nCost $9 total";
    expect(normalizeDamodaranMarkdown(text)).toBe(
      "Formula:\n\n$$\nWACC = (1-D)k_e + Dk_d(1-t)\n$$\n\nCost \\$9 total",
    );
  });

  it("keeps display math that contains digits and dollars inside", () => {
    const text = "$$5 + 3$$";
    expect(normalizeDamodaranMarkdown(text)).toBe(text);
  });

  it("leaves code spans and fenced code alone", () => {
    const text = "Run `echo $5` then:\n```\nprice $9 and $10\n```\nDone $7.";
    expect(normalizeDamodaranMarkdown(text)).toBe(
      "Run `echo $5` then:\n```\nprice $9 and $10\n```\nDone \\$7.",
    );
  });

  it("does not change a dollar sign that is already escaped", () => {
    expect(normalizeDamodaranMarkdown("Already \\$9 here")).toBe("Already \\$9 here");
  });

  it("stops the math search at a blank line", () => {
    // The $ after the blank line is a new paragraph, so the first $5 does not pair with it.
    expect(normalizeDamodaranMarkdown("Pay $5\n\nand $x$")).toBe("Pay \\$5\n\nand $x$");
  });

  it("is idempotent", () => {
    const once = normalizeDamodaranMarkdown("<u>$9,585</u> to $15,524 and $x^2$ and $$E=mc^2$$");
    expect(normalizeDamodaranMarkdown(once)).toBe(once);
  });

  it("returns text without dollars or <u> unchanged", () => {
    const text = "# Heading\n\n| a | b |\n| - | - |\n| 1 | 2 |";
    expect(normalizeDamodaranMarkdown(text)).toBe(text);
  });
});
