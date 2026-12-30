import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClipButton, ClipFrame } from "@/components/player/Clip";
import { PICTURE } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { SourceRef } from "@/generated/domain";
import type { StepClip } from "@/generated/lesson-steps";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualPane } from "./VisualPane";

const SAMPLE_SOURCES: SourceRef[] = [
  {
    chunk_id: "chunk.lec_01",
    source_id: "src.lec_01",
    source_kind: "lecture",
    title: "Session 1: Cash vs. Accrual Profit",
    locator: "04:15",
    excerpt: null,
  },
  {
    chunk_id: "chunk.lec_01",
    source_id: "src.lec_01",
    source_kind: "lecture",
    title: "Session 1: Cash vs. Accrual Profit",
    locator: "04:15",
    excerpt: null,
  },
  {
    chunk_id: "chunk.sld_02",
    source_id: "src.sld_02",
    source_kind: "slide",
    title: "Income Statement Deck",
    locator: "Slide 11",
    excerpt: null,
  },
];

const SAMPLE_CLIP: StepClip = {
  video_id: "abcdefghijk",
  start: 62,
  end: 117,
  title: "Session 2: Balance sheets explained",
};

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
        ariaLabel="Picture stage"
        label="Picture"
        title="Session 1: Financial Statements"
        maximized={false}
        onToggleMaximize={onToggleMaximize}
      >
        <div>Live chart content</div>
      </VisualPane>,
    );

    const pane = screen.getByRole("region", { name: "Picture stage" });
    expect(pane).toBe(screen.getByTestId("visual-pane"));
    expect(screen.getByText("Picture")).toBeInTheDocument();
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
        ariaLabel="Picture stage"
        label="Picture"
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

    const dialog = await screen.findByRole("dialog", { name: "Lesson sources" });
    expect(dialog).toHaveAttribute("id", "evidence-drawer");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
    expect(within(dialog).getByText("Lecture")).toBeInTheDocument();
    expect(within(dialog).getByText("Slide")).toBeInTheDocument();
    expect(within(dialog).getByText("Session 1: Cash vs. Accrual Profit")).toBeInTheDocument();
    expect(within(dialog).getByText("Slide 11")).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("chunk.lec_01");
    expect(container.innerHTML).not.toContain("src.sld_02");
    assertNoJargon(container);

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

describe("ClipButton and ClipFrame", () => {
  it("renders ClipButton as a Liquid Glass pill with exact accessible label and duration", () => {
    const onOpen = vi.fn();
    const { container } = render(<ClipButton clip={SAMPLE_CLIP} onOpen={onOpen} />);

    const button = screen.getByRole("button", { name: /Hear Prof\. Damodaran explain this.*0:55/ });
    expect(button.className).toContain("lg-glass-pill");
    expect(button.className).toContain("lg-btn-glass");
    expect(button).toHaveTextContent(PLAYER.clip);
    expect(button).toHaveTextContent("0:55");

    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
    assertNoJargon(container);
  });

  it("renders ClipFrame in a Liquid Glass card with youtube-nocookie embed and exact controls", () => {
    const onClose = vi.fn();
    const { container } = render(<ClipFrame clip={SAMPLE_CLIP} onClose={onClose} />);

    const frame = screen.getByTestId("clip-frame");
    expect(frame.className).toContain("lg-glass-card");

    const iframe = screen.getByTitle(SAMPLE_CLIP.title);
    expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/abcdefghijk?start=62&end=117&autoplay=1&rel=0&playsinline=1",
    );
    expect(iframe).toHaveAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    expect(iframe).toHaveAttribute("data-course-content", "");

    const backButton = screen.getByRole("button", { name: PLAYER.clipBack });
    expect(backButton.className).toContain("lg-btn-glass");
    fireEvent.click(backButton);
    expect(onClose).toHaveBeenCalledTimes(1);

    const externalLink = screen.getByRole("link", { name: PLAYER.clipElsewhere });
    expect(externalLink).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=abcdefghijk&t=62s",
    );
    expect(externalLink).toHaveAttribute("target", "_blank");
    expect(externalLink).toHaveAttribute("rel", "noreferrer");
    expect(externalLink.className).toContain("lg-btn-ghost");

    assertNoJargon(container);
  });
});
