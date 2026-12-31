import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { useSaveWidget, type SaveWidgetTarget } from "@/components/player/useSaveWidget";
import { PICTURE } from "@/copy/glass/lesson";
import { PLAYER } from "@/copy/player";
import type { SourceRef } from "@/generated/domain";
import type { Scene } from "@/generated/lesson-steps";
import { assertNoJargon } from "@/test/assertNoJargon";
import { VisualPane } from "./VisualPane";
import type { StageLayer } from "./VisualStageBar";

const net = vi.hoisted(() => ({ post: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({
  ...(await original<typeof import("@/lib/bff")>()),
  bffPost: net.post,
  bffPatch: net.patch,
}));

const SAMPLE_SCENE: Scene = {
  title: "Clinic cash",
  controls: [
    { type: "switch", id: "paid", label: "Patients paid", start: false },
    {
      type: "slider",
      id: "months",
      label: "Months",
      min: 1,
      max: 12,
      step: 1,
      start: 3,
      fmt: "n",
      stops: null,
    },
  ],
  values: [],
  view: {
    kind: "bars",
    items: [
      { label: "Cash", value: "if(paid, 100, 0)", tone: "green", note: null },
      { label: "Billed", value: "100", tone: "blue", note: null },
    ],
    fmt: "$",
    line: null,
    groups: [],
  },
  say: [{ when: null, text: "Cash arrives when patients pay." }],
  task: null,
};

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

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

  it("renders WAI-ARIA VisualStageBar tabs, Arrow/Escape navigation, unseen .vp-fresh-dot, stepper, and <350px Sources hiding", () => {
    function Harness() {
      const [layer, setLayer] = useState<StageLayer>("lesson");
      const [index, setIndex] = useState(2);
      const [unseen, setUnseen] = useState(true);
      return (
        <VisualPane
          sources={SAMPLE_SOURCES}
          onOpenSources={vi.fn()}
          onToggleMaximize={vi.fn()}
          stageLayer={layer}
          onSelectLayer={(next) => {
            setLayer(next);
            if (next === "breakdown") setUnseen(false);
          }}
          breakdownCount={2}
          breakdownIndex={index}
          onStepBreakdown={(delta) => setIndex((i) => Math.min(Math.max(i + delta, 1), 2))}
          hasUnseenBreakdown={unseen && layer === "lesson"}
        >
          <div>{layer === "lesson" ? "Lesson widget body" : `Breakdown #${index}`}</div>
        </VisualPane>
      );
    }

    const { container } = render(<Harness />);
    const tablist = screen.getByRole("tablist", { name: PLAYER.stageSwitcherLabel });
    const lessonTab = screen.getByTestId("stage-tab-lesson");
    const breakdownTab = screen.getByTestId("stage-tab-breakdown");
    const panel = screen.getByRole("tabpanel");

    expect(lessonTab).toHaveAttribute("aria-selected", "true");
    expect(breakdownTab).toHaveAttribute("aria-selected", "false");
    expect(lessonTab).toHaveAttribute("aria-controls", panel.id);
    expect(panel).toHaveAttribute("aria-labelledby", lessonTab.id);

    // Subtle 6px unseen indicator uses vp-fresh-dot (never "badge").
    const freshDot = screen.getByTestId("breakdown-unseen-dot");
    expect(freshDot.className).toContain("vp-fresh-dot");
    expect(container.innerHTML.toLowerCase()).not.toContain("badge");

    // 320px / <350px Sources trigger hides text label below 350px and header bar carries flex-wrap safety net.
    const bar = screen.getByTestId("visual-pane-bar");
    expect(bar.className).toContain("max-[339px]:flex-wrap");
    const sourcesBtn = screen.getByTestId("sources-trigger");
    expect(sourcesBtn.querySelector("span")?.className).toContain("hidden");
    expect(sourcesBtn.querySelector("span")?.className).toContain("min-[350px]:inline");

    // ArrowRight switches to Breakdown tab, clears unseen dot, and shows desktop + mobile stepper "2 / 2".
    lessonTab.focus();
    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(breakdownTab).toHaveAttribute("aria-selected", "true");
    expect(breakdownTab).toHaveFocus();
    expect(screen.queryByTestId("breakdown-unseen-dot")).not.toBeInTheDocument();
    expect(screen.getByTestId("breakdown-stepper")).toHaveTextContent("2 / 2");
    expect(screen.getByTestId("breakdown-stepper-mobile")).toHaveTextContent("2 / 2");
    expect(screen.getByText("Breakdown #2")).toBeInTheDocument();

    fireEvent.click(within(screen.getByTestId("breakdown-stepper")).getByRole("button", { name: PLAYER.prevBreakdown }));
    expect(screen.getByText("Breakdown #1")).toBeInTheDocument();
    expect(screen.getByTestId("breakdown-stepper")).toHaveTextContent("1 / 2");

    // Escape returns cleanly to Lesson Widget.
    fireEvent.keyDown(tablist, { key: "Escape" });
    expect(lessonTab).toHaveAttribute("aria-selected", "true");
    expect(lessonTab).toHaveFocus();
    expect(screen.getByText("Lesson widget body")).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("isolates a broken breakdown widget in SceneErrorBoundary and recovers back to the Lesson Widget", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const onReturnToLesson = vi.fn();
    function Crasher(): never {
      throw new Error("boom");
    }

    const { container, rerender } = render(
      <VisualPane
        stageLayer="breakdown"
        onSelectLayer={vi.fn()}
        breakdownCount={1}
        boundaryResetKey="bd-1"
        onReturnToLesson={onReturnToLesson}
      >
        <Crasher />
      </VisualPane>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(PLAYER.breakdownFallback);
    expect(container.textContent).not.toContain("boom");
    fireEvent.click(screen.getByRole("button", { name: PLAYER.returnToLessonWidget }));
    expect(onReturnToLesson).toHaveBeenCalledTimes(1);

    rerender(
      <VisualPane
        stageLayer="lesson"
        onSelectLayer={vi.fn()}
        breakdownCount={1}
        boundaryResetKey="lesson-1"
        onReturnToLesson={onReturnToLesson}
      >
        <div>Healthy lesson widget</div>
      </VisualPane>,
    );
    expect(screen.getByText("Healthy lesson widget")).toBeInTheDocument();
    spy.mockRestore();
  });

  it("floats Save left of Maximize when headerless, persists the WCAG 2.2.1 confirmation bar without auto-dismiss, and PATCHes inline notes", async () => {
    net.post.mockResolvedValue({
      widget: {
        saved_widget_id: "sw.abc123",
        learner_id: "me",
        source_kind: "lesson_widget",
        lesson_id: "session.1_01_financial_statements_overview",
        step_index: 1,
        turn_id: null,
        title: "Clinic cash",
        view_kind: "bars",
        widget_spec: SAMPLE_SCENE,
        control_positions: { paid: true, months: 6 },
        computed_outputs: { takeaway: "Cash arrives when patients pay.", metrics: [] },
        note: null,
        created_at: "2026-12-30T00:00:00Z",
        updated_at: "2026-12-30T00:00:00Z",
      },
      deduped: false,
    });
    net.patch.mockResolvedValue({
      saved_widget_id: "sw.abc123",
      note: "Check unpaid bills first",
    });

    const target: SaveWidgetTarget = {
      sourceKind: "lesson_widget",
      lessonId: "session.1_01_financial_statements_overview",
      stepIndex: 1,
      turnId: null,
      scene: SAMPLE_SCENE,
      positions: { paid: 1, months: 6 },
    };

    function SaveHarness({ stepKey }: { stepKey: number }) {
      const saveController = useSaveWidget(target, { resetKey: stepKey });
      return (
        <VisualPane
          onToggleMaximize={vi.fn()}
          saveVisible={true}
          saveController={saveController}
        >
          <div>Interactive widget</div>
        </VisualPane>
      );
    }

    const { container, rerender } = render(<SaveHarness stepKey={1} />);
    const pane = screen.getByTestId("visual-pane");
    expect(pane).toHaveAttribute("data-floating-save", "true");

    const desktopSave = screen.getByTestId("save-widget-button");
    expect(desktopSave.parentElement?.className).toContain("gap-3");
    expect(desktopSave.className).toContain("after:-inset-y-1.5");
    expect(desktopSave.className).toContain("after:-inset-x-0.5");
    expect(screen.getByTestId("save-widget-button-mobile")).toHaveTextContent(PLAYER.saveWidgetLong);

    fireEvent.click(desktopSave);

    const confirmation = await screen.findByTestId("save-widget-confirmation");
    expect(confirmation).toHaveAttribute("role", "status");
    expect(confirmation.className).toContain("motion-reduce:transition-none");
    expect(desktopSave).toHaveAttribute("aria-pressed", "true");
    expect(desktopSave).toHaveTextContent(PLAYER.savedWidget);
    expect(screen.getByTestId("save-open-notebook-link")).toHaveAttribute(
      "href",
      "/notebook?open=sw.abc123",
    );

    // Lean SaveWidgetRequest: canonical boolean for switch, ZERO widget_spec or computed_outputs.
    const [postPath, postBody] = net.post.mock.calls[0] as [string, Record<string, unknown>];
    expect(postPath).toBe("/api/saved-widgets");
    expect(postBody).toMatchObject({
      source_kind: "lesson_widget",
      lesson_id: "session.1_01_financial_statements_overview",
      step_index: 1,
      turn_id: null,
      control_positions: { paid: true, months: 6 },
    });
    expect("widget_spec" in postBody).toBe(false);
    expect("computed_outputs" in postBody).toBe(false);

    // WCAG 2.2.1: must NEVER auto-dismiss after waiting.
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    expect(screen.getByTestId("save-widget-confirmation")).toBeInTheDocument();
    vi.useRealTimers();

    // Add an inline note via PATCH /api/saved-widgets/{id}.
    fireEvent.click(screen.getByTestId("save-add-note-button"));
    fireEvent.change(screen.getByTestId("save-note-input"), {
      target: { value: "Check unpaid bills first" },
    });
    fireEvent.click(screen.getByTestId("save-note-submit"));

    await waitFor(() =>
      expect(net.patch).toHaveBeenCalledWith("/api/saved-widgets/sw.abc123", {
        note: "Check unpaid bills first",
      }),
    );
    expect(await screen.findByTestId("save-note-saved")).toHaveTextContent(PLAYER.noteSaved);
    assertNoJargon(container);

    // Escape dismisses the confirmation bar.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("save-widget-confirmation")).not.toBeInTheDocument();

    // Re-opening and changing step resets the bar cleanly.
    fireEvent.click(desktopSave);
    expect(await screen.findByTestId("save-widget-confirmation")).toBeInTheDocument();
    rerender(<SaveHarness stepKey={2} />);
    expect(screen.queryByTestId("save-widget-confirmation")).not.toBeInTheDocument();
  });
});
