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
    title: "Session 1: Accounting Foundations",
    locator: "12:10",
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
    },
    sources: [],
    clip: null,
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
          locator: "Slide 14",
        }),
        makeRef({
          chunk_id: "chunk.lecture_dup",
          source_id: "src.lec_dup_old",
          source_kind: "lecture",
          title: "Older duplicate lecture",
          locator: "05:00",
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
          locator: "Valuation Output · Row 9",
        }),
        makeRef({
          chunk_id: "chunk.lecture_dup",
          source_id: "src.lec_dup_new",
          source_kind: "lecture",
          title: "Measuring Operating Profits",
          locator: "08:40",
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
      locator: "Valuation Output · Row 9",
    });
    expect(collected[1]).toMatchObject({
      sourceKind: "lecture",
      title: "Measuring Operating Profits",
      locator: "08:40",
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
        locator: "03:15",
      }),
      {
        key: "pre-1",
        sourceKind: "lecture",
        title: "Riskless Rates",
        locator: "03:15",
      },
      {
        key: "pre-2",
        sourceKind: "lab_guide",
        title: "Reading a 10-K",
        locator: "Part 2",
      },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized.map((item) => item.sourceKind)).toEqual(["lecture", "lab_guide"]);
  });
});

describe("SourcesSheet", () => {
  it("renders deduplicated cited sources with Lecture, Slide, Sheet, Post, and Guide pills and never leaks raw ids", () => {
    const rawRefs: SourceRef[] = [
      makeRef({
        chunk_id: "chunk.raw_lec_991",
        source_id: "src.raw_lec_991",
        source_kind: "lecture",
        title: "Session 3: Measuring Operating Profits",
        locator: "08:40",
      }),
      makeRef({
        chunk_id: "chunk.raw_lec_991",
        source_id: "src.raw_lec_991",
        source_kind: "lecture",
        title: "Session 3: Measuring Operating Profits",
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
      makeRef({
        chunk_id: "chunk.raw_gde_995",
        source_id: "src.raw_gde_995",
        source_kind: "lab_guide",
        title: "Filing Walkthrough",
        locator: "Step 1",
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

    expect(within(dialog).getByText("Session 3: Measuring Operating Profits")).toBeInTheDocument();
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

  it("closes on Escape and backdrop click, traps Tab focus, and restores focus when dismissed", () => {
    const onClose = vi.fn();

    const { rerender } = render(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={false} sources={[]} onClose={onClose} />
      </>,
    );

    expect(screen.queryByRole("dialog", { name: "Lesson sources" })).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Sources trigger" });
    trigger.focus();
    expect(trigger).toHaveFocus();

    rerender(
      <>
        <button type="button">Sources trigger</button>
        <SourcesSheet open={true} sources={[]} onClose={onClose} />
      </>,
    );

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

    expect(trigger).toHaveFocus();
  });
});
