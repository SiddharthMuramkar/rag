import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext } from "@/components/auth/authContext";
import type {
  AssessmentAttemptView,
  AssessmentResultView,
  DraftAnswerView,
} from "@/generated/api";
import { AssessmentSurface } from "./AssessmentSurface";

const pushMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const FULL_ATTEMPT: AssessmentAttemptView = {
  assessment_id: "asmt.phase4_01",
  attempt_id: "att.phase4_01",
  session_id: "session.3_3_wacc",
  session_title: "Cost of Equity and WACC",
  status: "in_progress",
  frozen: true,
  started_at: "2026-12-16T10:00:00Z",
  submitted_at: null,
  items: [
    {
      item_id: "item.mc_1",
      item_type: "multiple_choice",
      objective_id: "obj.3_3_wacc",
      concept_ids: ["concept.capital_structure_weights"],
      prompt: "Which weights must you use inside WACC?",
      options: [
        { option_id: "opt_a", label: "Current market-value weights" },
        { option_id: "opt_b", label: "Historical book weights" },
      ],
      unit: null,
      accepts_work: false,
      prompt_items: [],
      categories: [],
      artifact_excerpt: null,
      initial_props: null,
      is_interleaved_review: false,
    },
    {
      item_id: "item.num_2",
      item_type: "numeric",
      objective_id: "obj.3_3_cost_of_equity",
      concept_ids: ["concept.cost_of_equity"],
      prompt: "Compute Coca-Cola's Cost of Equity in %.",
      options: [],
      unit: "%",
      accepts_work: true,
      prompt_items: [],
      categories: [],
      artifact_excerpt: null,
      initial_props: null,
      is_interleaved_review: false,
    },
    {
      item_id: "item.cls_3",
      item_type: "classification",
      objective_id: "obj.3_3_cost_of_equity",
      concept_ids: ["concept.risk_and_diversification"],
      prompt: "Classify each risk factor.",
      options: [],
      unit: null,
      accepts_work: false,
      prompt_items: ["Factory fire at one plant", "Economy-wide recession"],
      categories: ["Firm-Specific", "Systematic"],
      artifact_excerpt: null,
      initial_props: null,
      is_interleaved_review: false,
    },
    {
      item_id: "item.int_4",
      item_type: "interpretation",
      objective_id: "obj.3_3_wacc",
      concept_ids: ["concept.synthetic_rating_cost_of_debt"],
      prompt: "Why use today's borrowing rate instead of old coupons?",
      options: [],
      unit: null,
      accepts_work: false,
      prompt_items: [],
      categories: [],
      artifact_excerpt: "Legacy coupon 3.20%; current synthetic Aa3 borrowing rate 5.10%.",
      initial_props: null,
      is_interleaved_review: true,
    },
    {
      item_id: "item.mdl_5",
      item_type: "model_task",
      objective_id: "obj.3_3_wacc",
      concept_ids: ["concept.wacc"],
      prompt: "Adjust Coca-Cola's market-value debt weight to 25%.",
      options: [],
      unit: null,
      accepts_work: false,
      prompt_items: [],
      categories: [],
      artifact_excerpt: null,
      initial_props: {
        widget: "WaccAssembler",
        title: "Coca-Cola WACC Model Task",
        explanation: "Update market-value debt weight to 25%.",
        company_label: "The Coca-Cola Company (KO)",
        risk_free_rate_pct: 4.25,
        beta: 0.65,
        equity_risk_premium_pct: 4.23,
        pre_tax_cost_of_debt_pct: 5.1,
        tax_rate_pct: 25.0,
        debt_weight_pct: 18.0,
      },
      is_interleaved_review: false,
    },
  ],
  draft_answers: {},
};

const FAILED_RESULT: AssessmentResultView = {
  assessment_id: "asmt.phase4_01",
  attempt_id: "att.phase4_01",
  session_id: "session.3_3_wacc",
  session_title: "Cost of Equity and WACC",
  status: "submitted",
  submitted_at: "2026-12-16T10:15:00Z",
  passed: false,
  failed_critical_objective_ids: ["obj.3_3_wacc"],
  objective_outcomes: [
    {
      objective_id: "obj.3_3_cost_of_equity",
      statement: "Compute Cost of Equity using CAPM.",
      critical: true,
      passed: true,
      items_correct: 2,
      items_total: 2,
    },
    {
      objective_id: "obj.3_3_wacc",
      statement: "Blend equity and after-tax debt into WACC.",
      critical: true,
      passed: false,
      items_correct: 1,
      items_total: 3,
    },
  ],
  concept_breakdown: [
    {
      concept_id: "concept.cost_of_equity",
      status: "solid",
      summary: "Cost of Equity demonstrated cleanly under isolated test conditions.",
      remediation_beat_ids: [],
    },
    {
      concept_id: "concept.wacc",
      status: "gap",
      summary: "WACC weights need work — use market-value weights, not book values.",
      remediation_beat_ids: ["beat.3_3_03_wacc"],
    },
  ],
  item_grades: [
    {
      item_id: "item.int_4",
      objective_id: "obj.3_3_wacc",
      concept_ids: ["concept.synthetic_rating_cost_of_debt"],
      correct: false,
      justification: "Rubric criterion missed forward-looking opportunity cost.",
      criterion_scores: [
        {
          criterion_id: "crit_current_rate",
          points_awarded: 1,
          max_points: 2,
          justification: "Mentioned market rate but did not explain sunk coupon.",
        },
      ],
      remediation: {
        concept_id: "concept.synthetic_rating_cost_of_debt",
        beat_id: "beat.3_3_02_cost_of_debt",
        reason: "Missed forward-looking marginal debt rate.",
      },
    },
  ],
  unlocked_session_ids: [],
  blocked_session_ids: ["session.5_1_fcff"],
  next_session_id: null,
  next_session_title: null,
};

function renderSurface(assessmentId = "asmt.phase4_01") {
  return render(
    <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
      <AssessmentSurface assessmentId={assessmentId} />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  pushMock.mockReset();
});

describe("AssessmentSurface (/test/:assessmentId)", () => {
  it("supports all 5 item types, free navigation, draft saving, submit work order, and fresh retake", async () => {
    const savedCalls: Array<{ item_id: string; answer: Record<string, unknown>; work_shown: string | null }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/assessment/asmt.phase4_01") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify(FULL_ATTEMPT), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/save")) {
        const body = JSON.parse(String(init?.body)) as {
          item_id: string;
          answer: Record<string, unknown>;
          work_shown: string | null;
        };
        savedCalls.push(body);
        const draft: DraftAnswerView = {
          item_id: body.item_id,
          answer: body.answer,
          work_shown: body.work_shown,
          answered_at: "2026-12-16T10:05:00Z",
        };
        return new Response(JSON.stringify(draft), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/submit")) {
        return new Response(JSON.stringify(FAILED_RESULT), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/api/assessment/create")) {
        return new Response(JSON.stringify({ ...FULL_ATTEMPT, assessment_id: "asmt.retake_02" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    renderSurface();

    // Isolated shell header present
    expect(await screen.findByText(/Isolated Assessment · Untimed · No Tutor/i)).toBeInTheDocument();
    expect(screen.getByText(/Which weights must you use inside WACC/i)).toBeInTheDocument();

    // 1. Multiple choice draft save
    fireEvent.click(screen.getByLabelText(/Current market-value weights/i));
    await waitFor(() => {
      expect(savedCalls.some((c) => c.item_id === "item.mc_1")).toBe(true);
    });

    // 2. Navigate Next -> Numeric with unit + show your work
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    fireEvent.change(screen.getByLabelText("Computed value"), { target: { value: "7.00" } });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "%" } });
    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "4.25 + 0.65 * 4.23" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => {
      expect(savedCalls.some((c) => c.item_id === "item.num_2" && c.work_shown === "4.25 + 0.65 * 4.23")).toBe(true);
    });

    // 3. Navigate Next -> Classification
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    fireEvent.change(screen.getByLabelText(/Category for Factory fire/i), {
      target: { value: "Firm-Specific" },
    });
    await waitFor(() => {
      expect(savedCalls.some((c) => c.item_id === "item.cls_3")).toBe(true);
    });

    // 4. Navigate Next -> Interpretation (interleaved review displays calm Concept refresh tag)
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(screen.getByText("Concept refresh")).toBeInTheDocument();
    expect(screen.getByText(/Legacy coupon 3.20%/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Your plain-language explanation"), {
      target: { value: "WACC reflects forward-looking marginal debt cost today." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => {
      expect(savedCalls.some((c) => c.item_id === "item.int_4")).toBe(true);
    });

    // 5. Navigate Next -> Model Task (WaccAssembler isolated mode -> local slider + Save model state)
    fireEvent.click(screen.getByRole("button", { name: /Next/i }));
    expect(screen.getByRole("region", { name: "Coca-Cola WACC Model Task" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Debt Weight (%)"), { target: { value: "25" } });
    await waitFor(() => {
      expect(
        savedCalls.some(
          (c) =>
            c.item_id === "item.mdl_5" &&
            (c.answer.inputs as Record<string, unknown> | undefined)?.debt_weight_pct === 25,
        ),
      ).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Save model state" }));
    await waitFor(() => {
      expect(savedCalls.filter((c) => c.item_id === "item.mdl_5").length).toBeGreaterThanOrEqual(2);
    });

    // Navigate Previous & jump via rail
    fireEvent.click(screen.getByRole("button", { name: /Previous/i }));
    fireEvent.click(screen.getByRole("button", { name: /Q1 · multiple choice/i }));

    // Submit -> renders per-concept work order with remediation link & rubric criteria
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    expect(await screen.findByText(/Remediation Work Order/i)).toBeInTheDocument();
    const remLink = screen.getByRole("link", { name: /Remediate beat: beat\.3_3_03_wacc/i });
    expect(remLink).toHaveAttribute("href", "/learn/session.3_3_wacc?beat=beat.3_3_03_wacc");
    expect(screen.getByText(/crit_current_rate \(1\/2\):/i)).toBeInTheDocument();
    expect(screen.getByText(/Held until gaps are closed: session\.5_1_fcff/i)).toBeInTheDocument();

    // Retake creates fresh assessment (resume_existing: false) and routes to new assessment ID
    fireEvent.click(screen.getByRole("button", { name: "Retake with fresh questions" }));
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/test/asmt.retake_02");
    });
  });

  it("allows confirming discard without scoring and handles already-submitted assessments on load", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/assessment/asmt.discard_01")) {
        return new Response(JSON.stringify({ ...FULL_ATTEMPT, assessment_id: "asmt.discard_01" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith("/discard")) {
        return new Response(
          JSON.stringify({
            assessment_id: "asmt.discard_01",
            attempt_id: "att.discard_01",
            status: "discarded",
            passed: null,
            started_at: "2026-12-16T10:00:00Z",
            submitted_at: null,
            item_count: 5,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    });

    renderSurface("asmt.discard_01");
    expect(await screen.findByText(/Which weights must you use/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Discard attempt" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard attempt" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm discard" }));

    expect(
      await screen.findByText(/This attempt was discarded without affecting your mastery/i),
    ).toBeInTheDocument();
  });

  it("loads a passed submitted assessment directly into certification outcome and renders error state on 404", async () => {
    const passedResult: AssessmentResultView = {
      ...FAILED_RESULT,
      passed: true,
      failed_critical_objective_ids: [],
      unlocked_session_ids: ["session.5_1_fcff"],
      blocked_session_ids: [],
      next_session_id: "session.5_1_fcff",
      next_session_title: "Estimating Cash Flows",
      concept_breakdown: [
        {
          concept_id: "concept.wacc",
          status: "solid",
          summary: "WACC solid.",
          remediation_beat_ids: [],
        },
      ],
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/api/assessment/asmt.passed_01")) {
        return new Response(
          JSON.stringify({ ...FULL_ATTEMPT, assessment_id: "asmt.passed_01", status: "submitted" }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/api/assessment/asmt.passed_01/result")) {
        return new Response(JSON.stringify(passedResult), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    });

    const { unmount } = renderSurface("asmt.passed_01");
    expect(await screen.findByText(/Session Certified · Solid Mastery/i)).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: /Next lesson: Estimating Cash Flows/i })[0],
    ).toHaveAttribute("href", "/learn/session.5_1_fcff");
    unmount();

    renderSurface("asmt.missing_999");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load assessment/i);
  });
});
