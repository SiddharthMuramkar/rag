import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExcerptComparisonPanelProps } from "@/lib/a2ui/schemas";
import { ExcerptComparisonPanel, splitHighlight } from "./ExcerptComparisonPanel";

const props: ExcerptComparisonPanelProps = {
  title: "Beta in two sources",
  items: [
    {
      chunkId: "chunk-a",
      sourceKind: "slide",
      label: "Slide 12",
      excerpt: "Beta measures market risk. A high beta means more market risk.",
      sourceUrl: "https://example.edu/s12.pdf",
      metaSummary: "Session 3 · p. 12",
    },
    {
      chunkId: "chunk-b",
      sourceKind: "transcript",
      label: "Lecture part 1 of 4",
      excerpt: "<img src=x onerror=alert(1)> is typed as text, not HTML.",
      sourceUrl: "javascript:alert(1)",
      metaSummary: "Channel · 10:00",
    },
  ],
  highlightTerms: ["market risk", "beta"],
};

describe("splitHighlight", () => {
  it("splits on terms case-insensitively and prefers the longer term", () => {
    expect(splitHighlight("Beta and market risk", ["beta", "market risk"])).toEqual([
      { text: "Beta", highlighted: true },
      { text: " and ", highlighted: false },
      { text: "market risk", highlighted: true },
    ]);
  });

  it("escapes regex characters in terms and ignores empty terms", () => {
    expect(splitHighlight("cost (k_d) = 5%", ["(k_d)", "  "])).toEqual([
      { text: "cost ", highlighted: false },
      { text: "(k_d)", highlighted: true },
      { text: " = 5%", highlighted: false },
    ]);
  });

  it("returns the text as one plain part with no terms", () => {
    expect(splitHighlight("plain", [])).toEqual([{ text: "plain", highlighted: false }]);
  });
});

describe("ExcerptComparisonPanel", () => {
  it("renders items with highlighted terms in <mark> elements", () => {
    const { container } = render(<ExcerptComparisonPanel {...props} />);
    expect(screen.getByRole("heading", { name: "Beta in two sources" })).toBeInTheDocument();
    const marks = Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent);
    // Item 1: "Beta", "market risk", "beta" (in "high beta"), "market risk". Item 2 has none.
    expect(marks).toEqual(["Beta", "market risk", "beta", "market risk"]);
  });

  it("renders excerpts as text (no injected elements) and drops unsafe links", () => {
    const { container } = render(<ExcerptComparisonPanel {...props} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/is typed as text, not HTML/)).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("shows an empty state with no items", () => {
    render(<ExcerptComparisonPanel title="Empty" items={[]} highlightTerms={[]} />);
    expect(screen.getByText("No excerpts to compare.")).toBeInTheDocument();
  });
});
