import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PhaseStepper } from "./PhaseStepper";

describe("PhaseStepper", () => {
  it("renders a single polite streaming status line with plain-English copy and data-phase across all 4 wire phases", () => {
    const { rerender } = render(<PhaseStepper phase="retrieving" status="streaming" />);
    const status = screen.getByRole("status", { name: "Answer progress" });
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("data-phase", "retrieving");
    expect(status).toHaveAttribute("data-state", "current");
    expect(status).toHaveTextContent("Reading the lesson…");

    rerender(<PhaseStepper phase="reranking" status="streaming" />);
    expect(status).toHaveAttribute("data-phase", "reranking");
    expect(status).toHaveTextContent("Finding key ideas…");

    rerender(<PhaseStepper phase="generating" status="streaming" />);
    expect(status).toHaveAttribute("data-phase", "generating");
    expect(status).toHaveTextContent("Writing an explanation…");

    rerender(<PhaseStepper phase="composing_ui" status="streaming" />);
    expect(status).toHaveAttribute("data-phase", "composing_ui");
    expect(status).toHaveTextContent("Preparing your visual…");
  });

  it("defaults to retrieving before the first SSE phase event arrives", () => {
    render(<PhaseStepper phase={null} status="streaming" />);
    const status = screen.getByRole("status", { name: "Answer progress" });
    expect(status).toHaveAttribute("data-phase", "retrieving");
    expect(status).toHaveTextContent("Reading the lesson…");
  });

  it("unmounts cleanly once status is done or error", () => {
    const { container, rerender } = render(<PhaseStepper phase="composing_ui" status="done" />);
    expect(container).toBeEmptyDOMElement();

    rerender(<PhaseStepper phase="generating" status="error" />);
    expect(container).toBeEmptyDOMElement();
  });
});
