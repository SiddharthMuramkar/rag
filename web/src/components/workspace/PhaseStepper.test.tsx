import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PhaseStepper } from "./PhaseStepper";

function stepItem(label: string): HTMLElement {
  const list = within(screen.getByRole("list", { name: "Answer progress" }));
  const item = list.getByText(label).closest("li");
  if (!item) throw new Error(`step not found: ${label}`);
  return item;
}

function stateOf(label: string): string | null {
  return stepItem(label).getAttribute("data-state");
}

describe("PhaseStepper", () => {
  it("marks the steps before the current phase complete and the current one as the step", () => {
    render(<PhaseStepper phase="generating" status="streaming" />);
    expect(stateOf("Retrieving")).toBe("complete");
    expect(stateOf("Reranking")).toBe("complete");
    expect(stateOf("Generating")).toBe("current");
    expect(stateOf("Composing Widgets")).toBe("upcoming");
    expect(stepItem("Generating")).toHaveAttribute("aria-current", "step");
  });

  it("follows each phase value in order", () => {
    const { rerender } = render(<PhaseStepper phase="retrieving" status="streaming" />);
    expect(stateOf("Retrieving")).toBe("current");
    expect(stateOf("Reranking")).toBe("upcoming");

    rerender(<PhaseStepper phase="composing_ui" status="streaming" />);
    expect(stateOf("Retrieving")).toBe("complete");
    expect(stateOf("Generating")).toBe("complete");
    expect(stateOf("Composing Widgets")).toBe("current");
  });

  it("shows every step complete once the turn is done", () => {
    render(<PhaseStepper phase="composing_ui" status="done" />);
    for (const label of ["Retrieving", "Reranking", "Generating", "Composing Widgets"]) {
      expect(stateOf(label)).toBe("complete");
    }
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
  });

  it("marks the first step current before any phase event arrives", () => {
    render(<PhaseStepper phase={null} status="streaming" />);
    expect(stateOf("Retrieving")).toBe("current");
    expect(stateOf("Reranking")).toBe("upcoming");
  });
});
