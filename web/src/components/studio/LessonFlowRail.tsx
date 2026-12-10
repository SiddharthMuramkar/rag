"use client";

import { ArrowRight, Check, GraduationCap, Lock, Play, Target } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import type { LessonProgress, LessonView, StepStatus } from "@/lib/a2ui/schemas";
import type { LessonUnit } from "@/lib/curriculum/curriculum";

/** How a step pill looks for each status (SPEC 7.1): locked, cobalt ring, teal dot, emerald check, amber dot. */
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
  | { kind: "exam"; label: "Start Mastery Test →" }
  | { kind: "retake"; label: "Retake Mastery Test →" }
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
    /** The journey keeps the lesson locked: there is nothing to start from the rail. */
    locked?: boolean;
  },
): RailCta {
  if (options.locked) return null;
  if (!options.started) return { kind: "start", label: "Start Lesson →" };
  if (options.examOpen) return null;
  // Once the test is unlocked it is one click away, also while reviewing a concept after a miss.
  if (options.examUnlocked) {
    return options.attempted
      ? { kind: "retake", label: "Retake Mastery Test →" }
      : { kind: "exam", label: "Start Mastery Test →" };
  }
  const index = unit.steps.findIndex((step) => step.id === options.activeStepId);
  if (index >= 0 && index < unit.steps.length - 1) return { kind: "next", label: "Next Concept →" };
  if (index === unit.steps.length - 1) return { kind: "exam", label: "Start Mastery Test →" };
  return { kind: "resume", label: "Resume Lesson →" };
}

type Props = {
  unit: LessonUnit;
  view: LessonView | null;
  saved: LessonProgress | null;
  /** The concept step on stage; null before the lesson starts or on the exam. */
  activeStepId: string | null;
  objective: string | null;
  examOpen: boolean;
  busy: boolean;
  /**
   * The journey keeps the lesson locked (v2 SPEC 6.3): every pill is off and the call to action is gone, since
   * the studio explains the lock and offers the ways out beside the rail.
   */
  locked?: boolean;
  onSelectStep: (stepId: string) => void;
  onCta: (cta: NonNullable<RailCta>) => void;
  onOpenExam: () => void;
};

/**
 * The lesson's horizontal stepper (SPEC 7.1): every concept step, then the Mastery Test pill, with the current
 * learning objective and the contextual call to action.
 */
export function LessonFlowRail({
  unit,
  view,
  saved,
  activeStepId,
  objective,
  examOpen,
  busy,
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
  const cta = railCta(unit, { started, activeStepId, examUnlocked, attempted, examOpen, locked });
  const activeIndex = unit.steps.findIndex((step) => step.id === activeStepId);

  return (
    <nav
      aria-label="Lesson steps"
      className="shrink-0 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-2.5 lg:px-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ol className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          {unit.steps.map((step, index) => {
            const status = statuses[step.id] ?? "locked";
            const current = step.id === activeStepId && !examOpen;
            const reachable = status !== "locked" || (!started && index === 0);
            return (
              <li key={step.id} className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  data-step-status={status}
                  aria-current={current ? "step" : undefined}
                  aria-label={`Step ${index + 1}: ${step.title} (${current ? "current" : STATUS_LABEL[status]})`}
                  disabled={!reachable || busy || locked}
                  onClick={() => onSelectStep(step.id)}
                  className={cn(
                    "inline-flex h-8 max-w-[240px] items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors duration-[140ms] disabled:cursor-not-allowed",
                    current
                      ? "border-fin-equity bg-fin-equity-bg text-fin-equity-ink ring-2 ring-fin-equity/40"
                      : status === "completed"
                        ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                        : status === "needs_review"
                          ? "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink"
                          : status === "interacted"
                            ? "border-fin-structure-border bg-[var(--paper)] text-[var(--ink)]"
                            : status === "active"
                              ? "border-fin-equity-border bg-[var(--paper)] text-[var(--ink)]"
                              : "border-[var(--rule)] bg-[var(--wash)] text-[var(--muted)]",
                  )}
                >
                  <StepIcon status={status} current={current} />
                  <span className="truncate">
                    {index + 1}. {step.title}
                  </span>
                </button>
                <span aria-hidden className="h-px w-3 bg-[var(--line)]" />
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
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-semibold transition-colors duration-[140ms] disabled:cursor-not-allowed",
                examOpen
                  ? "border-fin-growth bg-fin-growth-bg text-fin-growth-ink ring-2 ring-fin-growth/40"
                  : mastered
                    ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                    : examUnlocked
                      ? "border-fin-growth-border bg-[var(--paper)] text-fin-growth-ink"
                      : "border-[var(--rule)] bg-[var(--wash)] text-[var(--muted)]",
              )}
            >
              {mastered ? (
                <Check aria-hidden className="size-3.5" strokeWidth={2.5} />
              ) : examUnlocked ? (
                <GraduationCap aria-hidden className="size-3.5" />
              ) : (
                <Lock aria-hidden className="size-3.5" />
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
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] bg-[var(--fill)] px-3 text-[13px] font-semibold text-[var(--on-fill)] transition-opacity duration-[140ms] hover:opacity-90 disabled:opacity-50"
          >
            {cta.kind === "start" || cta.kind === "resume" ? (
              <Play aria-hidden className="size-3.5 fill-current" />
            ) : null}
            <span>{cta.label.replace(" →", "")}</span>
            <ArrowRight aria-hidden className="size-3.5" />
          </button>
        ) : null}
      </div>

      {objective && !examOpen ? (
        <p
          data-testid="lesson-objective"
          className="mt-2 flex items-start gap-2 rounded-[8px] border border-fin-equity-border/60 bg-fin-equity-bg px-3 py-1.5 text-[13px] leading-snug text-[var(--ink)]"
        >
          <Target aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fin-equity-ink" />
          <span>
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-fin-equity-ink">
              {activeIndex >= 0 ? `Step ${activeIndex + 1} of ${unit.steps.length} objective` : "Objective"}
            </span>{" "}
            {objective}
          </span>
        </p>
      ) : null}
    </nav>
  );
}

function StepIcon({ status, current }: { status: StepStatus; current: boolean }) {
  if (status === "completed") return <Check aria-hidden className="size-3.5" strokeWidth={2.5} />;
  if (status === "locked") return <Lock aria-hidden className="size-3" />;
  const color =
    status === "needs_review"
      ? "bg-fin-debt"
      : status === "interacted"
        ? "bg-fin-structure"
        : current
          ? "bg-fin-equity"
          : "bg-fin-equity-border";
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", color)} />;
}
