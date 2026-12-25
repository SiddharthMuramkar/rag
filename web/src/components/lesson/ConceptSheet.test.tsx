import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Words } from "@/components/player/Words";
import { masteryLabel } from "@/copy/glass/labels";
import { CONCEPT_SHEET, LESSON_PAGE } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import { BffError } from "@/lib/bff";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ConceptSheet, conceptCardPath, type ConceptCardResponse } from "./ConceptSheet";

const bffGet = vi.fn();
vi.mock("@/lib/bff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff")>();
  return { ...actual, bffGet: (...args: unknown[]) => bffGet(...args) };
});

const CONCEPT_CARD: ConceptCardResponse = {
  concept: {
    concept_id: "concept.income_statement",
    name: "Income Statement",
    plain_definition: "A scorecard of money earned and spent over a stretch of time.",
    track_id: "track.1_accounting",
    abbreviations: ["P&L"],
    introduced_in_session_id: "session.1_01_financial_statements_overview",
  },
  mastery: {
    level: "introduced",
  },
  prerequisites: [
    {
      concept_id: "concept.revenue",
      name: "Revenue",
      plain_definition: "Money a business brings in from selling things.",
      track_id: "track.1_accounting",
      abbreviations: [],
      introduced_in_session_id: null,
    },
  ],
  dependents: [],
  introduced_in_session_title: "1. Financial Statements: An Overview",
};

const REVENUE_CARD: ConceptCardResponse = {
  concept: {
    concept_id: "concept.revenue",
    name: "Revenue",
    plain_definition: "Money a business brings in from selling things.",
    track_id: "track.1_accounting",
    abbreviations: [],
    introduced_in_session_id: "session.1_02_income_statements",
  },
  mastery: {
    level: "working",
  },
  prerequisites: [],
  dependents: [CONCEPT_CARD.concept],
  introduced_in_session_title: "2. Income Statements: Measuring Profits",
  introduced_in_step: 1,
};

afterEach(() => bffGet.mockReset());

function Harness({ card }: { card?: ConceptCardResponse | null }) {
  const [conceptId, setConceptId] = useState<string | null>(null);
  return (
    <>
      <button type="button" onClick={() => setConceptId("concept.income_statement")}>
        income statement
      </button>
      <ConceptSheet
        conceptId={conceptId}
        card={card}
        onClose={() => setConceptId(null)}
        onSelectConcept={setConceptId}
      />
    </>
  );
}

async function openSheet() {
  const utils = render(<Harness />);
  const chip = screen.getByRole("button", { name: "income statement" });
  chip.focus();
  fireEvent.click(chip);
  await screen.findByRole("heading", { name: "Income Statement" });
  return { ...utils, chip };
}

describe("ConceptSheet", () => {
  it("shows the plain definition, what to learn first, abbreviations, lesson link, and a plain progress label", async () => {
    bffGet.mockResolvedValue(CONCEPT_CARD);
    await openSheet();
    expect(bffGet).toHaveBeenCalledWith(conceptCardPath("concept.income_statement"), expect.anything());
    const sheet = screen.getByTestId("concept-sheet");
    expect(sheet).toHaveClass("lg-glass-sheet");
    expect(screen.getByText(CONCEPT_CARD.concept.plain_definition)).toBeInTheDocument();
    expect(screen.getByText(CONCEPT_SHEET.alsoWrittenAs)).toBeInTheDocument();
    expect(screen.getByText("P&L")).toBeInTheDocument();
    expect(screen.getByText(CONCEPT_SHEET.learnFirst)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revenue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1. Financial Statements: An Overview" })).toHaveAttribute(
      "href",
      "/learn/session.1_01_financial_statements_overview",
    );
    expect(screen.getByTestId("concept-mastery")).toHaveTextContent(masteryLabel("introduced"));
    assertNoJargon(document.body);
  });

  it("navigates to a related concept when a chip is clicked", async () => {
    bffGet.mockResolvedValueOnce(CONCEPT_CARD).mockResolvedValueOnce(REVENUE_CARD);
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "Revenue" }));
    await screen.findByRole("heading", { name: "Revenue" });
    expect(bffGet).toHaveBeenLastCalledWith(conceptCardPath("concept.revenue"), expect.anything());
    expect(screen.getByRole("link", { name: "2. Income Statements: Measuring Profits" })).toHaveAttribute(
      "href",
      "/learn/session.1_02_income_statements?step=1",
    );
    expect(screen.getByTestId("concept-mastery")).toHaveTextContent(masteryLabel("working"));
    expect(screen.getByRole("button", { name: CONCEPT_SHEET.close })).toHaveFocus();
    assertNoJargon(document.body);
  });

  it("renders a preloaded card immediately without fetching", () => {
    render(<Harness card={REVENUE_CARD} />);
    fireEvent.click(screen.getByRole("button", { name: "income statement" }));
    expect(screen.getByRole("heading", { name: "Revenue" })).toBeInTheDocument();
    expect(bffGet).not.toHaveBeenCalled();
    assertNoJargon(document.body);
  });

  it("focuses Close, traps Tab inside and closes on Escape with focus restored", async () => {
    bffGet.mockResolvedValue(CONCEPT_CARD);
    const { chip } = await openSheet();
    const close = screen.getByRole("button", { name: CONCEPT_SHEET.close });
    expect(close).toHaveFocus();

    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    const focusables = screen.getByTestId("concept-sheet").querySelectorAll<HTMLElement>("a[href], button");
    const last = focusables[focusables.length - 1];
    expect(last).toHaveFocus();
    fireEvent.keyDown(last!, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(close, { key: "Escape" });
    expect(screen.queryByTestId("concept-sheet")).not.toBeInTheDocument();
    expect(chip).toHaveFocus();
  });

  it("closes when the backdrop is clicked", async () => {
    bffGet.mockResolvedValue(CONCEPT_CARD);
    const { chip } = await openSheet();
    fireEvent.click(screen.getByTestId("concept-sheet-backdrop"));
    expect(screen.queryByTestId("concept-sheet")).not.toBeInTheDocument();
    expect(chip).toHaveFocus();
  });

  it("shows a plain error with Try again, and retries", async () => {
    bffGet.mockRejectedValueOnce(new BffError("server", 500, { detail: "boom" }));
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "income statement" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(CONCEPT_SHEET.loadError);
    assertNoJargon(document.body);

    bffGet.mockResolvedValueOnce(CONCEPT_CARD);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: LESSON_PAGE.tryAgain }));
    });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Income Statement" })).toBeInTheDocument());
    expect(bffGet).toHaveBeenCalledTimes(2);
  });
});

describe("Words Liquid Glass popover", () => {
  it("styles tappable words and meaning popovers with Liquid Glass while keeping start/end splits", async () => {
    const paragraphs = [
      "The company holds cash and other assets today.",
      "Its assets appear alongside liabilities on the balance sheet.",
    ];
    const { container } = render(
      <>
        <Words paragraphs={paragraphs} part="start" />
        <Words paragraphs={paragraphs} part="end" />
      </>,
    );

    const assetsButton = await screen.findByRole("button", { name: "assets" });
    expect(assetsButton).toHaveClass("pl-word");
    const targetId = assetsButton.getAttribute("popovertarget");
    expect(targetId).toBeTruthy();

    // Only the first occurrence of "assets" across both start and end is tappable.
    expect(screen.getAllByRole("button", { name: "assets" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "liabilities" })).toHaveClass("pl-word");

    const popover = container.querySelector<HTMLElement>(`#${CSS.escape(targetId!)}`);
    expect(popover).not.toBeNull();
    expect(popover).toHaveAttribute("popover", "auto");
    expect(popover).toHaveClass("pl-meaning", "lg-glass-popover");
    expect(popover?.querySelector("strong")).toHaveClass("font-display");
    expect(popover?.querySelector(".lg-glass-divider")).not.toBeNull();

    const taughtLink = popover?.querySelector<HTMLAnchorElement>("a[href]");
    expect(taughtLink).toHaveTextContent(PLAYER.seeWord);
    expect(taughtLink).toHaveAttribute("href", "/learn/session.1_00_preview?step=2");
    assertNoJargon(container);
  });
});
