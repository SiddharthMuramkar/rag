import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LessonWidgetProvider } from "@/components/studio/WidgetInteractionBar";
import { ClassifySortActivity } from "./ClassifySortActivity";

const LESSON = { lessonId: "acc-01-financial-statements-overview", stepId: "acc-01-financial-statements-overview--s2" };

describe("ClassifySortActivity", () => {
  it("grades bucket placements and emits classify_submit", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <ClassifySortActivity
          title="Own vs. Owe"
          prompt="Sort each business item."
          buckets={[
            { id: "asset", label: "Asset (Own)" },
            { id: "liability", label: "Liability (Owe)" },
          ]}
          items={[
            { id: "cash", label: "Cash in register", correctBucketId: "asset", explanation: "Owned resource." },
            { id: "loan", label: "Bank loan due", correctBucketId: "liability", explanation: "Owed to lender." },
          ]}
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    const groups = screen.getAllByRole("group");
    fireEvent.click(groups[0].querySelectorAll("button")[0]!);
    fireEvent.click(groups[1].querySelectorAll("button")[1]!);
    fireEvent.click(screen.getByRole("button", { name: /Check answers/i }));

    expect(screen.getByText(/All 2 sorted accurately/i)).toBeInTheDocument();
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        widget: "ClassifySortActivity",
        interactionType: "classify_submit",
        outputs: { is_correct: 1, score: 1 },
      }),
    );
  });

  it("supports Show me the answer", () => {
    const onAction = vi.fn();
    render(
      <LessonWidgetProvider value={LESSON}>
        <ClassifySortActivity
          title="Own vs. Owe"
          prompt="Sort each business item."
          buckets={[
            { id: "asset", label: "Asset" },
            { id: "liability", label: "Liability" },
          ]}
          items={[
            { id: "cash", label: "Cash", correctBucketId: "asset", explanation: "Asset." },
            { id: "loan", label: "Loan", correctBucketId: "liability", explanation: "Liability." },
          ]}
          onAction={onAction}
        />
      </LessonWidgetProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Show me the answer/i }));
    expect(onAction).toHaveBeenCalledWith(
      "report_widget_interaction",
      expect.objectContaining({
        interactionType: "reveal_answer",
      }),
    );
  });
});
