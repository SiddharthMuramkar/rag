import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import { PredictCheckCard } from "./PredictCheckCard";

const LESSON = { lessonId: "acc-02-cash-vs-profit", stepId: "acc-02-cash-vs-profit--s1" };

describe("PredictCheckCard", () => {
  it("lets learner guess and tracks reveal_answer", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <PredictCheckCard
          mode="predict"
          title="Profit vs Cash Guess"
          prompt="Does profit always equal cash?"
          options={[
            { id: "a", label: "A", text: "Yes, always" },
            { id: "b", label: "B", text: "No, timing can differ" },
          ]}
          correctOptionId="b"
          revealExplanation="Profit tracks earned activity; cash tracks bank movements."
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /No, timing can differ/i }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "predict_answer",
        outputs: { is_correct: 1 },
      }),
    );
  });

  it("renders warmup questions and emits warmup_submit", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <PredictCheckCard
          mode="warmup"
          title="Warm-up Recall"
          prompt="Two quick questions from Lesson 1."
          questions={[
            {
              id: "w1",
              sourceLessonLabel: "From Lesson 1",
              conceptId: "acc-01--s1",
              prompt: "Why does accounting look backward?",
              options: [
                { id: "a", label: "A", text: "It records history" },
                { id: "b", label: "B", text: "It guesses stock prices" },
              ],
              correctOptionId: "a",
              explanation: "The accountant acts as a historian.",
            },
          ]}
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    expect(screen.getByText("From Lesson 1")).toBeInTheDocument();
    expect(screen.queryByText(/From From/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /It records history/i }));
    fireEvent.click(screen.getByRole("button", { name: /Submit warm-up/i }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "warmup_submit",
        outputs: { score: 1, passed: 1 },
      }),
    );
  });

  it("emits confusion_diagnosis on diagnostic click", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <PredictCheckCard
          mode="diagnostic"
          title="What got confusing?"
          prompt="Tell me which part feels fuzzy."
          options={[
            { id: "vocab", label: "1", text: "A word didn't make sense", gapKind: "vocab_gap", targetTerm: "accrual" },
            { id: "prereq", label: "2", text: "I missed an earlier idea", gapKind: "prerequisite_gap" },
          ]}
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /I missed an earlier idea/i }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "confusion_diagnosis",
        inputs: expect.objectContaining({ gap_kind: "prerequisite_gap" }),
      }),
    );
  });

  it("keeps Show me the answer visible after a wrong numeric submission and allows reveal", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <PredictCheckCard
          mode="predict"
          inputKind="numeric"
          title="Clinic Closing Cash"
          prompt="What is closing bank cash?"
          expectedNumeric={83000}
          tolerancePct={2}
          expectedUnit="$"
          hint="Start from $100,000 and track only cash that moved."
          revealExplanation="$100,000 + $10,000 - $12,000 - $15,000 = $83,000."
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    const input = screen.getByLabelText(/Your prediction/i);
    fireEvent.change(input, { target: { value: "103000" } });
    fireEvent.click(screen.getByRole("button", { name: /Check prediction/i }));

    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "predict_answer",
        outputs: { is_correct: 0 },
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(/Not quite/i);
    const revealBtn = screen.getByRole("button", { name: /Show me the answer/i });
    expect(revealBtn).toBeVisible();

    fireEvent.click(revealBtn);
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "reveal_answer",
      }),
    );
    expect(screen.getByText(/\$83,000/)).toBeInTheDocument();
  });
});
