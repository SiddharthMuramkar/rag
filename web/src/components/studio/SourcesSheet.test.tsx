import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { turn } from "@/components/lesson/lessonFixtures";
import type { SourceRef } from "@/generated/domain";
import { assertNoJargon } from "@/test/assertNoJargon";
import { collectCitedSources, EVIDENCE_DRAWER_ID, SourcesSheet } from "./SourcesSheet";

function makeRef(overrides: Partial<SourceRef>): SourceRef {
  return {
    chunk_id: "chunk.1_02_default",
    source_id: "src.1_02_default",
    source_kind: "lecture",
    title: "Income Statements Overview",
    locator: "Lecture 2 · 04:10",
    ...overrides,
  };
}

describe("collectCitedSources", () => {
  it("deduplicates citations across cited and paragraph source_refs newest-first and strips raw ids", () => {
    const olderTurn = turn({
      turn_id: "turn.1",
      turn_index: 1,
      tutor_turn: {
        say: [
          {
            text: "Margins compare operating income to revenue.",
            terms: [],
            source_refs: [
              makeRef({
                chunk_id: "chunk.slide_margin_01",
                source_id: "src.slides_2026_acc",
                source_kind: "slide",
                title: "Profitability Metrics Deck",
                locator: "Slide 14",
              }),
              // Blank title + locator should be skipped
              makeRef({
                chunk_id: "chunk.empty",
                source_id: "src.empty",
                source_kind: "post",
                title: "   ",
                locator: "",
              }),
            ],
          },
        ],
        mount: [],
        check: null,
        advance: true,
        cited: [
          makeRef({
            chunk_id: "chunk.lecture_dup",
            source_id: "src.lecture_02",
            source_kind: "lecture",
            title: "Measuring Operating Profits",
            locator: "12:15",
          }),
          makeRef({
            chunk_id: "",
            source_id: "src.note_fallback",
            source_kind: "post",
            title: "",
            locator: "Musings on Markets · Jan 2026",
          }),
        ],
      },
    });

    const newerTurn = turn({
      turn_id: "turn.2",
      turn_index: 2,
      tutor_turn: {
        say: [
          {
            text: "Reconcile EBIT to cash flow.",
            terms: [],
            source_refs: [
              // Same chunk_id as olderTurn's cited ref -> deduplicated
              makeRef({
                chunk_id: "chunk.lecture_dup",
                source_id: "src.lecture_02",
                source_kind: "lecture",
                title: "Measuring Operating Profits",
                locator: "12:15",
              }),
            ],
          },
        ],
        mount: [],
        check: null,
        advance: true,
        cited: [
          makeRef({
            chunk_id: "chunk.sheet_fcff",
            source_id: "src.fcff_workbook",
            source_kind: "sheet",
            title: "FCFF Valuation Workbook",
            locator: "Valuation Output · Row 9",
          }),
        ],
      },
    });

    const collected = collectCitedSources([olderTurn, newerTurn]);

    expect(collected).toHaveLength(4);
    expect(collected.map((item) => item.sourceKind)).toEqual([
      "sheet",
      "lecture",
      "post",
      "slide",
    ]);
    expect(collected[0]).toMatchObject({
      sourceKind: "sheet",
      title: "FCFF Valuation Workbook",
      locator: "Valuation Output · Row 9",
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
});

describe("SourcesSheet", () => {
  it("renders deduplicated cited sources with Lecture, Slide, Sheet, and Post pills and never leaks raw ids", () => {
    const rawRefs: SourceRef[] = [
      makeRef({
        chunk_id: "chunk.raw_lec_991",
        source_id: "src.raw_lec_991",
        source_kind: "lecture",
        title: "Measuring Operating Profits",
        locator: "08:40",
      }),
      makeRef({
        chunk_id: "chunk.raw_lec_991",
        source_id: "src.raw_lec_991",
        source_kind: "lecture",
        title: "Measuring Operating Profits",
        locator: "08:40",
      }),
      makeRef({
        chunk_id: "chunk.raw_sld_992",
        source_id: "src.raw_sld_992",
        source_kind: "slide",
        title: "Accounting Foundations Slides",
        locator: "Slide 22",
      }),
      makeRef({
        chunk_id: "chunk.raw_sht_993",
        source_id: "src.raw_sht_993",
        source_kind: "sheet",
        title: "Operating Income Normalization",
        locator: "Input Sheet · B12",
      }),
      makeRef({
        chunk_id: "chunk.raw_pst_994",
        source_id: "src.raw_pst_994",
        source_kind: "post",
        title: "R&D as Capital Expenditure",
        locator: "Blog Note · Section 2",
      }),
    ];

    const sources = collectCitedSources([
      turn({
        turn_id: "turn.all_kinds",
        tutor_turn: {
          say: [{ text: "All four course material types.", terms: [], source_refs: [] }],
          mount: [],
          check: null,
          advance: true,
          cited: rawRefs,
        },
      }),
    ]);

    const { container } = render(
      <SourcesSheet open={true} sources={sources} onClose={vi.fn()} />,
    );

    const dialog = screen.getByRole("dialog", { name: "Lesson sources" });
    expect(dialog).toHaveAttribute("id", EVIDENCE_DRAWER_ID);
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByRole("heading", { level: 2, name: "Lesson Sources" })).toBeInTheDocument();

    const listItems = within(dialog).getAllByRole("listitem");
    expect(listItems).toHaveLength(4);

    // Human-readable kind pills
    expect(within(dialog).getByText("Lecture")).toBeInTheDocument();
    expect(within(dialog).getByText("Slide")).toBeInTheDocument();
    expect(within(dialog).getByText("Sheet")).toBeInTheDocument();
    expect(within(dialog).getByText("Post")).toBeInTheDocument();

    // Titles and locators appear, raw chunk_id / source_id never appear anywhere in DOM
    expect(within(dialog).getByText("Measuring Operating Profits")).toBeInTheDocument();
    expect(within(dialog).getByText("Input Sheet · B12")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("chunk.raw_");
    expect(container.innerHTML).not.toContain("src.raw_");

    assertNoJargon(container);
  });

  it("renders a calm empty state when there are no sources", () => {
    const { container } = render(
      <SourcesSheet open={true} sources={[]} onClose={vi.fn()} />,
    );

    expect(screen.getByText(/No sources for this lesson yet/i)).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("closes on Escape key and restores focus when dismissed", () => {
    const onClose = vi.fn();

    const { rerender } = render(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={false} sources={[]} onClose={onClose} />
      </>,
    );

    const trigger = screen.getByRole("button", { name: "Sources trigger" });
    trigger.focus();
    expect(trigger).toHaveFocus();

    rerender(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={true} sources={[]} onClose={onClose} />
      </>,
    );

    expect(screen.getByRole("button", { name: "Close sources" })).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={false} sources={[]} onClose={onClose} />
      </>,
    );

    expect(trigger).toHaveFocus();
  });
});
