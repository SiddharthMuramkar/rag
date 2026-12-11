"use client";

import { ArrowRight, Award, RotateCcw, Wrench } from "lucide-react";
import { ScoreRing } from "@/components/widgets/charts";
import { cn } from "@/components/workspace/cn";
import type { AssessmentResult } from "@/lib/a2ui/schemas";
import type { LessonUnit } from "@/lib/curriculum/curriculum";

type Props = {
  result: AssessmentResult;
  unit: LessonUnit;
  /** The lesson after a passed test, if there is one. */
  nextLesson: { id: string; title: string; courseTitle: string } | null;
  onContinue: () => void;
  onRemediate: (stepId: string) => void;
  onRetake: () => void;
};

/**
 * Standalone mastery summary banner (suppressed in RagWorkspace whenever LessonAssessmentCard's
 * own ResultPanel is mounted, preventing twin stacked ScoreRing banners).
 */
export function LessonMasteryBanner({
  result,
  unit,
  nextLesson,
  onContinue,
  onRemediate,
  onRetake,
}: Props) {
  const percent = Math.round(result.score * 100);
  const pass = Math.round(result.pass_threshold * 100);
  const stepTitle = (stepId: string) => unit.steps.find((step) => step.id === stepId)?.title ?? stepId;
  const reviewIds = result.remediation_step_ids.filter((id) =>
    unit.steps.some((step) => step.id === id),
  );

  return (
    <section
      aria-label="Mastery result"
      data-mastery={result.passed ? "passed" : "review"}
      className={cn(
        "relative flex flex-col gap-4 overflow-hidden rounded-[14px] border p-4 @md:flex-row @md:items-center",
        result.passed
          ? "border-fin-cash-border bg-fin-cash-bg"
          : "border-fin-debt-border bg-fin-debt-bg",
      )}
    >
      <ScoreRing score={result.score} passThreshold={result.pass_threshold} size={104} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {result.passed ? (
          <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-cash-border bg-[var(--paper)] px-2.5 py-0.5 text-[12px] font-semibold text-fin-cash-ink">
            <Award aria-hidden className="size-3.5" />
            Lesson mastered
          </p>
        ) : (
          <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-fin-debt-border bg-[var(--paper)] px-2.5 py-0.5 text-[12px] font-semibold text-fin-debt-ink">
            <Wrench aria-hidden className="size-3.5" />
            Review before retaking
          </p>
        )}
        <h3 className="font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]">
          {result.passed
            ? `You mastered ${unit.title}: ${result.correct_count} of ${result.total_count} right (${percent}%).`
            : `${result.correct_count} of ${result.total_count} right (${percent}%): the pass mark is ${pass}%.`}
        </h3>
        {!result.passed && result.remediation_summary ? (
          <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">
            {result.remediation_summary}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {result.passed ? (
            nextLesson ? (
              <button
                type="button"
                onClick={onContinue}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--fill)] px-4 text-[13.5px] font-semibold text-[var(--on-fill)] hover:bg-[var(--fill-hover)]"
              >
                Next lesson: {nextLesson.title}
                <ArrowRight aria-hidden className="size-4" />
              </button>
            ) : (
              <p className="text-[13.5px] font-medium text-fin-cash-ink">
                That was the last lesson of the course.
              </p>
            )
          ) : (
            <>
              {reviewIds.map((stepId) => (
                <button
                  key={stepId}
                  type="button"
                  onClick={() => onRemediate(stepId)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--fill)] px-4 text-[13.5px] font-semibold text-[var(--on-fill)] hover:bg-[var(--fill-hover)]"
                >
                  Review concept: {stepTitle(stepId)}
                  <ArrowRight aria-hidden className="size-4" />
                </button>
              ))}
              <button
                type="button"
                onClick={onRetake}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 text-[13.5px] font-medium text-[var(--ink)] hover:border-[var(--ink)]"
              >
                <RotateCcw aria-hidden className="size-3.5" />
                Retake Mastery Test
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
