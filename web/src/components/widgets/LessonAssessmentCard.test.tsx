import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import { AssessmentResultSchema, type LessonAssessmentCardProps } from "@/lib/a2ui/schemas";
import { LessonAssessmentCard } from "./LessonAssessmentCard";

const BASE_PROPS: LessonAssessmentCardProps = {
  assessmentId: "assess-tol",
  lessonId: "cf-04-cost-of-debt-and-wacc",
  title: "Cost of Debt & WACC",
  passThreshold: 0.75,
  questions: [
    {
      id: "q-wacc",
      kind: "numeric",
      prompt: "Compute the after-tax cost of debt.",
      topicLabel: "After-tax cost of debt",
      difficulty: "applied",
      options: [],
      expectedUnit: "%",
      tolerancePct: 2.5,
      hint: "Multiply pre-tax rate by (1 - tax rate).",
      remediationStepId: "cf-04-cost-of-debt-and-wacc--s2",
      sourceChunkId: "chunk-wacc",
    },
  ],
  sourceChunkIds: ["chunk-wacc"],
};

describe("LessonAssessmentCard numeric tolerance display", () => {
  it("displays the accepted tolerance beside numeric mastery inputs", () => {
    render(
      <LessonWidgetProvider value={{ lessonId: BASE_PROPS.lessonId, stepId: `${BASE_PROPS.lessonId}--exam` }}>
        <LessonAssessmentCard {...BASE_PROPS} />
      </LessonWidgetProvider>,
    );

    const badge = screen.getByText(/Accepted within ±2\.5%/i);
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute("data-tolerance");
  });

  it("includes tolerance in missed numeric question feedback", () => {
    const failed = AssessmentResultSchema.parse({
      assessment_id: "assess-tol",
      lesson_id: BASE_PROPS.lessonId,
      score: 0,
      passed: false,
      correct_count: 0,
      total_count: 1,
      pass_threshold: 0.75,
      question_results: [
        {
          question_id: "q-wacc",
          correct: false,
          selected_option_id: null,
          numeric_value: 6,
          correct_option_id: null,
          expected_numeric: 4.5,
          explanation: "Multiply pre-tax rate by (1 - tax rate).",
          remediation_step_id: "cf-04-cost-of-debt-and-wacc--s2",
        },
      ],
      remediation_step_ids: ["cf-04-cost-of-debt-and-wacc--s2"],
      remediation_summary: "Review after-tax debt.",
    });

    render(
      <LessonWidgetProvider
        value={{
          lessonId: BASE_PROPS.lessonId,
          stepId: `${BASE_PROPS.lessonId}--exam`,
          assessmentResults: { "assess-tol": failed },
        }}
      >
        <LessonAssessmentCard {...BASE_PROPS} />
      </LessonWidgetProvider>,
    );

    expect(screen.getByText(/\(±2\.5% accepted\)/i)).toBeInTheDocument();
  });
});
