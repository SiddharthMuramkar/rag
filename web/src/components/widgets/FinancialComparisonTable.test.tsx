import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FinancialComparisonTableProps } from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders headers with units, sticky col-0, 11px Focus pill, overscroll-x-contain, and hover scoping", () => {
    const { container } = render(<FinancialComparisonTable {...props} />);
    expect(screen.getByRole("columnheader", { name: /Book.*\$ m/ })).toBeInTheDocument();
    expect(screen.getByText("Figures from the course slide.")).toBeInTheDocument();

    const rowHeader = screen.getByRole("rowheader", { name: "Operating income" });
    expect(rowHeader.className).toContain("sticky");
    expect(rowHeader.className).toContain("left-0");
    expect(rowHeader.className).toContain("bg-[var(--paper)]");

    const focusPill = screen.getByText("Focus");
    expect(focusPill.className).toContain("text-[11px]");

    const scroller = container.querySelector(".overflow-x-auto");
    expect(scroller?.className).toContain("overscroll-x-contain");

    const bodyRow = container.querySelector("tbody tr");
    expect(bodyRow?.className).toContain("[@media(hover:hover)]:hover:bg-[var(--wash)]/70");
  });

  it("formats numbers in mono tabular cells and falls back to an em dash for missing cells", () => {
    render(<FinancialComparisonTable {...props} />);
    const book = screen.getByRole("cell", { name: "1,234.5" });
    expect(book).toHaveClass("font-mono", "tabular-nums", "text-right");
    expect(screen.getByRole("cell", { name: "n/a" })).not.toHaveClass("font-mono");
    expect(screen.getAllByRole("cell", { name: "—" })).toHaveLength(1);
  });

  it("highlights the highlight column with active bg-fin-structure-bg", () => {
    render(<FinancialComparisonTable {...props} />);
    const header = screen.getByRole("columnheader", { name: /Market/ });
    expect(header).toHaveAttribute("data-highlight", "true");
    expect(header.className).toContain("bg-fin-structure-bg");
  });

  it("toggles between Cards and Table views with 44px buttons and selection haptic", () => {
    render(<FinancialComparisonTable {...props} />);
    const cardsBtn = screen.getByRole("button", { name: "Cards" });
    const tableBtn = screen.getByRole("button", { name: "Table" });
    expect(cardsBtn.className).toContain("min-h-[44px]");
    expect(tableBtn.className).toContain("min-h-[44px]");

    fireEvent.click(cardsBtn);
    expect(cardsBtn).toHaveAttribute("aria-pressed", "true");
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: "haptics.trigger", payload: { pattern: "selection" } }),
    );

    const cards = screen.getByTestId("comparison-cards");
    expect(within(cards).getByText("Operating income")).toBeInTheDocument();
    expect(within(cards).getByText("1,234.5")).toBeInTheDocument();
    expect(within(cards).getByText("Capex")).toBeInTheDocument();
    expect(within(cards).getAllByText("Focus")).toHaveLength(2);

    fireEvent.click(tableBtn);
    expect(tableBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("comparison-cards")).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("automatically defaults to stacked Cards view on narrow (<448px) containers", () => {
    const callbacks: Array<() => void> = [];
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => 313);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          callbacks.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );

    render(<FinancialComparisonTable {...props} />);
    act(() => {
      for (const cb of callbacks) cb();
    });
    expect(screen.getByTestId("comparison-cards")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cards" })).toHaveAttribute("aria-pressed", "true");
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
