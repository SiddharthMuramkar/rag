"use client";

// Presentational Liquid Glass lists for /history. Titles are course text (data-course-content).

import { useId } from "react";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { HISTORY_COPY } from "@/copy/glass/progress";
import { HISTORY } from "@/copy/history";
import type { LegacyAttempt, LegacyLesson } from "@/generated/api";
import { plainTitle } from "@/lib/links";

const CARD_CLASS = "lg-glass-card rounded-[18px] p-4 sm:px-5 sm:py-4";
const HEADING_CLASS = "font-display text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]";
const LIST_CLASS = "mt-1.5 divide-y divide-[var(--glass-divider-color)]";
const ROW_CLASS = "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-1.5 last:pb-0";

export function HistoryLessons({ lessons }: { lessons: readonly LegacyLesson[] }) {
  const headingId = useId();
  if (lessons.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className={CARD_CLASS}>
      <h2 id={headingId} className={HEADING_CLASS}>
        {HISTORY.lessons}
      </h2>
      <ul className={LIST_CLASS}>
        {lessons.map((lesson) => (
          <li key={lesson.lesson_id} className={ROW_CLASS}>
            <p
              data-course-content=""
              className="min-w-0 text-[15px] font-medium text-[var(--ink)]"
            >
              {plainTitle(lesson.title)}
            </p>
            <p className="text-[13.5px] leading-snug text-[var(--ink-2)]">
              {HISTORY.lesson(lesson)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface HistoryAttemptsProps {
  attempts: readonly LegacyAttempt[];
  onOlder: (() => void) | null;
  loadingOlder?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function HistoryAttempts({
  attempts,
  onOlder,
  loadingOlder = false,
  error = null,
  onRetry,
}: HistoryAttemptsProps) {
  const headingId = useId();
  if (attempts.length === 0 && !onOlder && !error) return null;

  return (
    <section aria-labelledby={headingId} className={CARD_CLASS}>
      <h2 id={headingId} className={HEADING_CLASS}>
        {HISTORY.tests}
      </h2>
      {attempts.length > 0 ? (
        <ul className={LIST_CLASS}>
          {attempts.map((attempt) => {
            const summary = HISTORY.test(attempt);
            return (
              <li key={attempt.assessment_id} className={ROW_CLASS}>
                <p
                  data-course-content=""
                  className="min-w-0 text-[15px] font-medium text-[var(--ink)]"
                >
                  {attempt.title}
                </p>
                <p className="flex flex-wrap items-baseline gap-x-2 text-[13.5px] leading-snug text-[var(--ink-2)]">
                  {summary ? <span>{summary}</span> : null}
                  {" "}
                  <time dateTime={attempt.submitted_at} className="text-[var(--muted)]">
                    {HISTORY.taken(attempt.submitted_at)}
                  </time>
                </p>
              </li>
            );
          })}
        </ul>
      ) : null}

      {error ? (
        <ErrorBanner
          title={HISTORY_COPY.errorTitle}
          message={error}
          onRetry={onRetry}
          retryLabel={HISTORY.tryAgain}
          className="mt-4"
        />
      ) : onOlder ? (
        <div className="mt-3">
          <button
            type="button"
            className="lg-btn-glass h-11 px-4 text-[14px] font-medium"
            disabled={loadingOlder}
            aria-busy={loadingOlder || undefined}
            onClick={onOlder}
          >
            {HISTORY.older}
          </button>
        </div>
      ) : null}
    </section>
  );
}
