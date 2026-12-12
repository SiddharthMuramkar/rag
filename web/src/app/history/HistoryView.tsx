"use client";

import { useEffect, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { fetchCourseHistory, HISTORY_PAGE_SIZE, type CourseHistory } from "@/lib/course/api";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";

type HistoryState = { status: "loading" } | { status: "error" } | { status: "ready"; data: CourseHistory };

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const percentFormat = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });

function HistoryResults({
  userId, offset, onPage, onRetry,
}: {
  userId: string;
  offset: number;
  onPage: (offset: number) => void;
  onRetry: () => void;
}) {
  const [state, setState] = useState<HistoryState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    void fetchCourseHistory(userId, offset, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: "ready", data });
      },
      () => {
        if (!controller.signal.aborted) setState({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [userId, offset]);

  if (state.status === "loading") {
    return <p role="status" className="mt-6 text-[var(--muted)]">Loading history…</p>;
  }
  if (state.status === "error") {
    return (
      <div className="mt-6 flex flex-wrap items-center gap-3 pb-[var(--safe-bottom)]">
        <p role="alert">History could not be loaded.</p>
        <button
          className="lg-btn-glass min-h-[44px] px-4 py-2 text-sm sm:min-h-0 sm:px-3"
          type="button"
          onClick={onRetry}
        >
          Try again
        </button>
      </div>
    );
  }
  const { lessons, attempts, next_offset: nextOffset } = state.data;
  return (
    <div className="mt-7 space-y-5 pb-[var(--safe-bottom)]">
      <section aria-labelledby="history-lessons" className="rex-pane p-5 sm:p-7">
        <h2 id="history-lessons" className="font-display text-xl font-semibold">Lessons</h2>
        {lessons.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Your progress will appear here after you start a lesson.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {lessons.map((lesson) => (
              <li key={lesson.lesson_id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{lesson.title}</p>
                  <p className="text-sm text-[var(--muted)]">
                    {lesson.mastered ? "Mastered" : lesson.finished ? "Finished" : lesson.started ? "Started" : "Not started"}
                  </p>
                </div>
                <p className="flex flex-wrap gap-x-3 text-sm tabular-nums text-[var(--muted)]">
                  <span>{lesson.attempts} {lesson.attempts === 1 ? "attempt" : "attempts"}</span>
                  {lesson.attempts > 0 && <span>Best {percentFormat.format(lesson.best_score)}</span>}
                  {lesson.last_score !== null && <span>Last {percentFormat.format(lesson.last_score)}</span>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="history-attempts" className="rex-pane p-5 sm:p-7">
        <h2 id="history-attempts" className="font-display text-xl font-semibold">Test attempts</h2>
        {attempts.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            {offset === 0 ? "Your results will appear here after you submit a test." : "There are no results on this page."}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {attempts.map((attempt) => (
              <li key={attempt.assessment_id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{attempt.title}</p>
                  <time dateTime={attempt.submitted_at} className="text-sm text-[var(--muted)]">
                    {dateFormat.format(new Date(attempt.submitted_at))}
                  </time>
                </div>
                <p className="flex flex-wrap gap-x-3 text-sm tabular-nums text-[var(--muted)]">
                  {attempt.score !== null && (
                    <span>{attempt.max_score === null ? attempt.score : `${attempt.score} / ${attempt.max_score}`}</span>
                  )}
                  {attempt.passed !== null && <span>{attempt.passed ? "Passed" : "Needs review"}</span>}
                </p>
              </li>
            ))}
          </ul>
        )}
        {(offset > 0 || nextOffset !== null) && (
          <nav aria-label="Test attempt pages" className="mt-4 flex flex-wrap gap-2">
            {offset > 0 && (
              <button
                type="button"
                className="lg-btn-glass min-h-[44px] px-4 py-2 text-sm sm:min-h-0 sm:px-3"
                onClick={() => onPage(Math.max(0, offset - HISTORY_PAGE_SIZE))}
              >
                Newer attempts
              </button>
            )}
            {nextOffset !== null && (
              <button
                type="button"
                className="lg-btn-glass min-h-[44px] px-4 py-2 text-sm sm:min-h-0 sm:px-3"
                onClick={() => onPage(nextOffset)}
              >
                Older attempts
              </button>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}

function SignedInHistory({ userId }: { userId: string }) {
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  return (
    <HistoryResults
      key={`${offset}:${retry}`}
      userId={userId}
      offset={offset}
      onPage={setOffset}
      onRetry={() => setRetry((previous) => previous + 1)}
    />
  );
}

export function HistoryView() {
  const { loading, user } = useDiversifiedAuth();
  const { progressSessionOpen } = useCourseProgress();
  if (loading) return <p role="status" className="mt-6 text-[var(--muted)]">Loading history…</p>;
  if (!user || !progressSessionOpen) {
    return (
      <div className="mt-6 space-y-3 pb-[var(--safe-bottom)]">
        <p className="text-[var(--muted)]">Sign in to see your lessons and test attempts.</p>
        <a
          href="/login?returnTo=%2Fhistory"
          className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 py-2 text-sm sm:min-h-0 sm:px-3"
        >
          Sign in
        </a>
      </div>
    );
  }
  return <SignedInHistory key={user.id} userId={user.id} />;
}
