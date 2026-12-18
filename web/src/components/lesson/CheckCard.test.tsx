import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CHECK } from "@/copy/lesson";
import { CheckCard, deterministicOrder } from "./CheckCard";

const SAMPLE_CHOICES = ["First option", "Second option", "Third option"];

describe("CheckCard", () => {
  it("shuffles choices when turnId changes while remaining deterministic per turn (T1)", () => {
    const seenOrders = new Set<string>();
    for (let i = 0; i < 6; i += 1) {
      const order = deterministicOrder(SAMPLE_CHOICES, `Same prompt:lturn.${i}`);
      seenOrders.add(order.join("|"));
    }
    expect(seenOrders.size).toBeGreaterThan(1);
    expect(deterministicOrder(SAMPLE_CHOICES, "Same prompt:lturn.2")).toEqual(
      deterministicOrder(SAMPLE_CHOICES, "Same prompt:lturn.2"),
    );
  });

  it("renders markdown inside prompt and choices and shows freeTextPlaceholder when choices exist (T1, T8)", () => {
    const onAnswer = vi.fn();
    render(
      <CheckCard
        check={{
          prompt: "Which shows **profit** over a period?",
          concept_id: "concept.income_statement",
          expected_idea: "Income statement",
          choices: ["The **income statement**", "The balance sheet"],
          correct_choice: "The **income statement**",
        }}
        turnId="lturn.1"
        disabled={false}
        onAnswer={onAnswer}
      />,
    );
    expect(screen.getByPlaceholderText(CHECK.freeTextPlaceholder)).toBeInTheDocument();
    expect(screen.getByText("profit").tagName).toBe("STRONG");
    const btn = screen.getByRole("button", { name: /income statement/i });
    fireEvent.click(btn);
    expect(onAnswer).toHaveBeenCalledWith("The **income statement**", "The **income statement**");
  });

  it("uses openPlaceholder when a check has no choices (T8)", () => {
    const onAnswer = vi.fn();
    render(
      <CheckCard
        check={{
          prompt: "Explain revenue in your own words.",
          concept_id: "concept.revenue_recognition",
          expected_idea: "Money earned from delivering goods or services.",
          choices: [],
          correct_choice: null,
        }}
        turnId="lturn.2"
        disabled={false}
        onAnswer={onAnswer}
      />,
    );
    const input = screen.getByPlaceholderText(CHECK.openPlaceholder);
    fireEvent.change(input, { target: { value: "Earned sales" } });
    fireEvent.click(screen.getByRole("button", { name: CHECK.submit }));
    expect(onAnswer).toHaveBeenCalledWith("Earned sales", null);
  });
});
