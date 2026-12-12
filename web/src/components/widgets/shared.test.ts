import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { deltaTone, finColor, KatexFormula, renderLatex, safeHref, shouldSoftWrapLatex, signedNumber, buttonClass, WidgetCard, SafeLink } from "./shared";

describe("safeHref", () => {
  it("allows absolute http and https URLs", () => {
    expect(safeHref("https://example.com")).toBe("https://example.com");
    expect(safeHref("http://example.com/a?b=1")).toBe("http://example.com/a?b=1");
  });

  it("allows a same-origin path with a single leading slash", () => {
    expect(safeHref("/ok/path")).toBe("/ok/path");
  });

  it("rejects a backslash after the leading slash (browsers read it as another host)", () => {
    expect(safeHref("/\\evil.example/x")).toBeUndefined();
  });

  it("rejects a tab inside a leading-slash path", () => {
    expect(safeHref("/\t/evil.example/x")).toBeUndefined();
  });

  it("rejects other control characters in a same-origin path", () => {
    expect(safeHref("/ok\n/path")).toBeUndefined();
    expect(safeHref("/ok\r/path")).toBeUndefined();
  });

  it("rejects protocol-relative URLs", () => {
    expect(safeHref("//evil.example")).toBeUndefined();
  });

  it("rejects javascript: URLs", () => {
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
  });

  it("rejects empty, relative and non-http schemes", () => {
    expect(safeHref("")).toBeUndefined();
    expect(safeHref("   ")).toBeUndefined();
    expect(safeHref("page.html")).toBeUndefined();
    expect(safeHref("mailto:someone@example.com")).toBeUndefined();
    expect(safeHref("data:text/html,hi")).toBeUndefined();
  });

  it("rejects an absolute URL that contains a control character", () => {
    expect(safeHref("https://exam\tple.com")).toBeUndefined();
  });
});

describe("KatexFormula and single-scroller discipline", () => {
  it("makes [data-latex] the sole horizontal scroll container without competing overflow on .katex-display", () => {
    const { container } = render(
      createElement(KatexFormula, {
        latex: "\\text{Free Cash Flow} = \\text{Operating Cash Flow} - \\text{Capital Expenditures}",
        displayMode: true,
      }),
    );
    const host = container.querySelector("[data-latex]");
    expect(host).not.toBeNull();
    expect(host!.className).toContain("overflow-x-auto");
    expect(host!.className).toContain("overscroll-x-contain");
    expect(host!.className).toContain("py-2.5");
    expect(host!.className).toContain("katex-wrap");

    const display = host!.querySelector(".katex-display");
    expect(display).not.toBeNull();
    expect(display!.className).not.toMatch(/overflow-(?:x-)?(?:auto|scroll)/);
  });

  it("narrows shouldSoftWrapLatex to prose/arrow chains so algebraic fractions scroll intact", () => {
    expect(shouldSoftWrapLatex("\\text{Revenue} \\rightarrow \\text{Operating Income} \\rightarrow \\text{FCFF}")).toBe(true);
    expect(shouldSoftWrapLatex("TV_n = \\frac{FCF_n (1 + g)}{WACC - g} + \\frac{FCF_1}{(1+WACC)^1}")).toBe(false);
    expect(shouldSoftWrapLatex("NPV = \\sum_{t=1}^{n} \\frac{CF_t}{(1+r)^t} - CF_0")).toBe(false);
  });

  it("applies @container on WidgetCard and 44pt coarse touch ergonomics on buttons and links", () => {
    const link = createElement(SafeLink, { href: "https://example.edu" }, "Source");
    const { container } = render(
      createElement(WidgetCard, { name: "TestWidget", accent: "cash" }, link),
    );
    const card = container.querySelector('[data-widget="TestWidget"]');
    expect(card?.className).toContain("@container");
    expect(card?.className).toContain("p-3.5");
    expect(buttonClass("primary")).toContain("min-h-[44px]");
    expect(container.querySelector("a")?.className).toContain("min-h-[44px]");
  });

  it("keeps [data-latex] .katex-display overflow: visible in globals.css so it never competes with [data-latex]", () => {
    const css = readFileSync(path.resolve(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(/\[data-latex\]\s+\.katex-display\s*\{[^}]*overflow:\s*visible;/);
  });

  it("renders inline formulas and plain-text fallbacks safely", () => {
    const inline = render(createElement(KatexFormula, { latex: "E = mc^2", displayMode: false }));
    expect(inline.container.querySelector("span[data-latex]")).not.toBeNull();

    const fallback = render(createElement(KatexFormula, { latex: "\\frac{", displayMode: true }));
    expect(fallback.container.querySelector("[data-latex-fallback]")).toHaveTextContent("\\frac{");
    expect(renderLatex("\\frac{", true)).toBeNull();
  });

  it("formats signed numbers, delta tones, and finance color CSS variables", () => {
    expect(deltaTone(0)).toBe("flat");
    expect(deltaTone(2, false)).toBe("good");
    expect(deltaTone(2, true)).toBe("bad");
    expect(signedNumber(1.25)).toBe("+1.25");
    expect(signedNumber(-0.4)).toBe("\u22120.4");
    expect(signedNumber(0)).toBe("0");
    expect(finColor("cash")).toBe("var(--fin-cash)");
    expect(finColor("equity", "ink")).toBe("var(--fin-equity-ink)");
  });
});
