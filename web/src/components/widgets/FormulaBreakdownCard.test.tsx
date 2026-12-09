import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
