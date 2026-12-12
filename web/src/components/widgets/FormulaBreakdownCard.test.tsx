import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FormulaBreakdownCardProps } from "@/lib/a2ui/schemas";
import { FormulaBreakdownCard } from "./FormulaBreakdownCard";

const props: FormulaBreakdownCardProps = {
  title: "Gordon growth terminal value",
  latex: "TV_n = \\frac{FCF_{n}(1+g)}{WACC - g}",
  plainSummary: "Value of all cash flows after year n, growing at a constant rate.",
  variables: [
    { symbol: "FCF_n", name: "Final-year free cash flow", meaning: "Cash flow in year n", unit: "$ m", exampleValue: 100 },
    { symbol: "g", name: "Terminal growth", meaning: "Long-run growth rate", unit: "%", exampleValue: "3%" },
  ],
  workedExample: "With FCF 100, g 3% and WACC 8%: TV = 100 × 1.03 / 0.05 = **2,060**.",
  sourceChunkIds: ["chunk-dcf-2"],
};

describe("FormulaBreakdownCard", () => {
  it("renders the formula through KaTeX in display mode", () => {
    const { container } = render(<FormulaBreakdownCard {...props} />);
    expect(container.querySelector("[data-latex] .katex-display")).not.toBeNull();
    expect(container.querySelector("[data-latex-fallback]")).toBeNull();
  });

  it("shows the plain summary, variables table and worked example", () => {
    render(<FormulaBreakdownCard {...props} />);
    expect(screen.getByRole("heading", { name: props.title })).toBeInTheDocument();
    expect(screen.getByText(props.plainSummary)).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("FCF_n")).toBeInTheDocument();
    expect(within(table).getByText("Terminal growth")).toBeInTheDocument();
    expect(within(table).getByText("3%")).toBeInTheDocument();
    expect(screen.getByText("2,060").tagName).toBe("STRONG");
  });

  it("falls back to the raw LaTeX when the formula does not parse", () => {
    const { container } = render(<FormulaBreakdownCard {...props} latex="\\frac{" />);
    expect(container.querySelector("[data-latex-fallback]")).toHaveTextContent("\\frac{");
  });

  it("keeps [data-latex] as the sole scroll container, [data-formula-box] min-w-0, and table free of min-w-max", () => {
    const { container } = render(<FormulaBreakdownCard {...props} />);
    const formulaBox = container.querySelector("[data-formula-box]");
    expect(formulaBox).not.toBeNull();
    expect(formulaBox!.className).toContain("min-w-0");

    const latexHost = container.querySelector("[data-latex]");
    expect(latexHost).not.toBeNull();
    expect(latexHost!.className).toContain("overflow-x-auto");

    const katexDisplay = latexHost!.querySelector(".katex-display");
    expect(katexDisplay).not.toBeNull();
    expect(katexDisplay!.className).not.toMatch(/overflow-(?:x-)?(?:auto|scroll|hidden)/);
    // No competing nested overflow scroll container inside [data-latex]
    const nestedScrollers = Array.from(latexHost!.querySelectorAll("*")).filter((el) =>
      /overflow-(?:x-)?(?:auto|scroll)/.test(el.className?.toString() ?? ""),
    );
    expect(nestedScrollers).toHaveLength(0);

    const table = screen.getByRole("table");
    expect(table.className).not.toContain("min-w-max");
    expect(table.className).toContain("w-full");
    expect(within(table).getByRole("columnheader", { name: "Symbol" }).className).toContain("sticky");
  });

  describe("mobile portrait ergonomics", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("gives variable chips 44px touch targets and renders tappable stacked variable cards below 448px", () => {
      vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(320);
      render(<FormulaBreakdownCard {...props} />);
      const chip = screen.getByRole("button", { name: "g: Terminal growth" });
      expect(chip.className).toContain("min-h-[44px]");
      expect(chip.className).toContain("min-w-[44px]");

      const cards = screen.getByTestId("variables-cards");
      expect(within(cards).getByRole("button", { name: "Inspect g, Terminal growth" })).toBeInTheDocument();
      fireEvent.click(within(cards).getByRole("button", { name: "Inspect g, Terminal growth" }));
      expect(screen.getByTestId("variable-detail")).toHaveTextContent("Terminal growth");
    });
  });
});
