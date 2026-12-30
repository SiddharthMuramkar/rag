import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PICTURE } from "@/copy/glass/lesson";
import type { SourceRef } from "@/generated/domain";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualPane } from "./VisualPane";

const SAMPLE_SOURCES: SourceRef[] = [
  {
    chunk_id: "chunk.lec_01",
    source_id: "src.lec_01",
    source_kind: "lecture",
    title: "Cash vs. Accrual Profit",
    locator: "Accounting 101 · Session 1",
    excerpt: null,
  },
  {
    chunk_id: "chunk.lec_01",
    source_id: "src.lec_01",
    source_kind: "lecture",
    title: "Cash vs. Accrual Profit",
    locator: "Accounting 101 · Session 1",
    excerpt: null,
  },
  {
    chunk_id: "chunk.sld_02",
    source_id: "src.sld_02",
    source_kind: "slide",
    title: "Income Statement Deck",
    locator: "Accounting 101 · Slide 11",
    excerpt: null,
  },
];

describe("VisualPane", () => {
  it("renders the 14px rounded Liquid Glass frame with plain empty state when no visual is passed", () => {
    const { container } = render(<VisualPane />);

    const pane = screen.getByTestId("visual-pane");
    expect(pane.className).toContain("lg-glass-card");
    expect(pane.className).toContain("rounded-[14px]");
    expect(screen.getByTestId("visual-empty")).toHaveTextContent(PICTURE.empty);
    expect(screen.queryByTestId("visual-pane-bar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("sources-trigger")).not.toBeInTheDocument();
    assertNoJargon(container);
  });

  it("renders title, label, children, and desktop Maximize/Restore button in the subtle top bar", () => {
    const onToggleMaximize = vi.fn();

    const { container, rerender } = render(
      <VisualPane
        ariaLabel="Widget stage"
        label="Widget"
        title="Session 1: Financial Statements"
        maximized={false}
        onToggleMaximize={onToggleMaximize}
      >
        <div>Live chart content</div>
      </VisualPane>,
    );

    const pane = screen.getByRole("region", { name: "Widget stage" });
    expect(pane).toBe(screen.getByTestId("visual-pane"));
    expect(screen.getByText("Widget")).toBeInTheDocument();
    expect(screen.getByText("Session 1: Financial Statements")).toHaveAttribute(
      "data-course-content",
      "",
    );
    expect(screen.getByText("Live chart content")).toBeInTheDocument();

    const maxButton = screen.getByTestId("stage-maximize-toggle");
    expect(maxButton).toHaveAttribute("aria-label", "Expand visual stage");
    expect(maxButton).toHaveAttribute("aria-pressed", "false");
    expect(maxButton.className).toContain("hidden");
    expect(maxButton.className).toContain("min-[900px]:inline-flex");
    expect(screen.getByTestId("visual-pane-bar").className).not.toContain("absolute");

    fireEvent.click(maxButton);
    expect(onToggleMaximize).toHaveBeenCalledTimes(1);

    rerender(
      <VisualPane
        ariaLabel="Widget stage"
        label="Widget"
        title="Session 1: Financial Statements"
        maximized={true}
        onToggleMaximize={onToggleMaximize}
      >
        <div>Live chart content</div>
      </VisualPane>,
    );

    expect(screen.getByTestId("stage-maximize-toggle")).toHaveAttribute(
      "aria-label",
      "Restore split view",
    );
    expect(screen.getByTestId("stage-maximize-toggle")).toHaveAttribute("aria-pressed", "true");
    assertNoJargon(container);
  });

  it("hides the Sources glass pill when sources is absent, empty, or blank", () => {
    const { rerender } = render(
      <VisualPane>
        <div>Visual</div>
      </VisualPane>,
    );
    expect(screen.queryByTestId("sources-trigger")).not.toBeInTheDocument();

    rerender(
      <VisualPane sources={[]}>
        <div>Visual</div>
      </VisualPane>,
    );
    expect(screen.queryByTestId("sources-trigger")).not.toBeInTheDocument();

    rerender(
      <VisualPane
        sources={[
          {
            chunk_id: "chunk.empty",
            source_id: "src.empty",
            source_kind: "lecture",
            title: "  ",
            locator: "",
            excerpt: null,
          },
        ]}
      >
        <div>Visual</div>
      </VisualPane>,
    );
    expect(screen.queryByTestId("sources-trigger")).not.toBeInTheDocument();
  });

  it("lazy-loads SourcesSheet via dynamic import() only on first tap and restores focus on close", async () => {
    const { container } = render(
      <VisualPane sources={SAMPLE_SOURCES}>
        <div>Visual</div>
      </VisualPane>,
    );

    // SourcesSheet is not mounted before the first tap.
    expect(screen.queryByRole("dialog", { name: "Lesson sources" })).not.toBeInTheDocument();
    expect(container.querySelector("#evidence-drawer")).toBeNull();

    const trigger = screen.getByTestId("sources-trigger");
    expect(trigger).toHaveTextContent("Sources (2)");
    expect(trigger).toHaveAttribute("aria-controls", "evidence-drawer");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger.className).toContain("lg-glass-pill");

    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog", { name: "Lesson sources" }, { timeout: 5000 });
    expect(dialog).toHaveAttribute("id", "evidence-drawer");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
    expect(within(dialog).getByText("Lecture")).toBeInTheDocument();
    expect(within(dialog).getByText("Slide")).toBeInTheDocument();
    expect(within(dialog).getByText("Cash vs. Accrual Profit")).toBeInTheDocument();
    expect(within(dialog).getByText("Accounting 101 · Slide 11")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("chunk.lec_01");
    expect(container.innerHTML).not.toContain("src.sld_02");
    assertNoJargon(container);

    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Close sources" })).toHaveFocus(),
    );
    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Lesson sources" })).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("supports controlled onOpenSources without mounting an internal SourcesSheet", () => {
    const onOpenSources = vi.fn();
    render(
      <VisualPane
        sources={SAMPLE_SOURCES}
        sourcesOpen={false}
        onOpenSources={onOpenSources}
      >
        <div>Visual</div>
      </VisualPane>,
    );

    const trigger = screen.getByTestId("sources-trigger");
    expect(trigger).toHaveTextContent("Sources (2)");
    fireEvent.click(trigger);

    expect(onOpenSources).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Lesson sources" })).not.toBeInTheDocument();
  });
});
