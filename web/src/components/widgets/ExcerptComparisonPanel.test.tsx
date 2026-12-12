import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExcerptComparisonPanelProps } from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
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
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    _resetHapticThrottleForTests();
    postMessage = vi.fn();
    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: { postMessage } } },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
  });

  it("renders items with highlighted terms in <mark> elements", () => {
    const { container } = render(<ExcerptComparisonPanel {...props} />);
    expect(screen.getByRole("heading", { name: "Beta in two sources" })).toBeInTheDocument();
    const marks = Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent);
    // Item 1: "Beta", "market risk", "beta" (in "high beta"), "market risk". Item 2 has none.
    expect(marks).toEqual(["Beta", "market risk", "beta", "market risk"]);
  });

  it("switches Passage 1 | Passage 2 on compact viewports and fires selection haptic", () => {
    const { container } = render(<ExcerptComparisonPanel {...props} />);
    const p1 = screen.getByRole("button", { name: "Passage 1" });
    const p2 = screen.getByRole("button", { name: "Passage 2" });
    expect(p1).toHaveAttribute("aria-pressed", "true");
    expect(p2).toHaveAttribute("aria-pressed", "false");
    expect(p1.className).toContain("min-h-[44px]");

    const items = container.querySelectorAll("li[data-excerpt-kind]");
    expect(items[0]).toHaveAttribute("data-active-passage", "true");
    expect(items[1]).toHaveAttribute("data-active-passage", "false");
    expect(items[1].className).toContain("hidden");
    expect(items[1].className).toContain("@lg:flex");

    fireEvent.click(p2);
    expect(p2).toHaveAttribute("aria-pressed", "true");
    expect(p1).toHaveAttribute("aria-pressed", "false");
    expect(items[1]).toHaveAttribute("data-active-passage", "true");
    expect(items[0]).toHaveAttribute("data-active-passage", "false");
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: "haptics.trigger", payload: { pattern: "selection" } }),
    );
  });

  it("filters <mark> highlights interactively when clicking Shared terms chips", () => {
    const { container } = render(<ExcerptComparisonPanel {...props} />);
    const termButton = screen.getByRole("button", { name: "market risk" });
    expect(termButton).toHaveAttribute("aria-pressed", "false");
    expect(termButton.className).toContain("min-h-[44px]");

    fireEvent.click(termButton);
    expect(termButton).toHaveAttribute("aria-pressed", "true");
    expect(Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent)).toEqual([
      "market risk",
      "market risk",
    ]);

    // Clicking the active term clears the filter back to all shared terms
    fireEvent.click(termButton);
    expect(termButton).toHaveAttribute("aria-pressed", "false");
    expect(Array.from(container.querySelectorAll("mark")).map((mark) => mark.textContent)).toEqual([
      "Beta",
      "market risk",
      "beta",
      "market risk",
    ]);
  });

  it("renders excerpts as text (no injected elements) and keeps 44px safe Open source link", () => {
    const { container } = render(<ExcerptComparisonPanel {...props} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/is typed as text, not HTML/)).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0].className).toContain("min-h-[44px]");
  });

  it("shows an empty state with no items", () => {
    render(<ExcerptComparisonPanel title="Empty" items={[]} highlightTerms={[]} />);
    expect(screen.getByText("No excerpts to compare.")).toBeInTheDocument();
  });
});
