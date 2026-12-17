import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FinancialComparisonTableProps } from "@/lib/a2ui/schemas";
import { alignOf, FinancialComparisonTable } from "./FinancialComparisonTable";

const props: FinancialComparisonTableProps = {
  title: "Accounting vs economic earnings",
  subtitle: "Same firm, two views",
  columns: [
    { key: "item", label: "Item", align: "left", unit: "" },
    { key: "book", label: "Book", align: "right", unit: "$ m" },
    { key: "market", label: "Market", align: "right", unit: "$ m" },
    { key: "note", label: "Note", align: "center", unit: "" },
  ],
  rows: [
    { item: "Operating income", book: 1234.5, market: 987, note: "Adjusted" },
    { item: "Capex", book: 300, market: "n/a" },
  ],
  highlightColumn: "market",
  footnote: "Figures from the course slide.",
  sourceChunkIds: ["chunk-acct-7"],
};

describe("FinancialComparisonTable", () => {
  it("renders headers with units and the footnote", () => {
    render(<FinancialComparisonTable {...props} />);
    expect(screen.getByRole("columnheader", { name: /Book.*\$ m/ })).toBeInTheDocument();
    expect(screen.getByText("Figures from the course slide.")).toBeInTheDocument();
  });

  it("formats numbers in mono tabular cells and falls back to an em dash for missing cells", () => {
    render(<FinancialComparisonTable {...props} />);
    const book = screen.getByRole("cell", { name: "1,234.5" });
    expect(book).toHaveClass("font-mono", "tabular-nums", "text-right");
    expect(screen.getByRole("cell", { name: "n/a" })).not.toHaveClass("font-mono");
    expect(screen.getAllByRole("cell", { name: "—" })).toHaveLength(1);
  });

  it("highlights the highlight column", () => {
    render(<FinancialComparisonTable {...props} />);
    const header = screen.getByRole("columnheader", { name: /Market/ });
    expect(header).toHaveAttribute("data-highlight", "true");
  });

  it("maps unknown alignment to left", () => {
    expect(alignOf("center")).toBe("center");
    expect(alignOf("sideways")).toBe("left");
  });

  it("shows the empty state with no columns", () => {
    render(<FinancialComparisonTable {...props} columns={[]} rows={[]} />);
    expect(screen.getByText("No columns to show.")).toBeInTheDocument();
  });
});
