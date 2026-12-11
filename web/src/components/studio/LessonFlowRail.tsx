"use client";

import { ArrowRight, Check, GraduationCap, Lock, Play } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import type { LessonProgress, LessonView, StepStatus } from "@/lib/a2ui/schemas";
import type { LessonUnit } from "@/lib/curriculum/curriculum";

/** Plain-English status label for each concept step pill. */
const STATUS_LABEL: Record<StepStatus, string> = {
  locked: "locked",
  active: "in progress",
  interacted: "explored",
  completed: "completed",
  needs_review: "needs review",
};

export type RailCta =
  | { kind: "start"; label: "Start Lesson →" }
  | { kind: "resume"; label: "Resume Lesson →" }
  | { kind: "next"; label: "Next Concept →" }
  | { kind: "exam"; label: "Take Mastery Test →" }
  | { kind: "retake"; label: "Retake Mastery Test →" }
  | { kind: "next_lesson"; label: "Next Lesson →" }
  | null;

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
export function railCta(
  unit: LessonUnit,
  options: {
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
  },
): RailCta {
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

type Props = {
  unit: LessonUnit;
  view: LessonView | null;
  saved: LessonProgress | null;
  /** The concept step on stage; null before the lesson starts or on the exam. */
  activeStepId: string | null;
  /** Exposed as a native tooltip on the active step pill (no permanent callout bar). */
  objective: string | null;
  examOpen: boolean;
  busy: boolean;
  hasNextLesson?: boolean;
  /** The journey keeps the lesson locked: every pill is disabled and the CTA is hidden. */
  locked?: boolean;
  onSelectStep: (stepId: string) => void;
  onCta: (cta: NonNullable<RailCta>) => void;
  onOpenExam: () => void;
};

/**
 * Compact single 36px Liquid Glass step pill row:
 * Numbered concept pills + Mastery Test pill on the left, one primary CTA on the right.
 */
export function LessonFlowRail({
  unit,
  view,
  saved,
  activeStepId,
  objective,
  examOpen,
  busy,
  hasNextLesson = false,
  locked = false,
  onSelectStep,
  onCta,
  onOpenExam,
}: Props) {
  const statuses = stepStatuses(unit, view, saved);
  const started = Boolean(view) || (saved !== null && saved.status !== "not_started");
  const examUnlocked = view?.exam_unlocked ?? saved?.exam_unlocked ?? false;
  const mastered = saved?.mastered ?? false;
  const attempted = (saved?.attempts ?? 0) > 0;
  const cta = railCta(unit, {
    started,
    activeStepId,
    examUnlocked,
    attempted,
    examOpen,
    mastered,
    hasNextLesson,
    locked,
  });

  return (
    <nav
      aria-label="Lesson steps"
      className="flex min-h-[36px] shrink-0 items-center gap-2.5 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 lg:px-4"
    >
      <ol className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        {unit.steps.map((step, index) => {
          const status = statuses[step.id] ?? "locked";
          const current = step.id === activeStepId && !examOpen;
          const reachable = status !== "locked" || (!started && index === 0);
          const tooltip = current && objective ? `${step.title} — ${objective}` : step.title;
          return (
            <li key={step.id} className="flex shrink-0 items-center">
              <button
                type="button"
                data-step-status={status}
                aria-current={current ? "step" : undefined}
                aria-label={`Step ${index + 1}: ${step.title} (${current ? "current" : STATUS_LABEL[status]})`}
                title={tooltip}
                disabled={!reachable || busy || locked}
                onClick={() => onSelectStep(step.id)}
                className={cn(
                  "lg-glass-pill inline-flex h-7 max-w-[210px] items-center gap-1.5 px-2.5 text-[12px] font-medium transition-[background-color,color,box-shadow,transform] duration-150 enabled:cursor-pointer enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:enabled:active:scale-100",
                  current
                    ? "bg-fin-equity-bg text-fin-equity-ink ring-1 ring-fin-equity"
                    : status === "completed"
                      ? "bg-fin-cash-bg text-fin-cash-ink ring-1 ring-fin-cash-border"
                      : status === "needs_review"
                        ? "bg-fin-debt-bg text-fin-debt-ink ring-1 ring-fin-debt-border"
                        : status === "interacted" || status === "active"
                          ? "text-[var(--ink)] hover:text-[var(--ink)]"
                          : "text-[var(--muted)]",
                )}
              >
                <StepIcon status={status} current={current} />
                <span className="truncate">
                  {index + 1}. {step.title}
                </span>
              </button>
            </li>
          );
        })}

        <li className="flex shrink-0 items-center">
          <button
            type="button"
            data-step-status={mastered ? "completed" : examUnlocked ? "active" : "locked"}
            aria-current={examOpen ? "step" : undefined}
            aria-label={`Mastery Test (${mastered ? "mastered" : examUnlocked ? "unlocked" : "locked"})`}
            disabled={!examUnlocked || busy || locked}
            onClick={onOpenExam}
            className={cn(
              "lg-glass-pill inline-flex h-7 items-center gap-1.5 px-2.5 text-[12px] font-semibold transition-[background-color,color,box-shadow,transform] duration-150 enabled:cursor-pointer enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:enabled:active:scale-100",
              examOpen
                ? "bg-fin-growth-bg text-fin-growth-ink ring-1 ring-fin-growth"
                : mastered
                  ? "bg-fin-cash-bg text-fin-cash-ink ring-1 ring-fin-cash-border"
                  : examUnlocked
                    ? "text-fin-growth-ink ring-1 ring-fin-growth-border"
                    : "text-[var(--muted)]",
            )}
          >
            {mastered ? (
              <Check aria-hidden className="size-3" strokeWidth={2.5} />
            ) : examUnlocked ? (
              <GraduationCap aria-hidden className="size-3.5" />
            ) : (
              <Lock aria-hidden className="size-3" />
            )}
            <span>Mastery Test</span>
          </button>
        </li>
      </ol>

      {cta ? (
        <button
          type="button"
          data-cta={cta.kind}
          disabled={busy}
          onClick={() => onCta(cta)}
          className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--fill)] px-3 text-[12.5px] font-medium tracking-[-0.01em] text-[var(--on-fill)] shadow-[0_1px_2px_rgba(24,29,22,0.12)] transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--fill-hover)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          {cta.kind === "start" || cta.kind === "resume" ? (
            <Play aria-hidden className="size-3 fill-current" />
          ) : null}
          <span>{cta.label.replace(" →", "")}</span>
          <ArrowRight aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </nav>
  );
}

function StepIcon({ status, current }: { status: StepStatus; current: boolean }) {
  if (status === "completed") return <Check aria-hidden className="size-3" strokeWidth={2.5} />;
  if (status === "locked") return <Lock aria-hidden className="size-2.5" />;
  const color =
    status === "needs_review"
      ? "bg-fin-debt"
      : status === "interacted"
        ? "bg-fin-structure"
        : current
          ? "bg-fin-equity"
          : "bg-fin-equity-border";
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", color)} />;
}
