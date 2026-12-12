import type { LessonProgress, LessonView, StepStatus } from "@/lib/a2ui/schemas";
import type { LessonStepPreview, LessonUnit } from "@/lib/curriculum/curriculum";

export type { StepStatus };
export type StepState = StepStatus;

/** Plain-English status label for each concept step pill. */
export const STATUS_LABEL: Readonly<Record<StepStatus, string>> = {
  locked: "locked",
  active: "in progress",
  interacted: "explored",
  completed: "completed",
  needs_review: "needs review",
};

export type LessonCta =
  | { kind: "start"; label: "Start Lesson →" }
  | { kind: "resume"; label: "Resume Lesson →" }
  | { kind: "next"; label: "Next Concept →" }
  | { kind: "exam"; label: "Take Mastery Test →" }
  | { kind: "retake"; label: "Retake Mastery Test →" }
  | { kind: "next_lesson"; label: "Next Lesson →" }
  | null;

export type RailCta = LessonCta;

export type RailCtaOptions = {
  started: boolean;
  activeStepId: string | null;
  examUnlocked: boolean;
  /** The learner has taken the test before (a pass or a review). */
  attempted: boolean;
  examOpen: boolean;
  /** The lesson is already mastered and a next lesson exists. */
  mastered?: boolean;
  hasNextLesson?: boolean;
  /** The journey keeps the lesson locked: there is nothing to start from the rail. */
  locked?: boolean;
};

export type LessonCtaOptions = RailCtaOptions;

/** The status of each concept step: the latest lesson view, else the saved progress, else locked. */
export function stepStatuses(
  unit: LessonUnit,
  view: LessonView | null,
  saved: LessonProgress | null,
): Record<string, StepStatus> {
  const out: Record<string, StepStatus> = {};
  for (const step of unit.steps) {
    out[step.id] = view?.step_statuses[step.id] ?? saved?.steps[step.id]?.status ?? "locked";
  }
  return out;
}

/** The right-hand call to action for where the learner is in the lesson. */
export function railCta(unit: LessonUnit, options: RailCtaOptions): LessonCta {
  if (options.locked) return null;
  if (!options.started) return { kind: "start", label: "Start Lesson →" };
  if (options.examOpen) return null;
  if (options.mastered && options.hasNextLesson) {
    return { kind: "next_lesson", label: "Next Lesson →" };
  }
  if (options.examUnlocked) {
    return options.attempted
      ? { kind: "retake", label: "Retake Mastery Test →" }
      : { kind: "exam", label: "Take Mastery Test →" };
  }
  const index = unit.steps.findIndex((step) => step.id === options.activeStepId);
  if (index >= 0 && index < unit.steps.length - 1) return { kind: "next", label: "Next Concept →" };
  if (index === unit.steps.length - 1) return { kind: "exam", label: "Take Mastery Test →" };
  return { kind: "resume", label: "Resume Lesson →" };
}

/** The concept step immediately following `activeStepId`, or null when none exists. */
export function nextConceptStep(
  unit: LessonUnit,
  activeStepId: string | null,
): LessonStepPreview | null {
  if (!activeStepId) return null;
  const index = unit.steps.findIndex((step) => step.id === activeStepId);
  if (index < 0 || index + 1 >= unit.steps.length) return null;
  return unit.steps[index + 1] ?? null;
}

/** Warm human-tutor progression copy for the in-flow conversational button at the end of a tutor reply. */
export function conversationalCtaLabel(
  unit: LessonUnit,
  cta: NonNullable<LessonCta>,
  activeStepId: string | null,
): string {
  switch (cta.kind) {
    case "start":
      return "Start this lesson";
    case "resume":
      return "Resume lesson";
    case "next": {
      const nextStep = nextConceptStep(unit, activeStepId);
      return nextStep ? `Continue to: ${nextStep.title}` : "Continue to next concept";
    }
    case "exam":
      return "Take Mastery Test";
    case "retake":
      return "Retake Mastery Test";
    case "next_lesson":
      return "Next Lesson";
  }
}
