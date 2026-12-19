import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AssessmentResultView as ResultData } from "@/generated/api";
import { assertNoJargon } from "@/test/assertNoJargon";
import { AssessmentResultView } from "./AssessmentResultView";
import { FAILED_RESULT, HIDDEN_IDS, PASSED_RESULT } from "./testFixtures";

function renderResult(result: ResultData, onRetake = vi.fn()) {
  return render(<AssessmentResultView result={result} retaking={false} onRetake={onRetake} />);
}

function expectNoIds(container: HTMLElement) {
  const text = container.textContent ?? "";
  for (const hidden of HIDDEN_IDS) expect(text).not.toContain(hidden);
  expect(text).not.toMatch(/\b\d+\s*\/\s*\d+\b/);
  expect(text).not.toMatch(/certified|remediation|critical|ledger|score/i);
}

describe("AssessmentResultView", () => {
  it("says 'You passed' and points to the next lesson once, with no retake", () => {
    const { container } = renderResult(PASSED_RESULT);
    expect(screen.getByRole("heading", { name: "You passed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next lesson: Reading the Balance Sheet" })).toHaveAttribute(
      "href",
      "/learn/session.3_4_next",
    );
    expect(screen.getAllByText("Reading the Balance Sheet")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Take the test again" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Review/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to lessons" })).toHaveAttribute("href", "/learn");
    expectNoIds(container);
    assertNoJargon(container);
  });

  it("says 'Not yet' with review links built from the grader's steps", () => {
    const onRetake = vi.fn();
    const { container } = renderResult(FAILED_RESULT, onRetake);
    expect(screen.getByRole("heading", { name: "Not yet. Review these, then try again" })).toBeInTheDocument();

    const reviews = screen.getByRole("list", { name: "What to review next" });
    const items = within(reviews).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent("WACC weights need work");
    expect(within(items[0]).getByRole("link", { name: "Review this step" })).toHaveAttribute(
      "href",
      "/learn/session.3_3_wacc?beat=beat.3_3_03_wacc",
    );

    fireEvent.click(screen.getByRole("button", { name: "Take the test again" }));
    expect(onRetake).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Back to lessons" })).toHaveAttribute("href", "/learn");
    expectNoIds(container);
    assertNoJargon(container);
  });

  it("links to the lesson start when the grader names no step", () => {
    renderResult({
      ...FAILED_RESULT,
      concept_breakdown: [
        { concept_id: "concept.wacc", status: "gap", summary: "Blend the costs again.", remediation_beat_ids: [] },
      ],
    });
    expect(screen.getByRole("link", { name: "Review the lesson" })).toHaveAttribute("href", "/learn/session.3_3_wacc");
  });

  it("lists every skill checked with a tick or a cross and no ids", () => {
    const { container } = renderResult(FAILED_RESULT);
    const skills = screen.getByRole("region", { name: "Skills checked" });
    const rows = within(skills).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "✓Got it: Compute Cost of Equity using CAPM.",
      "✗Not yet: Blend equity and after-tax debt into WACC.",
    ]);
    expect(within(skills).queryByText(/obj\./)).toBeNull();
    assertNoJargon(container);
  });

  it("shows the retaking state on the button", () => {
    render(<AssessmentResultView result={FAILED_RESULT} retaking onRetake={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Starting your retake…" })).toBeDisabled();
  });

  it("renders markdown tables in question prompts and criterion notes", () => {
    const tablePrompt = "Compare the two years:\n\n| Year | R&D |\n| --- | --- |\n| 2024 | $100 |\n";
    render(
      <AssessmentResultView
        result={{
          ...FAILED_RESULT,
          item_grades: [
            {
              item_id: "item.tbl_1",
              objective_id: "obj.1_05a",
              concept_ids: ["concept.rd_and_lease_capitalization"],
              correct: false,
              justification: "Review the **R&D** schedule.",
              criterion_scores: [
                {
                  criterion_id: "crit.rd",
                  points_awarded: 0,
                  max_points: 1,
                  justification: "| Year | Value |\n| --- | --- |\n| 2024 | $100 |",
                },
              ],
              remediation: null,
              role: "current_lesson",
            },
          ],
        }}
        items={[
          {
            item_id: "item.tbl_1",
            item_type: "multiple_choice",
            objective_id: "obj.1_05a",
            concept_ids: ["concept.rd_and_lease_capitalization"],
            prompt: tablePrompt,
            options: [],
            unit: null,
            accepts_work: false,
            prompt_items: [],
            categories: [],
            artifact_excerpt: null,
            initial_props: null,
            is_interleaved_review: false,
          },
        ]}
        retaking={false}
        onRetake={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.queryByText(/\| --- \|/)).toBeNull();
  });
});
