import { describe, expect, it } from "vitest";
import type { LessonProgress, LessonView } from "@/lib/a2ui/schemas";
import { findLesson } from "@/lib/curriculum/curriculum";
import {
  STATUS_LABEL,
  conversationalCtaLabel,
  nextConceptStep,
  railCta,
  stepStatuses,
} from "./lessonFlow";

const found = findLesson("val-03-free-cash-flows-reinvestment");
if (!found) throw new Error("the valuation lesson is missing from the syllabus");
const unit = found.unit;
const [s1, s2, , s4] = unit.steps.map((step) => step.id);

function saved(overrides: Partial<LessonProgress>): LessonProgress {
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

function view(overrides: Partial<LessonView>): LessonView {
  return {
    lesson_id: unit.id,
    active_step_id: s1 ?? null,
    lesson_status: "in_progress",
    step_statuses: {},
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

describe("STATUS_LABEL", () => {
  it("maps every StepStatus to plain English", () => {
    expect(STATUS_LABEL).toEqual({
      locked: "locked",
      active: "in progress",
      interacted: "explored",
      completed: "completed",
      needs_review: "needs review",
    });
  });
});

describe("railCta", () => {
  const base = {
    started: true,
    activeStepId: s1 ?? null,
    examUnlocked: false,
    attempted: false,
    examOpen: false,
  };

  it("starts, then walks the concepts, then offers the test", () => {
    expect(railCta(unit, { ...base, started: false })?.label).toBe("Start Lesson →");
    expect(railCta(unit, base)?.label).toBe("Next Concept →");
    expect(railCta(unit, { ...base, activeStepId: s4 ?? null })?.label).toBe("Take Mastery Test →");
    expect(railCta(unit, { ...base, activeStepId: null })?.label).toBe("Resume Lesson →");
  });

  it("keeps the unlocked test one click away, as a retake after an attempt, and hides itself on the test", () => {
    expect(railCta(unit, { ...base, examUnlocked: true })?.kind).toBe("exam");
    expect(railCta(unit, { ...base, examUnlocked: true, attempted: true })?.label).toBe(
      "Retake Mastery Test →",
    );
    expect(railCta(unit, { ...base, examUnlocked: true, examOpen: true })).toBeNull();
  });

  it("offers Next Lesson when mastered and a next lesson exists, else falls back to retake/exam", () => {
    expect(
      railCta(unit, {
        ...base,
        examUnlocked: true,
        attempted: true,
        mastered: true,
        hasNextLesson: true,
      }),
    ).toEqual({ kind: "next_lesson", label: "Next Lesson →" });

    expect(
      railCta(unit, {
        ...base,
        examUnlocked: true,
        attempted: true,
        mastered: true,
        hasNextLesson: false,
      }),
    ).toEqual({ kind: "retake", label: "Retake Mastery Test →" });
  });

  it("offers nothing to start on a lesson the journey keeps locked", () => {
    expect(railCta(unit, { ...base, started: false, locked: true })).toBeNull();
    expect(railCta(unit, { ...base, started: false, locked: false })?.kind).toBe("start");
  });
});

describe("stepStatuses", () => {
  it("takes step statuses from the live view, then the saved progress, else locked", () => {
    const fromSaved = stepStatuses(
      unit,
      null,
      saved({
        steps: {
          [s1 ?? ""]: {
            status: "completed",
            interaction_count: 1,
            visited: true,
            misconception_tags: [],
            check_status: "passed",
            attempt_count: 1,
            revealed_answer: false,
          },
        },
      }),
    );
    expect(fromSaved[s1 ?? ""]).toBe("completed");
    expect(fromSaved[s4 ?? ""]).toBe("locked");

    const fromView = stepStatuses(
      unit,
      view({
        step_statuses: {
          [s1 ?? ""]: "completed",
          [s2 ?? ""]: "interacted",
        },
      }),
      saved({
        steps: {
          [s1 ?? ""]: {
            status: "active",
            interaction_count: 0,
            visited: true,
            misconception_tags: [],
            check_status: "pending",
            attempt_count: 0,
            revealed_answer: false,
          },
          [s4 ?? ""]: {
            status: "needs_review",
            interaction_count: 1,
            visited: true,
            misconception_tags: [],
            check_status: "attempted_wrong",
            attempt_count: 1,
            revealed_answer: false,
          },
        },
      }),
    );
    expect(fromView[s1 ?? ""]).toBe("completed");
    expect(fromView[s2 ?? ""]).toBe("interacted");
    expect(fromView[s4 ?? ""]).toBe("needs_review");
  });
});

describe("nextConceptStep and conversationalCtaLabel", () => {
  it("returns the step immediately following activeStepId, or null when at the end or unset", () => {
    expect(nextConceptStep(unit, null)).toBeNull();
    expect(nextConceptStep(unit, "nonexistent-step")).toBeNull();
    expect(nextConceptStep(unit, s1 ?? null)?.id).toBe(s2);
    expect(nextConceptStep(unit, s4 ?? null)).toBeNull();
  });

  it("formats warm conversational progression labels for every CTA kind", () => {
    const secondTitle = unit.steps[1]?.title ?? "";
    expect(
      conversationalCtaLabel(unit, { kind: "start", label: "Start Lesson →" }, null),
    ).toBe("Start this lesson");
    expect(
      conversationalCtaLabel(unit, { kind: "resume", label: "Resume Lesson →" }, null),
    ).toBe("Resume lesson");
    expect(
      conversationalCtaLabel(unit, { kind: "next", label: "Next Concept →" }, s1 ?? null),
    ).toBe(`Continue to: ${secondTitle}`);
    expect(
      conversationalCtaLabel(unit, { kind: "next", label: "Next Concept →" }, null),
    ).toBe("Continue to next concept");
    expect(
      conversationalCtaLabel(unit, { kind: "exam", label: "Take Mastery Test →" }, s4 ?? null),
    ).toBe("Take Mastery Test");
    expect(
      conversationalCtaLabel(unit, { kind: "retake", label: "Retake Mastery Test →" }, s4 ?? null),
    ).toBe("Retake Mastery Test");
    expect(
      conversationalCtaLabel(unit, { kind: "next_lesson", label: "Next Lesson →" }, s4 ?? null),
    ).toBe("Next Lesson");
  });
});
