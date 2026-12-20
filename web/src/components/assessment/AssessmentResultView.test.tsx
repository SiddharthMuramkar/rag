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
            visual_snapshot: null,
            is_interleaved_review: false,
            is_repeated: false,
          },
        ]}
        retaking={false}
        onRetake={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.queryByText(/\| --- \|/)).toBeNull();
  });

  it("offers optional Review with Tutor even after passing when a question was missed, routing earlier misses back", () => {
    const onStartReview = vi.fn();
    const earlierHandoff = {
      item_id: "item.rev_1",
      concept_id: "concept.income_statement_basics",
      concept_title: "Income Statement Basics",
      target_session_id: "session.1_02_income_statements",
      target_session_title: "Income Statements",
      target_rung: 2 as const,
      target_beat_id: null,
      is_earlier_lesson: true,
      summary: "Check how operating expenses affect operating income.",
    };
    const { container } = render(
      <AssessmentResultView
        result={{
          ...PASSED_RESULT,
          item_grades: [
            {
              item_id: "item.rev_1",
              objective_id: "obj.1_02_income_statements",
              concept_ids: ["concept.income_statement_basics"],
              correct: false,
              justification: "Not quite.\n\nOfficial solution: Subtract SG&A from gross profit.",
              criterion_scores: [],
              remediation: {
                concept_id: "concept.income_statement_basics",
                beat_id: null,
                reason: "Skipped SG&A.",
              },
              role: "interleaved_review",
            },
          ],
          review_handoffs: [earlierHandoff],
        }}
        retaking={false}
        onRetake={vi.fn()}
        onStartReview={onStartReview}
      />,
    );

    expect(screen.getByRole("heading", { name: "You passed" })).toBeInTheDocument();
    const optionalList = screen.getByRole("list", { name: "Optional review with the tutor" });
    expect(optionalList).toHaveTextContent("From an earlier lesson: Income Statements");
    const reviewButtons = screen.getAllByRole("button", { name: "Review with Tutor" });
    expect(reviewButtons.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(reviewButtons[0]);
    expect(onStartReview).toHaveBeenCalledWith(earlierHandoff);
    expectNoIds(container);
    assertNoJargon(container);
  });

  it("strips rubric point fractions from review handoffs and legacy breakdown summaries", () => {
    const { container } = renderResult({
      ...FAILED_RESULT,
      review_handoffs: [
        {
          item_id: "item.interp_1",
          concept_id: "concept.wacc",
          concept_title: "WACC",
          target_session_id: "session.3_3_wacc",
          target_session_title: "WACC",
          target_rung: 3,
          target_beat_id: null,
          is_earlier_lesson: false,
          summary:
            "Review WACC: Did not meet rubric (0/3 pts): answer missed the financial mechanism in the excerpt.",
        },
      ],
    });

    const text = container.textContent ?? "";
    expect(text).toContain("answer missed the financial mechanism in the excerpt.");
    expect(text).not.toMatch(/\b\d+\s*\/\s*\d+\b|\bpts?\b/i);
    expectNoIds(container);
    assertNoJargon(container);
  });

  it("offers optional Lab 1.1 CTA alongside the next lesson after passing 1_04a", () => {
    const { container } = renderResult({
      ...PASSED_RESULT,
      session_id: "session.1_04a_cashflow_statements_illustrations",
      next_session_id: "session.1_05_accounting_inconsistencies",
      next_session_title: "Accounting Inconsistencies",
      next_lab_milestone: {
        lab_id: "lab.1_1",
        title: "Lab 1.1: Follow the Cash — Is This Profit Real?",
        summary:
          "Compare reported net profit against real operating and free cash flow using audited company filings.",
        is_class_gate: false,
        unlocks_class_number: null,
        href: "/learn/lab/lab.1_1",
      },
    });

    expect(
      screen.getByRole("link", { name: "Next lesson: Accounting Inconsistencies" }),
    ).toHaveAttribute("href", "/learn/session.1_05_accounting_inconsistencies");
    const labLink = screen.getByRole("link", { name: /Lab 1\.1: Follow the Cash/i });
    expect(labLink).toHaveAttribute("href", "/learn/lab/lab.1_1");
    expect(container.textContent).toContain("Optional");
    expectNoIds(container);
    assertNoJargon(container);
  });

  it("offers Lab 1.2 CTA explaining it unlocks Class 2 after passing 1_06a while Lab 1.2 is incomplete", () => {
    const { container } = renderResult({
      ...PASSED_RESULT,
      session_id: "session.1_06a_financial_ratios_illustrations",
      next_session_id: null,
      next_session_title: null,
      next_lab_milestone: {
        lab_id: "lab.1_2",
        title: "Lab 1.2: First-Pass Stock Screen — Would You Lend or Own?",
        summary:
          "Clean up research spending, lease commitments, and cash ratios on real filings before making a lender and owner call.",
        is_class_gate: true,
        unlocks_class_number: 2,
        href: "/learn/lab/lab.1_2",
      },
    });

    const labLinks = screen.getAllByRole("link", { name: /Lab 1\.2: First-Pass Stock Screen/i });
    expect(labLinks.length).toBeGreaterThanOrEqual(1);
    expect(labLinks[0]).toHaveAttribute("href", "/learn/lab/lab.1_2");
    expect(container.textContent).toMatch(/unlocks? Class 2/i);
    expect(screen.getByRole("link", { name: "Back to lessons" })).toHaveAttribute("href", "/learn");
    expectNoIds(container);
    assertNoJargon(container);
  });
});
