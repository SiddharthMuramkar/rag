import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ClassroomTurn } from "@/generated/classroom";
import type { SourceRef } from "@/generated/domain";
import { assertNoJargon } from "@/test/assertNoJargon";
import {
  collectCitedSources,
  EVIDENCE_DRAWER_ID,
  normalizeSourceRefs,
  SourcesSheet,
} from "./SourcesSheet";

function makeRef(over: Partial<SourceRef> = {}): SourceRef {
  return {
    chunk_id: "chunk.default_01",
    source_id: "src.default_01",
    source_kind: "lecture",
    title: "Accounting Foundations",
    locator: "Accounting 101 · Session 1",
    excerpt: null,
    ...over,
  };
}

function makeTurn(over: Partial<ClassroomTurn> = {}): ClassroomTurn {
  return {
    turn_id: "cturn.1",
    client_turn_id: "client.1",
    step: 1,
    kind: "ask",
    question: "How do I read operating income?",
    answer: {
      moves: [],
      say: ["Start with operating profit before financing costs."],
      picture: null,
      next_questions: [],
      cited_chunk_ids: [],
      breakdown: null,
    },
    sources: [],
    created_at: "2026-12-22T00:00:00Z",
    ...over,
  };
}

describe("collectCitedSources", () => {
  it("collects newest-first, deduplicates, defaults empty titles, skips blanks, and strips internal ids", () => {
    const olderTurn = makeTurn({
      turn_id: "cturn.1",
      sources: [
        makeRef({
          chunk_id: "chunk.slide_acc_01",
          source_id: "src.slides_2026_acc",
          source_kind: "slide",
          title: "Accounting Foundations Slides",
          locator: "Accounting 101 · Slide 14",
        }),
        makeRef({
          chunk_id: "chunk.lecture_dup",
          source_id: "src.lec_dup_old",
          source_kind: "lecture",
          title: "Older duplicate lecture",
          locator: "Accounting 101 · Session 2",
        }),
        makeRef({
          chunk_id: "chunk.blank",
          source_id: "src.blank",
          source_kind: "post",
          title: "   ",
          locator: "   ",
        }),
      ],
    });

    const newerTurn = makeTurn({
      turn_id: "cturn.2",
      sources: [
        makeRef({
          chunk_id: "chunk.sheet_fcff",
          source_id: "src.fcff_workbook",
          source_kind: "sheet",
          title: "FCFF Valuation Workbook",
          locator: "Valuation · Course data",
        }),
        makeRef({
          chunk_id: "chunk.lecture_dup",
          source_id: "src.lec_dup_new",
          source_kind: "lecture",
          title: "Measuring Operating Profits",
          locator: "Accounting 101 · Session 3",
        }),
        makeRef({
          chunk_id: "",
          source_id: "src.post_musings",
          source_kind: "post",
          title: "",
          locator: "Musings on Markets · Jan 2026",
        }),
      ],
    });

    const collected = collectCitedSources([olderTurn, newerTurn]);

    expect(collected.map((item) => item.sourceKind)).toEqual([
      "sheet",
      "lecture",
      "post",
      "slide",
    ]);
    expect(collected[0]).toMatchObject({
      sourceKind: "sheet",
      title: "FCFF Valuation Workbook",
      locator: "Valuation · Course data",
    });
    expect(collected[1]).toMatchObject({
      sourceKind: "lecture",
      title: "Measuring Operating Profits",
      locator: "Accounting 101 · Session 3",
    });
    expect(collected[2]).toMatchObject({
      sourceKind: "post",
      title: "Course note",
      locator: "Musings on Markets · Jan 2026",
    });

    const serialized = JSON.stringify(collected);
    expect(serialized).not.toContain("chunk.sheet_fcff");
    expect(serialized).not.toContain("chunk.lecture_dup");
    expect(serialized).not.toContain("src.fcff_workbook");
    expect(serialized).not.toContain("src.slides_2026_acc");
  });

  it("normalizes mixed raw SourceRef and CitedSourceItem entries without duplicates", () => {
    const normalized = normalizeSourceRefs([
      makeRef({
        chunk_id: "",
        source_id: "src.1",
        source_kind: "lecture",
        title: "Riskless Rates",
        locator: "Finance Foundations · Session 2",
      }),
      {
        key: "pre-1",
        sourceKind: "lecture",
        title: "Riskless Rates",
        locator: "Finance Foundations · Session 2",
      },
      {
        key: "pre-2",
        sourceKind: "lab_guide",
        title: "Reading a 10-K",
        locator: "Practice Guide · Page 2",
      },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized.map((item) => item.sourceKind)).toEqual(["lecture", "lab_guide"]);
  });
});

describe("SourcesSheet", () => {
  it("renders deduplicated cited sources with Quote icon on Lecture, clean locators, and never leaks raw ids", () => {
    const rawRefs: SourceRef[] = [
      makeRef({
        chunk_id: "chunk.raw_lec_991",
        source_id: "src.raw_lec_991",
        source_kind: "lecture",
        title: "Measuring Operating Profits",
        locator: "Accounting 101 · Session 3",
        excerpt: "Operating income measures profit before financing choices.",
      }),
      makeRef({
        chunk_id: "chunk.raw_lec_991",
        source_id: "src.raw_lec_991",
        source_kind: "lecture",
        title: "Measuring Operating Profits",
        locator: "Accounting 101 · Session 3",
      }),
      makeRef({
        chunk_id: "chunk.raw_sld_992",
        source_id: "src.raw_sld_992",
        source_kind: "slide",
        title: "Accounting Foundations Slides",
        locator: "Accounting 101 · Slide 22",
      }),
      makeRef({
        chunk_id: "chunk.raw_sht_993",
        source_id: "src.raw_sht_993",
        source_kind: "sheet",
        title: "Operating Income Normalization",
        locator: "Accounting 101 · Company financial statement",
      }),
      makeRef({
        chunk_id: "chunk.raw_pst_994",
        source_id: "src.raw_pst_994",
        source_kind: "post",
        title: "R&D as Capital Expenditure",
        locator: "Corporate Finance · Article",
      }),
      makeRef({
        chunk_id: "chunk.raw_gde_995",
        source_id: "src.raw_gde_995",
        source_kind: "lab_guide",
        title: "Filing Walkthrough",
        locator: "Practice Guide · Page 1",
        excerpt: "Should not appear for lab_guide.",
      }),
    ];

    const sources = collectCitedSources([makeTurn({ sources: rawRefs })]);

    const { container } = render(
      <SourcesSheet open={true} sources={sources} onClose={vi.fn()} />,
    );

    const dialog = screen.getByRole("dialog", { name: "Lesson sources" });
    expect(dialog).toHaveAttribute("id", EVIDENCE_DRAWER_ID);
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.className).toContain("lg-glass-sheet");
    expect(dialog.className).toContain("max-sm:max-h-[75dvh]");
    expect(dialog.className).toContain("max-sm:rounded-t-[20px]");
    expect(screen.getByTestId("sources-grab-bar")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("heading", { level: 2, name: "Lesson Sources" }),
    ).toBeInTheDocument();

    const listItems = within(dialog).getAllByRole("listitem");
    expect(listItems).toHaveLength(5);

    expect(within(dialog).getByText("Lecture")).toBeInTheDocument();
    expect(within(dialog).getByText("Slide")).toBeInTheDocument();
    expect(within(dialog).getByText("Sheet")).toBeInTheDocument();
    expect(within(dialog).getByText("Post")).toBeInTheDocument();
    expect(within(dialog).getByText("Guide")).toBeInTheDocument();

    expect(within(dialog).getByText("Measuring Operating Profits")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Operating income measures profit before financing choices."),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText("Should not appear for lab_guide.")).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain("chunk.raw_");
    expect(container.innerHTML).not.toContain("src.raw_");
    expect(container.innerHTML).not.toContain("lucide-video");

    assertNoJargon(container);
  });

  it("scopes to focusedSourceKey with a Show all lesson sources button and truncates long excerpts", () => {
    const longQuote =
      "Market value weights reflect what it actually costs a company to raise debt and equity capital today. " +
      "Book value weights reflect historical accounting balances that can dramatically understate equity and " +
      "overstate cheap debt, pulling the computed cost of capital below the true hurdle rate.";

    const sources = normalizeSourceRefs([
      makeRef({
        chunk_id: "chunk.t4_13_lec",
        title: "Financing Weights & Cost of Capital",
        locator: "Corporate Finance · Session 13",
        excerpt: longQuote,
      }),
      makeRef({
        chunk_id: "chunk.t4_13_sld",
        source_kind: "slide",
        title: "Current Cost of Capital: Disney",
        locator: "Corporate Finance · Slide 7",
        excerpt: "Disney's cost of capital is 7.81%.",
      }),
    ]);

    const { container } = render(
      <SourcesSheet
        open={true}
        sources={sources}
        focusedSourceKey={sources[0]?.key}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Lesson sources" });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(1);
    const quoteEl = dialog.querySelector("blockquote")!;
    expect(quoteEl.textContent!.length).toBeLessThanOrEqual(240);
    expect(quoteEl.textContent!.endsWith("…")).toBe(true);

    fireEvent.click(within(dialog).getByRole("button", { name: "Show full quote" }));
    expect(dialog.querySelector("blockquote")!.textContent).toBe(longQuote);
    expect(within(dialog).getByRole("button", { name: "Show less" })).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Show all lesson sources (2)" }),
    );
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
    expect(within(dialog).getByText("Current Cost of Capital: Disney")).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders a calm empty state when there are no sources", () => {
    const { container } = render(
      <SourcesSheet open={true} sources={[]} onClose={vi.fn()} />,
    );

    expect(screen.getByText(/No sources for this lesson yet/i)).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("closes on Escape and backdrop click, locks body scroll, traps Tab focus, and restores focus", () => {
    const onClose = vi.fn();
    document.body.style.overflow = "";

    const { rerender } = render(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={false} sources={[]} onClose={onClose} />
      </>,
    );

    expect(screen.queryByRole("dialog", { name: "Lesson sources" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");

    const trigger = screen.getByRole("button", { name: "Sources trigger" });
    trigger.focus();
    expect(trigger).toHaveFocus();

    rerender(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={true} sources={[]} onClose={onClose} />
      </>,
    );

    expect(document.body.style.overflow).toBe("hidden");
    const closeButton = screen.getByRole("button", { name: "Close sources" });
    expect(closeButton).toHaveFocus();

    // Tab wraps back to the only focusable element inside the sheet.
    fireEvent.keyDown(window, { key: "Tab" });
    expect(closeButton).toHaveFocus();
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(closeButton).toHaveFocus();

    fireEvent.click(screen.getByTestId("sources-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={false} sources={[]} onClose={onClose} />
      </>,
    );

    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();
  });
});
