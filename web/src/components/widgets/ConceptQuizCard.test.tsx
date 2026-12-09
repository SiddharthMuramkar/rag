import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConceptQuizCardProps } from "@/lib/a2ui/schemas";
import { ConceptQuizCard } from "./ConceptQuizCard";

const props: ConceptQuizCardProps = {
  question: "Which risk does beta measure?",
  topicLabel: "Risk and return",
  difficulty: "applied",
  options: [
    { id: "a", label: "A", text: "Total risk" },
    { id: "b", label: "B", text: "Market risk" },
    { id: "c", label: "C", text: "Liquidity risk" },
  ],
  correctOptionId: "b",
  explanation: "Beta measures sensitivity to market-wide risk.",
  sourceChunkId: "chunk-quiz-9",
  sourceUrl: "https://example.edu/slides/9",
};

describe("ConceptQuizCard", () => {
  it("confirms a correct answer and locks the options", () => {
    render(<ConceptQuizCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Market risk/ }));

    expect(screen.getByRole("status")).toHaveTextContent("Correct.");
    expect(screen.getByRole("button", { name: /Total risk/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Market risk/ })).toBeDisabled();
  });

  it("marks a wrong answer incorrect and shows the correct option text", () => {
    render(<ConceptQuizCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Total risk/ }));

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Incorrect.");
    expect(within(status).getByText(/Market risk/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Liquidity risk/ })).toBeDisabled();
  });

  it("ignores a second choice after the answer is locked", () => {
    render(<ConceptQuizCard {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Total risk/ }));
    fireEvent.click(screen.getByRole("button", { name: /Market risk/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Incorrect.");
  });

  it("reveals the explanation with Show explanation", () => {
    render(<ConceptQuizCard {...props} />);
    expect(screen.queryByText(props.explanation)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show explanation" }));
    expect(screen.getByText(props.explanation)).toBeInTheDocument();
  });

  it("Explain Further fires explain_quiz_item with the chunk id, question and topic", () => {
    const onAction = vi.fn();
    render(<ConceptQuizCard {...props} onAction={onAction} />);
    fireEvent.click(screen.getByRole("button", { name: "Explain Further" }));
    expect(onAction).toHaveBeenCalledWith("explain_quiz_item", {
      chunkId: "chunk-quiz-9",
      question: props.question,
      topicLabel: "Risk and return",
    });
  });

  it("links to the source", () => {
    render(<ConceptQuizCard {...props} />);
    const link = screen.getByRole("link", { name: /Source/ });
    expect(link).toHaveAttribute("href", "https://example.edu/slides/9");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("does not grade when the answer key matches no option", () => {
    render(<ConceptQuizCard {...props} correctOptionId="missing-id" />);
    expect(screen.getByRole("button", { name: /Market risk/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Total risk/ }));

    expect(screen.queryByText(/correct/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/incorrect/i)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Answer key unavailable");
    expect(screen.getByRole("button", { name: /Total risk/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Market risk/ })).toBeDisabled();
  });

  it("disables Explain Further when the topic label is blank", () => {
    const onAction = vi.fn();
    const { rerender } = render(<ConceptQuizCard {...props} topicLabel="   " onAction={onAction} />);
    expect(screen.getByRole("button", { name: "Explain Further" })).toBeDisabled();

    rerender(<ConceptQuizCard {...props} topicLabel="" onAction={onAction} />);
    expect(screen.getByRole("button", { name: "Explain Further" })).toBeDisabled();
    expect(onAction).not.toHaveBeenCalled();

    rerender(<ConceptQuizCard {...props} onAction={onAction} />);
    expect(screen.getByRole("button", { name: "Explain Further" })).toBeEnabled();
  });
});
