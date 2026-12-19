"use client";

// End-of-lesson card. Lessons with a short test offer "Take the test";
// practice-only lessons offer "Finish lesson". Once finished, it links on to
// the next lesson. Shown near the end of a lesson (see shouldShowReadiness).

import Link from "next/link";
import type { LessonState } from "@/generated/api";
import { LESSON_PAGE, NEXT_LESSON_PREFIX, READINESS } from "@/copy/lesson";
import { cn } from "@/lib/cn";
import { isOnFinalRung, isV2Ladder } from "./ladderControls";
import { lessonHref, outlineLessonTitle } from "./lessonOutline";

export interface ReadinessCardProps {
  state: LessonState;
  busy: boolean;
  completing: boolean;
  startingTest: boolean;
  onStartTest: () => void;
  onComplete: () => void;
}

/** Visible when the learner can act on it: ready, finished, on the last step, or every step done. */
export function shouldShowReadiness(state: LessonState): boolean {
  if (state.ready_for_assessment || state.session_completed) return true;
  if (isV2Ladder(state)) {
    return isOnFinalRung(state);
  }
  const beats = [...state.lesson.beats].sort((a, b) => a.order - b.order);
  if (beats.length === 0) return true;
  const last = beats[beats.length - 1];
  if (last && state.progress.current_beat_id === last.beat_id) return true;
  const done = new Set(state.progress.completed_beat_ids);
  return beats.every((beat) => done.has(beat.beat_id));
}

const PRIMARY = "lg-btn-primary min-h-[44px] rounded-full px-5 text-[15px] font-semibold disabled:opacity-50";
const SECONDARY = "lg-btn-glass min-h-[44px] rounded-full px-5 text-[15px] font-medium text-[var(--ink)] disabled:opacity-50";

function NextLessonLink({ state }: { state: LessonState }) {
  const nextId = state.next_session_id;
  if (!nextId) {
    return (
      <Link href="/learn" className={cn(SECONDARY, "inline-flex items-center")}>
        {LESSON_PAGE.backToLessons}
      </Link>
    );
  }
  const title = state.next_session_title ?? outlineLessonTitle(nextId);
  return (
    <Link href={lessonHref(nextId)} data-testid="next-lesson-link" className={cn(PRIMARY, "inline-flex items-center gap-1")}>
      {title ? (
        <>
          {NEXT_LESSON_PREFIX} <span data-course-content>{title}</span>
        </>
      ) : (
        READINESS.nextLessonPlain
      )}
    </Link>
  );
}

export function ReadinessCard({ state, busy, completing, startingTest, onStartTest, onComplete }: ReadinessCardProps) {
  const finished = state.session_completed;
  const ready = state.ready_for_assessment;
  const title = finished
    ? READINESS.finished
    : state.has_test
      ? ready
        ? READINESS.readyTitle
        : READINESS.notReadyTitle
      : READINESS.finishTitle;

  return (
    <section
      data-testid="readiness-card"
      aria-label={title}
      className="lg-glass-card space-y-3 rounded-[20px] p-4 sm:p-5"
    >
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]">{title}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {finished ? (
          <NextLessonLink state={state} />
        ) : state.has_test ? (
          <button
            type="button"
            disabled={busy || startingTest}
            onClick={onStartTest}
            className={ready ? PRIMARY : SECONDARY}
          >
            {startingTest ? READINESS.openingTest : READINESS.takeTest}
          </button>
        ) : (
          <button type="button" disabled={busy || completing} onClick={onComplete} className={PRIMARY}>
            {completing ? READINESS.finishing : READINESS.finishLesson}
          </button>
        )}
      </div>
    </section>
  );
}
