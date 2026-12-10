import { describe, expect, it } from "vitest";
import { findLesson } from "@/lib/curriculum/curriculum";
import { progressFileName } from "./ProgressExportControls";
import { lessonActionLabel } from "./SyllabusDrawer";
import { railCta, stepStatuses } from "./LessonFlowRail";
import type { LessonProgress } from "@/lib/a2ui/schemas";

const found = findLesson("val-03-free-cash-flows-reinvestment");
if (!found) throw new Error("the valuation lesson is missing from the syllabus");
const unit = found.unit;
const [s1, , , s4] = unit.steps.map((step) => step.id);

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
    ...overrides,
  };
}

describe("LessonFlowRail call to action", () => {
  const base = { started: true, activeStepId: s1 ?? null, examUnlocked: false, attempted: false, examOpen: false };

  it("starts, then walks the concepts, then offers the test", () => {
    expect(railCta(unit, { ...base, started: false })?.label).toBe("Start Lesson →");
    expect(railCta(unit, base)?.label).toBe("Next Concept →");
    expect(railCta(unit, { ...base, activeStepId: s4 ?? null })?.label).toBe("Start Mastery Test →");
    expect(railCta(unit, { ...base, activeStepId: null })?.label).toBe("Resume Lesson →");
  });

  it("keeps the unlocked test one click away, as a retake after an attempt, and hides itself on the test", () => {
    expect(railCta(unit, { ...base, examUnlocked: true })?.kind).toBe("exam");
    expect(railCta(unit, { ...base, examUnlocked: true, attempted: true })?.label).toBe("Retake Mastery Test →");
    expect(railCta(unit, { ...base, examUnlocked: true, examOpen: true })).toBeNull();
  });

  it("takes step statuses from the live view, then the saved progress, else locked", () => {
    const fromSaved = stepStatuses(unit, null, saved({ steps: { [s1 ?? ""]: { status: "completed", interaction_count: 1, visited: true } } }));
    expect(fromSaved[s1 ?? ""]).toBe("completed");
    expect(fromSaved[s4 ?? ""]).toBe("locked");
  });
});

describe("syllabus and export labels", () => {
  it("names a lesson's action from its saved state", () => {
    expect(lessonActionLabel(null)).toBe("Start lesson");
    expect(lessonActionLabel(saved({ status: "not_started" }))).toBe("Start lesson");
    expect(lessonActionLabel(saved({}))).toBe("Resume lesson");
    expect(lessonActionLabel(saved({ mastered: true }))).toBe("Review lesson");
  });

  it("dates the progress file", () => {
    expect(progressFileName(new Date("2026-12-10T08:00:00Z"))).toBe("diversified-progress-2026-12-10.json");
  });
});
