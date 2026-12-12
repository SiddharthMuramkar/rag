import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CourseJourneySummary, LessonProgress, LessonView } from "@/lib/a2ui/schemas";
import { findLesson, getCourseBySlug } from "@/lib/curriculum/curriculum";
import { SyllabusDrawer, lessonActionLabel } from "./SyllabusDrawer";

const found = findLesson("val-03-free-cash-flows-reinvestment");
if (!found) throw new Error("valuation lesson missing");
const valuationCourse = found.course;
const unit = found.unit;
const [s1, s2, , s4] = unit.steps.map((step) => step.id);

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
    ...overrides,
  };
}

function makeView(overrides: Partial<LessonView> = {}): LessonView {
  return {
    lesson_id: unit.id,
    active_step_id: s2 ?? null,
    lesson_status: "in_progress",
    step_statuses: {
      [s1 ?? ""]: "completed",
      [s2 ?? ""]: "active",
    },
    can_advance: true,
    exam_unlocked: false,
    next_step_id: s4 ?? null,
    guided_experiment: null,
    key_takeaway: null,
    ...overrides,
  };
}

describe("lessonActionLabel", () => {
  it("names a lesson's action from its saved state", () => {
    expect(lessonActionLabel(null)).toBe("Start lesson");
    expect(lessonActionLabel(makeSaved({ status: "not_started" }))).toBe("Start lesson");
    expect(lessonActionLabel(makeSaved({}))).toBe("Resume lesson");
    expect(lessonActionLabel(makeSaved({ mastered: true }))).toBe("Review lesson");
  });
});

describe("SyllabusDrawer", () => {
  function renderDrawer(overrides: Partial<Parameters<typeof SyllabusDrawer>[0]> = {}) {
    const handlers = {
      onSelectUnit: vi.fn(),
      onSelectCourse: vi.fn(),
      onClose: vi.fn(),
      onSelectStep: vi.fn(),
      onOpenExam: vi.fn(),
    };
    const result = render(
      <SyllabusDrawer
        open
        activeCourse={valuationCourse}
        activeUnitId={unit.id}
        courseProgress={() => ({ completed: 1, total: valuationCourse.units.length, percent: 14 })}
        overallProgress={{ completed: 2, total: 45, percent: 4 }}
        lessonState={(id) => (id === unit.id ? makeSaved() : null)}
        activeLessonView={makeView()}
        activeStepId={s2 ?? null}
        examOpen={false}
        busy={false}
        {...handlers}
        {...overrides}
      />,
    );
    return { ...result, handlers };
  }

  it("renders nothing when closed", () => {
    renderDrawer({ open: false });
    expect(screen.queryByRole("complementary", { name: "Course syllabus" })).toBeNull();
  });

  it("expands the active lesson's concept steps and Mastery Test inline inside the drawer", () => {
    const { handlers } = renderDrawer({
      activeLessonView: makeView({
        active_step_id: s2 ?? null,
        exam_unlocked: true,
        step_statuses: {
          [s1 ?? ""]: "completed",
          [s2 ?? ""]: "active",
        },
      }),
    });

    const drawer = screen.getByRole("complementary", { name: "Course syllabus" });
    expect(drawer.className).toContain("lg-glass-sheet");

    const stepList = within(drawer).getByRole("list", { name: "Active lesson steps" });
    const stepButtons = within(stepList).getAllByRole("button");
    expect(stepButtons).toHaveLength(unit.steps.length + 1);

    const step1Btn = within(stepList).getByRole("button", {
      name: `Step 1: ${unit.steps[0]?.title} (completed)`,
    });
    expect(step1Btn).toHaveAttribute("data-step-status", "completed");
    expect(step1Btn).toBeEnabled();

    const step2Btn = within(stepList).getByRole("button", {
      name: `Step 2: ${unit.steps[1]?.title} (in progress)`,
    });
    expect(step2Btn).toHaveAttribute("data-step-status", "active");
    expect(step2Btn).toHaveAttribute("aria-current", "step");

    const step4Btn = within(stepList).getByRole("button", {
      name: `Step 4: ${unit.steps[3]?.title} (locked)`,
    });
    expect(step4Btn).toHaveAttribute("data-step-status", "locked");
    expect(step4Btn).toBeDisabled();

    fireEvent.click(step1Btn);
    expect(handlers.onSelectStep).toHaveBeenCalledWith(s1);
    expect(handlers.onClose).toHaveBeenCalledTimes(1);

    const examBtn = within(stepList).getByRole("button", { name: "Mastery Test (unlocked)" });
    expect(examBtn).toBeEnabled();
    fireEvent.click(examBtn);
    expect(handlers.onOpenExam).toHaveBeenCalledTimes(1);
    expect(handlers.onClose).toHaveBeenCalledTimes(2);
  });

  it("disables expanded active-lesson steps when the lesson is locked by the journey", () => {
    const journey: CourseJourneySummary = {
      learner_id: "default",
      unlock_all_mode: false,
      mastered_lessons: 0,
      total_lessons: 45,
      completed_courses: 0,
      total_courses: 7,
      recommended_lesson_id: "acc-01-financial-statements-overview",
      all_courses_completed: false,
      courses: [
        {
          slug: valuationCourse.slug,
          code: valuationCourse.code,
          title: valuationCourse.title,
          order: valuationCourse.order,
          unlocked: false,
          completed: false,
          lock_reason: "Complete Corporate Finance first.",
          mastered_lessons: 0,
          total_lessons: valuationCourse.units.length,
          next_lesson_id: valuationCourse.units[0]?.id ?? null,
          lessons: valuationCourse.units.map((u) => ({
            lesson_id: u.id,
            course_slug: valuationCourse.slug,
            order: u.order,
            unlocked: false,
            lock_reason: "Master the previous lesson first.",
            status: "not_started",
            mastered: false,
          })),
        },
      ],
    };

    renderDrawer({
      journey,
      lessonState: () => null,
      activeLessonView: null,
      activeStepId: null,
    });

    const stepList = screen.getByRole("list", { name: "Active lesson steps" });
    for (const btn of within(stepList).getAllByRole("button")) {
      expect(btn).toBeDisabled();
    }
    // Inline lock reason is visible below locked sibling rows for touch screens (not title-only)
    expect(screen.getAllByTestId("syllabus-lock-reason").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Master the previous lesson first.").length).toBeGreaterThan(0);
  });

  it("lets learners pick sibling lessons and switch between This course and All 7 courses", () => {
    const { handlers } = renderDrawer();
    const firstUnit = valuationCourse.units[0]!;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(firstUnit.title) }));
    expect(handlers.onSelectUnit).toHaveBeenCalledWith(valuationCourse.slug, firstUnit);

    fireEvent.click(screen.getByRole("button", { name: "All 7 courses" }));
    const accounting = getCourseBySlug("accounting")!;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(accounting.title) }));
    expect(handlers.onSelectCourse).toHaveBeenCalledWith("accounting");
  });

  it("closes on Escape and restores focus to #lesson-breadcrumb-trigger", () => {
    const breadcrumb = document.createElement("button");
    breadcrumb.id = "lesson-breadcrumb-trigger";
    breadcrumb.textContent = "Breadcrumb";
    document.body.appendChild(breadcrumb);

    try {
      const { handlers } = renderDrawer();
      expect(screen.getByRole("button", { name: "Close syllabus" })).toHaveFocus();

      fireEvent.keyDown(window, { key: "Escape" });
      expect(handlers.onClose).toHaveBeenCalledTimes(1);
      expect(breadcrumb).toHaveFocus();
    } finally {
      breadcrumb.remove();
    }
  });
});
