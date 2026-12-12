import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import { AssessmentResultSchema, type LessonAssessmentCardProps } from "@/lib/a2ui/schemas";
import { _resetHapticThrottleForTests } from "@/lib/ios/haptics";
import { LessonAssessmentCard } from "./LessonAssessmentCard";

const props: LessonAssessmentCardProps = {
  assessmentId: "asmt-ios-1",
  lessonId: "val-01-intrinsic-value",
  title: "Mastery check",
  passThreshold: 0.75,
  questions: [
    {
      id: "q1",
      kind: "mcq",
      prompt: "What does WACC represent?",
      topicLabel: "WACC",
      difficulty: "foundational",
      options: [
        { id: "a", label: "A", text: "Blended hurdle rate" },
        { id: "b", label: "B", text: "Tax rate" },
      ],
      expectedUnit: "",
      hint: "Think about both equity and debt.",
      remediationStepId: "step-1",
      sourceChunkId: "chunk-1",
    },
    {
      id: "q2",
      kind: "numeric",
      prompt: "What is the change in NPV?",
      topicLabel: "NPV",
      difficulty: "applied",
      options: [],
      expectedUnit: "$m",
      hint: "A higher discount rate lowers NPV.",
      remediationStepId: "step-2",
      sourceChunkId: "chunk-2",
    },
  ],
  sourceChunkIds: ["chunk-1", "chunk-2"],
};

const passedResult = AssessmentResultSchema.parse({
  assessment_id: "asmt-ios-1",
  lesson_id: "val-01-intrinsic-value",
  score: 1,
  passed: true,
  correct_count: 2,
  total_count: 2,
  pass_threshold: 0.75,
  question_results: [
    {
      question_id: "q1",
      correct: true,
      selected_option_id: "a",
      numeric_value: null,
      correct_option_id: "a",
      expected_numeric: null,
      explanation: "Correct.",
      remediation_step_id: null,
    },
    {
      question_id: "q2",
      correct: true,
      selected_option_id: null,
      numeric_value: -12.5,
      correct_option_id: null,
      expected_numeric: -12.5,
      explanation: "Correct.",
      remediation_step_id: null,
    },
  ],
  remediation_step_ids: [],
  remediation_summary: "",
});

describe("LessonAssessmentCard iOS ergonomics, progress & persistence", () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    _resetHapticThrottleForTests();
    delete (window as unknown as { webkit?: unknown }).webkit;
  });

  it("enforces 16px anti-zoom numeric input, 44px ± sign toggle, and 44px progress pills", () => {
    render(<LessonAssessmentCard {...props} onAction={vi.fn()} />);

    const input = screen.getByRole("spinbutton", { name: /^Answer to question 2/ });
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveAttribute("enterkeyhint", "done");
    expect(input.className).toContain("text-[16px]");

    const pill = screen.getByRole("button", { name: "Question 1: not answered" });
    expect(pill.className).toContain("size-11");

    // Toggle sign BEFORE typing digits (iOS decimal keypad has no minus key).
    const signBtn = screen.getByRole("button", { name: "Toggle sign for question 2" });
    expect(signBtn.className).toContain("size-11");
    fireEvent.click(signBtn);
    expect(signBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(input, { target: { value: "12.5" } });
    expect(input).toHaveValue(-12.5);

    // Toggle sign again flips back to positive.
    fireEvent.click(signBtn);
    expect(input).toHaveValue(12.5);
  });

  it("calls lesson.onQuizProgress as answers change and persists draft answers in sessionStorage", () => {
    const onQuizProgress = vi.fn();
    const onAction = vi.fn();
    const { unmount } = render(
      <LessonWidgetProvider value={{ lessonId: props.lessonId, stepId: "step-exam", onQuizProgress }}>
        <LessonAssessmentCard {...props} onAction={onAction} />
      </LessonWidgetProvider>,
    );

    expect(onQuizProgress).toHaveBeenLastCalledWith(0, 2);

    fireEvent.click(screen.getByRole("radio", { name: /Blended hurdle rate/ }));
    expect(onQuizProgress).toHaveBeenLastCalledWith(1, 2);

    fireEvent.change(screen.getByRole("spinbutton", { name: /^Answer to question 2/ }), {
      target: { value: "-12.5" },
    });
    expect(onQuizProgress).toHaveBeenLastCalledWith(2, 2);

    // Unmount and remount: draft answers restore from sessionStorage.
    unmount();
    render(
      <LessonWidgetProvider value={{ lessonId: props.lessonId, stepId: "step-exam", onQuizProgress }}>
        <LessonAssessmentCard {...props} onAction={onAction} />
      </LessonWidgetProvider>,
    );
    expect(screen.getByRole("radio", { name: /Blended hurdle rate/ })).toBeChecked();
    expect(screen.getByRole("spinbutton", { name: /^Answer to question 2/ })).toHaveValue(-12.5);

    // Submit clears draft from sessionStorage.
    fireEvent.click(screen.getByRole("button", { name: "Submit Lesson Test" }));
    expect(window.sessionStorage.getItem(`diversified:assessment-draft:${props.lessonId}:${props.assessmentId}`)).toBeNull();
  });

  it("triggers mastery_celebration haptic when a graded pass result arrives", () => {
    const postMessage = vi.fn();
    (window as unknown as { webkit?: unknown }).webkit = {
      messageHandlers: { diversifiedBridge: { postMessage } },
    };

    const { rerender } = render(
      <LessonWidgetProvider value={{ lessonId: props.lessonId, stepId: "step-exam" }}>
        <LessonAssessmentCard {...props} onAction={vi.fn()} />
      </LessonWidgetProvider>,
    );

    rerender(
      <LessonWidgetProvider
        value={{
          lessonId: props.lessonId,
          stepId: "step-exam",
          assessmentResults: { [props.assessmentId]: passedResult },
        }}
      >
        <LessonAssessmentCard {...props} onAction={vi.fn()} />
      </LessonWidgetProvider>,
    );

    const patterns = postMessage.mock.calls.map((c) => (c[0] as { payload?: { pattern?: string } }).payload?.pattern);
    expect(patterns).toContain("mastery_celebration");
  });
});
