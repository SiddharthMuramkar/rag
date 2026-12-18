import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { masteryLabel } from "@/copy/labels";
import { CONCEPT_SHEET } from "@/copy/lesson";
import { BffError } from "@/lib/bff";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ConceptSheet, conceptCardPath } from "./ConceptSheet";
import { CONCEPT_CARD } from "./lessonFixtures";

const bffGet = vi.fn();
vi.mock("@/lib/bff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff")>();
  return { ...actual, bffGet: (...args: unknown[]) => bffGet(...args) };
});

afterEach(() => bffGet.mockReset());

function Harness() {
  const [conceptId, setConceptId] = useState<string | null>(null);
  return (
    <>
      <button type="button" onClick={() => setConceptId("concept.income_statement")}>
        income statement
      </button>
      <ConceptSheet conceptId={conceptId} onClose={() => setConceptId(null)} onSelectConcept={setConceptId} />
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
  it("shows the plain definition, what to learn first and a plain progress label", async () => {
    bffGet.mockResolvedValue(CONCEPT_CARD);
    await openSheet();
    expect(bffGet).toHaveBeenCalledWith(conceptCardPath("concept.income_statement"), expect.anything());
    const sheet = screen.getByTestId("concept-sheet");
    expect(sheet).toHaveClass("lg-glass-sheet");
    expect(screen.getByText(CONCEPT_CARD.concept.plain_definition)).toBeInTheDocument();
    expect(screen.getByText(CONCEPT_SHEET.learnFirst)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revenue" })).toBeInTheDocument();
    expect(screen.getByTestId("concept-mastery")).toHaveTextContent(masteryLabel("introduced"));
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
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Income Statement" })).toBeInTheDocument());
    expect(bffGet).toHaveBeenCalledTimes(2);
  });
});
