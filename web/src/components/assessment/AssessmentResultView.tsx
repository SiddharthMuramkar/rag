"use client";

// Result of a short test, in plain words: passed or not yet, what to review
// (links into the lesson), and a tick or cross per skill. No scores, no IDs.

import Link from "next/link";
import type { AssessmentResultView as ResultData } from "@/generated/api";
import { COURSE_OUTLINE } from "@/generated/courseOutline";
import { RESULT_COPY } from "@/copy/assessment";
import { cn } from "@/lib/cn";
import { buildReviewLinks, lessonHref } from "./reviewLinks";

export interface AssessmentResultViewProps {
  result: ResultData;
  retaking: boolean;
  onRetake: () => void;
}

const PRIMARY =
  "inline-flex h-12 items-center justify-center rounded-full bg-[var(--ink)] px-6 text-[16px] font-medium text-[var(--paper)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";
const SECONDARY =
  "inline-flex h-12 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--paper)] px-6 text-[16px] font-medium text-[var(--ink)] hover:border-[var(--blue)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]";

function resolveLessonTitle(sessionId: string): string | null {
  for (const track of COURSE_OUTLINE) {
    const lesson = track.lessons.find((entry) => entry.id === sessionId);
    if (lesson) return lesson.title;
  }
  return null;
}

export function AssessmentResultView({ result, retaking, onRetake }: AssessmentResultViewProps) {
  const reviews = result.passed ? [] : buildReviewLinks(result);
  const nextTitle = result.next_session_id
    ? (result.next_session_title?.trim() || resolveLessonTitle(result.next_session_id))
    : null;

  return (
    <div data-testid="test-result" className="space-y-8">
      <section aria-labelledby="result-heading" className="space-y-3">
        <h2 id="result-heading" className="font-display text-[30px] font-semibold tracking-tight text-[var(--ink)]">
          {result.passed ? RESULT_COPY.passed : RESULT_COPY.notYet}
        </h2>
        {result.passed ? (
          <p className="text-[17px] leading-[1.6] text-[var(--ink-2)]">{RESULT_COPY.passedBody}</p>
        ) : null}
        {result.passed && result.next_session_id ? (
          <p className="text-[17px] text-[var(--ink-2)]">
            {RESULT_COPY.nextLessonOpen}{" "}
            <Link href={lessonHref(result.next_session_id)} className="font-medium text-[var(--blue)] underline">
              {nextTitle ? (
                <>
                  {RESULT_COPY.nextLessonPrefix}
                  <span data-course-content>{nextTitle}</span>
                </>
              ) : (
                RESULT_COPY.nextLessonPrefix.replace(/:\s*$/, "")
              )}
            </Link>
          </p>
        ) : null}
      </section>

      {reviews.length > 0 ? (
        <ul aria-labelledby="result-heading" className="space-y-3">
          {reviews.map((review) => (
            <li
              key={review.key}
              className="space-y-2 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-5"
            >
              <p data-course-content className="text-[16px] leading-[1.55] text-[var(--ink)]">
                {review.summary}
              </p>
              <Link href={review.href} className="inline-flex min-h-11 items-center font-medium text-[var(--blue)] underline">
                {review.toStep ? RESULT_COPY.reviewStep : RESULT_COPY.reviewLesson}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {result.objective_outcomes.length > 0 ? (
        <section aria-labelledby="skills-heading" className="space-y-3">
          <h3 id="skills-heading" className="text-[19px] font-semibold text-[var(--ink)]">
            {RESULT_COPY.skillsChecked}
          </h3>
          <ul className="space-y-2">
            {result.objective_outcomes.map((outcome) => (
              <li key={outcome.objective_id} className="flex items-start gap-3 text-[16px] leading-[1.55]">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[14px] font-bold",
                    outcome.passed
                      ? "bg-[var(--blue)]/12 text-[var(--blue)]"
                      : "bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]",
                  )}
                >
                  {outcome.passed ? "✓" : "✗"}
                </span>
                <span className="sr-only">
                  {outcome.passed ? RESULT_COPY.skillPassed : RESULT_COPY.skillNotYet}:{" "}
                </span>
                <span data-course-content className="text-[var(--ink)]">
                  {outcome.statement}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {result.passed ? null : (
          <button type="button" disabled={retaking} onClick={onRetake} className={PRIMARY}>
            {retaking ? RESULT_COPY.retaking : RESULT_COPY.retake}
          </button>
        )}
        <Link href="/learn" className={result.passed ? PRIMARY : SECONDARY}>
          {RESULT_COPY.backToLessons}
        </Link>
      </div>
    </div>
  );
}
