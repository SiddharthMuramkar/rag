"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Loader2 } from "lucide-react";
import { RESULT_COPY } from "@/copy/assessment";
import type { ReviewHandoffView } from "@/generated/api";
import { reviewHandoffHref, stripRubricPoints, type ReviewLink } from "./reviewLinks";

export interface ReviewHandoffListProps {
  passed: boolean;
  handoffs: readonly ReviewHandoffView[];
  legacyReviews: readonly ReviewLink[];
  reviewingItemId?: string | null;
  onStartReview?: (handoff: ReviewHandoffView) => void | Promise<void>;
}

const BTN_REVIEW =
  "lg-btn-glass inline-flex h-9 shrink-0 items-center justify-center gap-1.5 px-3.5 text-[13px] font-medium text-[var(--blue)] disabled:cursor-not-allowed disabled:opacity-60";

export function ReviewHandoffList({
  passed,
  handoffs,
  legacyReviews,
  reviewingItemId = null,
  onStartReview,
}: ReviewHandoffListProps) {
  return (
    <>
      {handoffs.length > 0 ? (
        <ul
          aria-label={passed ? RESULT_COPY.optionalReviewHeading : RESULT_COPY.reviewListLabel}
          className="space-y-3"
        >
          {handoffs.map((handoff) => {
            const busy = reviewingItemId === handoff.item_id;
            return (
              <li
                key={`${handoff.target_session_id}:${handoff.concept_id}`}
                className="fin-metric-tile flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fin-debt-ink" />
                  <div className="min-w-0 space-y-1">
                    {handoff.is_earlier_lesson ? (
                      <p className="text-[12.5px] font-medium text-fin-debt-ink">
                        {RESULT_COPY.earlierLessonReviewPrefix}
                        <span data-course-content="">{handoff.target_session_title}</span>
                      </p>
                    ) : null}
                    <p data-course-content="" className="text-[14.5px] leading-[1.55] text-[var(--ink)]">
                      {stripRubricPoints(handoff.summary)}
                    </p>
                  </div>
                </div>
                {onStartReview ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onStartReview(handoff)}
                    className={BTN_REVIEW}
                  >
                    {busy ? <Loader2 aria-hidden="true" className="size-3.5 shrink-0 animate-spin" /> : null}
                    {busy ? RESULT_COPY.openingTutor : RESULT_COPY.reviewWithTutor}
                    {busy ? null : <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />}
                  </button>
                ) : (
                  <Link href={reviewHandoffHref(handoff)} className={BTN_REVIEW}>
                    {RESULT_COPY.reviewWithTutor}
                    <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {legacyReviews.length > 0 ? (
        <ul aria-label={RESULT_COPY.reviewListLabel} className="space-y-3">
          {legacyReviews.map((review) => (
            <li
              key={review.key}
              className="fin-metric-tile flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fin-debt-ink" />
                <p data-course-content="" className="text-[14.5px] leading-[1.55] text-[var(--ink)]">
                  {review.summary}
                </p>
              </div>
              <Link href={review.href} className={BTN_REVIEW}>
                {review.toStep ? RESULT_COPY.reviewStep : RESULT_COPY.reviewLesson}
                <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
