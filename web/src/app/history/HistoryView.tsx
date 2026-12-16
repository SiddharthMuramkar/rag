"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { useDiversifiedAuth } from "@/components/auth/authContext";

const PAGE_SIZE = 20;
const ENDPOINT = "/api/bff/api/course/history";
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const percentFormat = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const historySchema = z.object({
  lessons: z.array(z.object({
    lesson_id: z.string(),
    title: z.string(),
    started: z.boolean(),
    finished: z.boolean(),
    mastered: z.boolean(),
    attempts: z.number().int().nonnegative(),
    best_score: z.number(),
    last_score: z.number().nullable(),
  })),
  attempts: z.array(z.object({
    lesson_id: z.string(),
    title: z.string(),
    assessment_id: z.string(),
    submitted_at: z.string().datetime({ offset: true }),
    score: z.number().nullable(),
    max_score: z.number().nullable(),
    passed: z.boolean().nullable(),
  })),
  next_offset: z.number().int().nonnegative().nullable(),
});

type History = z.infer<typeof historySchema>;
type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "signed-out" }
  | { status: "ready"; data: History };

function SignIn() {
  return (
    <div className="mt-6 space-y-3">
      <p className="text-[var(--muted)]">Sign in to see your lessons and test attempts.</p>
      <Link className="lg-btn-glass inline-flex px-3 py-2 text-sm" href="/login?returnTo=%2Fhistory">
        Sign in
      </Link>
    </div>
  );
}

function HistoryResults({
  offset, onPage, onRetry,
}: {
  offset: number;
  onPage: (offset: number) => void;
  onRetry: () => void;
}) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
        const response = await fetch(`${ENDPOINT}?${params}`, {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (response.status === 401) {
          if (!controller.signal.aborted) setState({ status: "signed-out" });
          return;
        }
        if (!response.ok) throw new Error("History request failed.");
        const data = historySchema.parse(await response.json());
        if (!controller.signal.aborted) setState({ status: "ready", data });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void load();
    return () => controller.abort();
  }, [offset]);

  if (state.status === "signed-out") return <SignIn />;
  if (state.status === "loading") {
    return <p role="status" className="mt-6 text-[var(--muted)]">Loading history…</p>;
  }
  if (state.status === "error") {
    return (
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <p role="alert">History could not be loaded.</p>
        <button className="lg-btn-glass px-3 py-2 text-sm" type="button" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  const { lessons, attempts, next_offset: nextOffset } = state.data;

  return (
    <div className="mt-7 space-y-5">
      <p className="text-sm text-[var(--muted)]">
        These results are from the previous course. Track your progress in the current course on the{" "}
        <Link className="underline" href="/map">Concept Map</Link>.
      </p>
      <section aria-labelledby="history-lessons" className="rex-pane p-5 sm:p-7">
        <h2 id="history-lessons" className="font-display text-xl font-semibold">Lessons</h2>
        {lessons.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">No lessons from the previous course.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {lessons.map((lesson) => (
              <li key={lesson.lesson_id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <div>
                  <p className="font-medium">{lesson.title}</p>
                  <p className="text-sm text-[var(--muted)]">
                    {lesson.mastered ? "Mastered" : lesson.finished ? "Finished" : lesson.started ? "Started" : "Not started"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-x-3 text-sm text-[var(--muted)]">
                  <span>{lesson.attempts} {lesson.attempts === 1 ? "attempt" : "attempts"}</span>
                  {lesson.attempts > 0 && <span>Best {percentFormat.format(lesson.best_score)}</span>}
                  {lesson.last_score !== null && <span>Last {percentFormat.format(lesson.last_score)}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="history-attempts" className="rex-pane p-5 sm:p-7">
        <h2 id="history-attempts" className="font-display text-xl font-semibold">Test attempts</h2>
        {attempts.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            {offset === 0 ? "No test attempts from the previous course." : "There are no results on this page."}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {attempts.map((attempt) => (
              <li key={attempt.assessment_id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                <div>
                  <p className="font-medium">{attempt.title}</p>
                  <time dateTime={attempt.submitted_at} className="text-sm text-[var(--muted)]">
                    {dateFormat.format(new Date(attempt.submitted_at))}
                  </time>
                </div>
                <div className="flex flex-wrap gap-x-3 text-sm text-[var(--muted)]">
                  {attempt.score !== null && (
                    <span>{attempt.max_score === null ? attempt.score : `${attempt.score} / ${attempt.max_score}`}</span>
                  )}
                  {attempt.passed !== null && <span>{attempt.passed ? "Passed" : "Needs review"}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {(offset > 0 || nextOffset !== null) && (
          <nav aria-label="Test attempt pages" className="mt-4 flex gap-2">
            {offset > 0 && (
              <button type="button" className="lg-btn-glass px-3 py-2 text-sm" onClick={() => onPage(Math.max(0, offset - PAGE_SIZE))}>
                Newer attempts
              </button>
            )}
            {nextOffset !== null && (
              <button type="button" className="lg-btn-glass px-3 py-2 text-sm" onClick={() => onPage(nextOffset)}>
                Older attempts
              </button>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}

function SignedInHistory() {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const reload = () => setRevision((current) => current + 1);
    const reloadOnRestore = (event: PageTransitionEvent) => {
      if (event.persisted) reload();
    };
    window.addEventListener("focus", reload);
    window.addEventListener("pageshow", reloadOnRestore);
    return () => {
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", reloadOnRestore);
    };
  }, []);

  return (
    <HistoryResults
      key={`${offset}:${revision}`}
      offset={offset}
      onPage={setOffset}
      onRetry={() => setRevision((current) => current + 1)}
    />
  );
}

export function HistoryView() {
  const { loading, user } = useDiversifiedAuth();
  if (loading) return <p role="status" className="mt-6 text-[var(--muted)]">Loading history…</p>;
  if (!user) return <SignIn />;
  return <SignedInHistory key={user.id} />;
}
