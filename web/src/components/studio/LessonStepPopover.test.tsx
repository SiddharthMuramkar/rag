import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LessonProgress, LessonView } from "@/lib/a2ui/schemas";
import { railCta } from "@/lib/course/lessonFlow";
import { findLesson } from "@/lib/curriculum/curriculum";
import { LessonStepPopover, type LessonStepPopoverProps } from "./LessonStepPopover";

const found = findLesson("val-03-free-cash-flows-reinvestment");
if (!found) throw new Error("the valuation lesson is missing from the syllabus");
const unit = found.unit;
const [s1, s2, s3, s4] = unit.steps.map((step) => step.id);

function makeSaved(overrides: Partial<LessonProgress> = {}): LessonProgress {
  return {
    lesson_id: unit.id,
    status: "in_progress",
    active_step_id: s1 ?? null,
    steps: {},
    exam_unlocked: false,
    attempts: 0,
    best_score: 0,
    last_score: null,
    mastered: false,
    remediation_step_ids: [],
    remediation_summary: "",
    warmup_completed: false,
    seen_question_ids: [],
    ...overrides,
  };
}

function makeView(overrides: Partial<LessonView> = {}): LessonView {
  return {
    lesson_id: unit.id,
    active_step_id: s1 ?? null,
    lesson_status: "in_progress",
    step_statuses: {
      [s1 ?? ""]: "active",
    },
    can_advance: true,
    exam_unlocked: false,
    next_step_id: s2 ?? null,
    guided_experiment: null,
    key_takeaway: null,
    world_context: "",
    active_detour: null,
    active_step_check_status: "pending",
    warmup_pending: false,
    ...overrides,
  };
}

function renderPopover(overrides: Partial<LessonStepPopoverProps> = {}) {
  const handlers = {
    onSelectStep: vi.fn(),
    onCta: vi.fn(),
    onOpenExam: vi.fn(),
  };
  const props: LessonStepPopoverProps = {
    unit,
    view: null,
    saved: null,
    activeStepId: null,
    objective: null,
    examOpen: false,
    busy: false,
    locked: false,
    cta: railCta(unit, {
      started: false,
      activeStepId: null,
      examUnlocked: false,
      attempted: false,
      examOpen: false,
      locked: overrides.locked ?? false,
    }),
    ...handlers,
    ...overrides,
  };
  const result = render(<LessonStepPopover {...props} />);
  const trigger = screen.getByTestId("lesson-step-trigger");
  return { ...result, handlers, trigger };
}

describe("LessonStepPopover", () => {
  it("renders a compact Liquid Glass trigger with progress count, Mastery, and Done states", () => {
    const first = renderPopover();
    expect(first.trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(first.trigger).toHaveAttribute("aria-expanded", "false");
    expect(first.trigger).toHaveAttribute(
      "aria-label",
      `Lesson progress: concept 1 of ${unit.steps.length}`,
    );
    expect(first.trigger).toHaveTextContent(`1 / ${unit.steps.length}`);
    first.unmount();

    const exam = renderPopover({ examOpen: true, view: makeView({ exam_unlocked: true }) });
    expect(exam.trigger).toHaveAttribute(
      "aria-label",
      `Lesson progress: Mastery Test (${unit.steps.length} concepts)`,
    );
    expect(exam.trigger).toHaveTextContent("Mastery");
    exam.unmount();

    const done = renderPopover({
      saved: makeSaved({ mastered: true, exam_unlocked: true, best_score: 0.9 }),
    });
    expect(done.trigger).toHaveAttribute(
      "aria-label",
      `Lesson progress: mastered (${unit.steps.length} of ${unit.steps.length} concepts)`,
    );
    expect(done.trigger).toHaveTextContent("Done");
  });

  it("opens a .lg-glass-popover with full step titles, objective, calm numerals (no padlocks), and statuses", () => {
    const view = makeView({
      active_step_id: s2 ?? null,
      step_statuses: {
        [s1 ?? ""]: "completed",
        [s2 ?? ""]: "active",
        [s3 ?? ""]: "needs_review",
      },
    });
    const { trigger } = renderPopover({
      view,
      activeStepId: s2 ?? null,
      objective: "Understand how reinvestment drives free cash flow.",
      cta: railCta(unit, {
        started: true,
        activeStepId: s2 ?? null,
        examUnlocked: false,
        attempted: false,
        examOpen: false,
      }),
    });

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: unit.title });
    expect(dialog.className).toContain("lg-glass-popover");
    expect(
      within(dialog).getByText("Understand how reinvestment drives free cash flow."),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(`1/${unit.steps.length}`)).toBeInTheDocument();

    const nav = within(dialog).getByRole("navigation", { name: "Lesson steps" });
    const stepButtons = within(nav).getAllByRole("button");
    expect(stepButtons).toHaveLength(unit.steps.length + 1);

    const step1Btn = within(nav).getByRole("button", {
      name: `Step 1: ${unit.steps[0]?.title} (completed)`,
    });
    expect(step1Btn).toHaveAttribute("data-step-status", "completed");
    expect(step1Btn).not.toHaveAttribute("aria-current");
    expect(step1Btn).toBeEnabled();

    const step2Btn = within(nav).getByRole("button", {
      name: `Step 2: ${unit.steps[1]?.title} (in progress)`,
    });
    expect(step2Btn).toHaveAttribute("data-step-status", "active");
    expect(step2Btn).toHaveAttribute("aria-current", "step");
    expect(step2Btn).toHaveAttribute(
      "title",
      `${unit.steps[1]?.title} — Understand how reinvestment drives free cash flow.`,
    );

    const step3Btn = within(nav).getByRole("button", {
      name: `Step 3: ${unit.steps[2]?.title} (needs review)`,
    });
    expect(step3Btn).toHaveAttribute("data-step-status", "needs_review");
    expect(step3Btn).toHaveTextContent("Review");

    const step4Btn = within(nav).getByRole("button", {
      name: `Step 4: ${unit.steps[3]?.title} (locked)`,
    });
    expect(step4Btn).toHaveAttribute("data-step-status", "locked");
    expect(step4Btn).toBeDisabled();
    // Calm muted numeral "4" instead of a padlock icon
    expect(step4Btn).toHaveTextContent("4");
    expect(step4Btn.querySelector(".lucide-lock")).toBeNull();

    const examBtn = within(nav).getByRole("button", { name: "Mastery Test (locked)" });
    expect(examBtn).toHaveAttribute("data-step-status", "locked");
    expect(examBtn).toBeDisabled();
  });

  it("offers no way to start a locked lesson: zero fallback CTA and every step + exam disabled", () => {
    const { trigger, handlers } = renderPopover({ locked: true, cta: null });
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: unit.title });
    const nav = within(dialog).getByRole("navigation", { name: "Lesson steps" });
    const buttons = within(nav).getAllByRole("button");
    expect(buttons).toHaveLength(unit.steps.length + 1);
    for (const btn of buttons) {
      expect(btn).toBeDisabled();
      fireEvent.click(btn);
    }
    expect(within(dialog).queryByRole("button", { name: /start/i })).toBeNull();
    expect(handlers.onSelectStep).not.toHaveBeenCalled();
    expect(handlers.onOpenExam).not.toHaveBeenCalled();
    expect(handlers.onCta).not.toHaveBeenCalled();
  });

  it("selects reachable steps, opens the unlocked Mastery Test, invokes fallback CTA, and disables controls while busy", () => {
    const cta = railCta(unit, {
      started: true,
      activeStepId: s4 ?? null,
      examUnlocked: true,
      attempted: false,
      examOpen: false,
    });
    const view = makeView({
      active_step_id: s4 ?? null,
      exam_unlocked: true,
      step_statuses: {
        [s1 ?? ""]: "completed",
        [s2 ?? ""]: "completed",
        [s3 ?? ""]: "completed",
        [s4 ?? ""]: "interacted",
      },
    });

    const first = renderPopover({ view, activeStepId: s4 ?? null, cta });
    fireEvent.click(first.trigger);
    fireEvent.click(
      screen.getByRole("button", { name: `Step 1: ${unit.steps[0]?.title} (completed)` }),
    );
    expect(first.handlers.onSelectStep).toHaveBeenCalledWith(s1);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(first.trigger);
    fireEvent.click(screen.getByRole("button", { name: "Mastery Test (unlocked)" }));
    expect(first.handlers.onOpenExam).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(first.trigger);
    fireEvent.click(screen.getByRole("button", { name: "Take Mastery Test" }));
    expect(first.handlers.onCta).toHaveBeenCalledWith(cta);
    expect(screen.queryByRole("dialog")).toBeNull();
    first.unmount();

    const busyRun = renderPopover({ view, activeStepId: s4 ?? null, cta, busy: true });
    fireEvent.click(busyRun.trigger);
    for (const btn of within(screen.getByRole("dialog")).getAllByRole("button")) {
      expect(btn).toBeDisabled();
    }
  });

  it("supports roving ArrowUp/ArrowDown/Home/End focus, Escape focus restoration, and outside-click dismissal", () => {
    const view = makeView({
      active_step_id: s2 ?? null,
      exam_unlocked: true,
      step_statuses: {
        [s1 ?? ""]: "completed",
        [s2 ?? ""]: "active",
        [s3 ?? ""]: "locked",
        [s4 ?? ""]: "locked",
      },
    });
    const { trigger } = renderPopover({
      view,
      activeStepId: s2 ?? null,
      cta: null,
    });

    // ArrowDown on trigger opens and focuses first enabled button (Step 1)
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const dialog = screen.getByRole("dialog", { name: unit.title });
    const step1 = within(dialog).getByRole("button", {
      name: `Step 1: ${unit.steps[0]?.title} (completed)`,
    });
    const step2 = within(dialog).getByRole("button", {
      name: `Step 2: ${unit.steps[1]?.title} (in progress)`,
    });
    const exam = within(dialog).getByRole("button", { name: "Mastery Test (unlocked)" });
    expect(step1).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "ArrowDown" });
    expect(step2).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "End" });
    expect(exam).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "ArrowDown" });
    expect(step1).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "ArrowUp" });
    expect(exam).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Home" });
    expect(step1).toHaveFocus();

    // Escape closes and returns focus to trigger
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();

    // ArrowUp on trigger opens and focuses last enabled button (Mastery Test)
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    expect(screen.getByRole("button", { name: "Mastery Test (unlocked)" })).toHaveFocus();

    // Pointerdown outside closes popover
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
