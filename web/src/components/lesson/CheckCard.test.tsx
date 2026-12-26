import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Question } from "@/components/player/Question";
import { CHECK } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { StepAnswer } from "@/generated/classroom";
import type { StepQuestion } from "@/generated/lesson-steps";

const SAMPLE_QUESTION: StepQuestion = {
  prompt: "Which statement shows profit earned over a period?",
  choices: [
    {
      text: "The balance sheet",
      correct: false,
      reply: "A **balance sheet** is a snapshot on one date, not a period.",
    },
    {
      text: "The income statement",
      correct: true,
      reply: "Right. The **income statement** tracks revenue and expenses over a period.",
    },
    {
      text: "A bank statement",
      correct: false,
      reply: "Not quite. Bank cash alone leaves out unpaid invoices.",
    },
  ],
};

function StatefulQuestion({
  question = SAMPLE_QUESTION,
  initialAnswer,
  onAnswer = vi.fn(),
  onSay = vi.fn(),
}: {
  question?: StepQuestion;
  initialAnswer?: StepAnswer;
  onAnswer?: (choice: number) => void;
  onSay?: (words: string) => void;
}) {
  const [answer, setAnswer] = useState<StepAnswer | undefined>(initialAnswer);
  return (
    <Question
      question={question}
      answer={answer}
      onAnswer={(choice) => {
        setAnswer((prev) => ({
          choice,
          correct: question.choices[choice].correct,
          tries: (prev?.tries ?? 0) + 1,
        }));
        onAnswer(choice);
      }}
      onSay={onSay}
    />
  );
}

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  Element.prototype.scrollIntoView = vi.fn();
});

describe("Question (Liquid Glass check card)", () => {
  it("renders a flat inset card (no nested glass) with .pl-q, sole h3 prompt, and .fin-option-card tiles", () => {
    render(<StatefulQuestion />);
    const region = screen.getByRole("region", { name: PLAYER.question });
    expect(region).toHaveClass("pl-q");
    expect(region).not.toHaveClass("lg-glass-card");
    expect(region).toHaveAttribute("data-testid", "check-card");
    expect(within(region).getByText(CHECK.heading)).toBeInTheDocument();

    const heading = within(region).getByRole("heading");
    expect(heading.tagName).toBe("H3");
    expect(heading).toHaveTextContent(SAMPLE_QUESTION.prompt);

    const buttons = within(region).getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(screen.getByRole("button", { name: "The balance sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "The income statement" })).toBeInTheDocument();
    for (const btn of buttons) {
      expect(btn).toHaveClass("pl-choice", "fin-option-card");
      expect(btn).toHaveAttribute("data-state", "open");
      expect(btn).toHaveAttribute("aria-pressed", "false");
      expect(btn).toHaveAttribute("aria-disabled", "false");
    }
  });

  it("shows wrong feedback styling, rich reply, and keeps remaining options open", () => {
    const onAnswer = vi.fn();
    const onSay = vi.fn();
    render(<StatefulQuestion onAnswer={onAnswer} onSay={onSay} />);

    const wrongBtn = screen.getByRole("button", { name: "The balance sheet" });
    fireEvent.click(wrongBtn);

    expect(onAnswer).toHaveBeenCalledWith(0);
    expect(onSay).toHaveBeenCalledWith(
      `${PLAYER.notQuite} A balance sheet is a snapshot on one date, not a period.`,
    );
    expect(wrongBtn).toHaveClass("fin-option-card-wrong");
    expect(wrongBtn).toHaveAttribute("data-state", "wrong");
    expect(wrongBtn).toHaveAttribute("aria-pressed", "true");
    expect(wrongBtn).toHaveAttribute("aria-disabled", "false");
    expect(within(wrongBtn).getByText("Not quite")).toBeInTheDocument();
    expect(within(wrongBtn).getByText("balance sheet").tagName).toBe("STRONG");
    expect(wrongBtn.querySelector(".pl-reply")).toHaveTextContent(
      "A balance sheet is a snapshot on one date, not a period.",
    );

    const thirdBtn = screen.getByRole("button", { name: "A bank statement" });
    fireEvent.click(thirdBtn);
    expect(onSay).toHaveBeenLastCalledWith("Not quite. Bank cash alone leaves out unpaid invoices.");
    expect(wrongBtn).toHaveAttribute("data-state", "past");
    expect(thirdBtn).toHaveAttribute("data-state", "wrong");
    expect(screen.getByRole("button", { name: "The income statement" })).toHaveAttribute(
      "data-state",
      "open",
    );
  });

  it("shows right feedback styling, disables further picks, and preserves reply formatting", () => {
    const onAnswer = vi.fn();
    const onSay = vi.fn();
    render(<StatefulQuestion onAnswer={onAnswer} onSay={onSay} />);

    const rightBtn = screen.getByRole("button", { name: "The income statement" });
    fireEvent.click(rightBtn);

    expect(onAnswer).toHaveBeenCalledWith(1);
    expect(onSay).toHaveBeenCalledWith(
      "Right. The income statement tracks revenue and expenses over a period.",
    );
    expect(rightBtn).toHaveClass("fin-option-card-correct");
    expect(rightBtn).toHaveAttribute("data-state", "right");
    expect(rightBtn).toHaveAttribute("aria-pressed", "true");
    expect(rightBtn).toHaveAttribute("aria-disabled", "true");
    expect(within(rightBtn).getByText("Right")).toBeInTheDocument();
    expect(within(rightBtn).getByText("income statement").tagName).toBe("STRONG");
    expect(rightBtn.querySelector(".pl-reply")).toHaveTextContent(
      "Right. The income statement tracks revenue and expenses over a period.",
    );

    const wrongBtn = screen.getByRole("button", { name: "The balance sheet" });
    expect(wrongBtn).toHaveAttribute("data-state", "past");
    expect(wrongBtn).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(wrongBtn);
    fireEvent.keyDown(rightBtn, { key: "1" });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onSay).toHaveBeenCalledTimes(1);
  });

  it("supports 1/2/3 keyboard shortcuts only inside the question and without modifier keys", () => {
    const onAnswer = vi.fn();
    const onSay = vi.fn();
    render(<StatefulQuestion onAnswer={onAnswer} onSay={onSay} />);

    fireEvent.keyDown(document.body, { key: "2" });
    expect(onAnswer).not.toHaveBeenCalled();

    const region = screen.getByRole("region", { name: PLAYER.question });
    fireEvent.keyDown(region, { key: "1", ctrlKey: true });
    fireEvent.keyDown(region, { key: "1", metaKey: true });
    fireEvent.keyDown(region, { key: "1", altKey: true });
    fireEvent.keyDown(region, { key: "9" });
    expect(onAnswer).not.toHaveBeenCalled();

    fireEvent.keyDown(within(region).getAllByRole("button")[0], { key: "2" });
    expect(onAnswer).toHaveBeenCalledWith(1);
    expect(within(region).getAllByRole("button")[1]).toHaveAttribute("aria-pressed", "true");
  });

  it("renders a pre-solved answer immediately and scrolls newly tried replies into view", () => {
    const { unmount } = render(
      <StatefulQuestion initialAnswer={{ choice: 1, correct: true, tries: 1 }} />,
    );
    const region = screen.getByRole("region", { name: PLAYER.question });
    const buttons = within(region).getAllByRole("button");
    expect(buttons[1]).toHaveClass("fin-option-card-correct");
    expect(buttons[1]).toHaveAttribute("aria-pressed", "true");
    expect(buttons[0]).toHaveAttribute("aria-disabled", "true");
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    unmount();

    render(<StatefulQuestion />);
    fireEvent.click(screen.getByRole("button", { name: "The balance sheet" }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({
      block: "nearest",
      behavior: "smooth",
    });
  });
});
