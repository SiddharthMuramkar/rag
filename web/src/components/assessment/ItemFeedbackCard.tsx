"use client";

import Link from "next/link";
import { ArrowRight, CircleCheck, CircleX, Loader2 } from "lucide-react";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import { RESULT_COPY, TEST_COPY } from "@/copy/assessment";
import type { ReviewHandoffView } from "@/generated/api";
import type { ItemGrade } from "@/generated/domain";
import { cn } from "@/lib/cn";
import { reviewHandoffHref } from "./reviewLinks";

function stripRubricPoints(text: string): string {
  return text.replace(/\s*\(\d+\s*\/\s*\d+(?:\s*(?:pts?|points?))?\)/gi, "").trim();
}

function criterionNotes(grade: ItemGrade): string[] {
  const main = stripRubricPoints(grade.justification);
  const notes: string[] = [];
  for (const criterion of grade.criterion_scores) {
    const text = stripRubricPoints(criterion.justification);
    if (text && text !== main && !notes.includes(text)) notes.push(text);
  }
  return notes;
}

export interface ItemFeedbackCardProps {
  grade: ItemGrade;
  number: number;
  prompt?: string;
  handoff?: ReviewHandoffView;
  reviewing?: boolean;
  onStartReview?: (handoff: ReviewHandoffView) => void | Promise<void>;
}

const HANDOFF_BTN =
  "lg-btn-glass inline-flex h-9 shrink-0 items-center justify-center gap-1.5 px-3.5 text-[13px] font-medium text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-60";

export function ItemFeedbackCard({
  grade,
  number,
  prompt,
  handoff,
  reviewing = false,
  onStartReview,
}: ItemFeedbackCardProps) {
  const notes = criterionNotes(grade);
  const summary = stripRubricPoints(grade.justification);
  const tone = grade.correct
    ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
    : "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink";

  return (
    <li className="fin-metric-tile flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="fin-pill-glass border-[var(--glass-border)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--muted)]">
            Question {number}
          </span>
          {grade.role === "interleaved_review" ? (
            <span className="fin-pill-glass border-fin-debt-border bg-fin-debt-bg px-2.5 py-0.5 text-[11.5px] font-medium text-fin-debt-ink">
              {TEST_COPY.fromEarlierLesson}
            </span>
          ) : null}
        </div>
        <span
          className={cn(
            "fin-pill-glass inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[12px] font-semibold",
            tone,
          )}
        >
          {grade.correct ? (
            <CircleCheck aria-hidden="true" className="size-3.5 shrink-0" />
          ) : (
            <CircleX aria-hidden="true" className="size-3.5 shrink-0" />
          )}
          {grade.correct ? "Correct" : "Not quite"}
        </span>
      </div>

      {prompt ? (
        <div data-course-content="">
          <MarkdownAnswer
            text={prompt}
            size="sm"
            className="text-[14.5px] font-medium leading-snug text-[var(--ink)] [&_table]:font-normal"
          />
        </div>
      ) : null}

      {summary || notes.length > 0 ? (
        <div
          data-feedback={grade.correct ? "correct" : "missed"}
          className={cn(
            "rounded-[10px] border px-3.5 py-2.5",
            grade.correct
              ? "border-fin-cash-border bg-fin-cash-bg"
              : "border-fin-risk-border bg-fin-risk-bg",
          )}
        >
          {summary ? (
            <div data-course-content="">
              <MarkdownAnswer text={summary} size="sm" />
            </div>
          ) : null}
          {notes.length > 0 ? (
            <ul className="mt-2 space-y-1 border-t border-[var(--line)] pt-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
              {notes.map((note, idx) => (
                <li key={idx} data-course-content="">
                  <MarkdownAnswer text={note} size="sm" />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {!grade.correct && handoff ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
          <p className="text-[13px] leading-snug text-[var(--muted)]">
            {handoff.is_earlier_lesson ? (
              <>
                {RESULT_COPY.earlierLessonReviewPrefix}
                <span data-course-content="">{handoff.target_session_title}</span>
              </>
            ) : (
              <span data-course-content="">{handoff.concept_title}</span>
            )}
          </p>
          {onStartReview ? (
            <button
              type="button"
              disabled={reviewing}
              onClick={() => void onStartReview(handoff)}
              className={HANDOFF_BTN}
            >
              {reviewing ? (
                <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin" />
              ) : null}
              {reviewing ? RESULT_COPY.openingTutor : RESULT_COPY.reviewWithTutor}
              {reviewing ? null : <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />}
            </button>
          ) : (
            <Link href={reviewHandoffHref(handoff)} className={HANDOFF_BTN}>
              {RESULT_COPY.reviewWithTutor}
              <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
            </Link>
          )}
        </div>
      ) : null}
    </li>
  );
}
