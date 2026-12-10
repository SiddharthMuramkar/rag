"use client";

// The lesson-mode pieces of the studio panes (SPEC 7.1): the lesson intro, the "Try this experiment" banner, the
// mastery-test stage, and the key takeaway with follow-up chips under a tutor turn.

import { BookOpenCheck, Clock, FlaskConical, GraduationCap, Lightbulb, MessageCircleQuestion, Play } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/workspace/cn";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID, type LessonDetailResponse, type LessonProgress } from "@/lib/a2ui/schemas";
import type { CourseTurn, ExamSession } from "@/lib/course/types";
import type { CourseModule, LessonUnit } from "@/lib/curriculum/curriculum";
import { LessonWidgetProvider, type LessonWidgetContextValue } from "./WidgetInteractionBar";

/** Follow-up questions offered under the latest tutor turn. */
export const FOLLOW_UP_CHIPS = [
  "Explain that more simply",
  "Walk me through a numeric example",
  "Why does this matter for valuation?",
] as const;

/** The left pane before the first turn of a lesson: what it covers and how to start. */
export function LessonIntro({
  course,
  unit,
  saved,
  detail,
  busy,
  onStart,
  onOpenQa,
}: {
  course: CourseModule;
  unit: LessonUnit;
  saved: LessonProgress | null;
  detail: LessonDetailResponse | null;
  busy: boolean;
  onStart: () => void;
  onOpenQa: () => void;
}) {
  const started = saved !== null && saved.status !== "not_started";
  return (
    <section aria-label="Lesson overview" className="flex flex-col gap-5 py-2">
      <div className="flex flex-col gap-2">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-fin-equity-ink">
          {course.code} · Lesson {unit.order} of {course.units.length}
        </p>
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
          {unit.title}
        </h2>
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">{unit.summary}</p>
        <p className="flex flex-wrap items-center gap-3 font-mono text-[11.5px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden className="size-3.5" />
            {unit.duration}
          </span>
          <span>{unit.level}</span>
          <span>
            {unit.steps.length} concepts + mastery test
          </span>
          {detail ? (
            <span data-testid="lesson-coverage">
              {detail.corpus_chunk_count.toLocaleString("en-US")} course passages
              {detail.postclass.available ? " · post-class questions" : ""}
            </span>
          ) : null}
        </p>
      </div>

      <ol className="flex flex-col gap-2" aria-label="Concepts in this lesson">
        {unit.steps.map((step) => {
          const status = saved?.steps[step.id]?.status;
          return (
            <li
              key={step.id}
              className="flex items-start gap-3 rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2.5"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[11.5px] font-semibold",
                  status === "completed" ? "bg-fin-cash-bg text-fin-cash-ink" : "bg-fin-equity-bg text-fin-equity-ink",
                )}
              >
                {step.order}
              </span>
              <span className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-[var(--ink)]">
                {step.title}
              </span>
              <span className="shrink-0 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                {step.widget.replace(/([a-z])([A-Z])/g, "$1 $2")}
              </span>
            </li>
          );
        })}
        <li className="flex items-center gap-3 rounded-[8px] border border-fin-growth-border bg-fin-growth-bg px-3 py-2.5">
          <GraduationCap aria-hidden className="size-5 shrink-0 text-fin-growth-ink" />
          <span className="text-[14px] font-medium text-[var(--ink)]">Mastery Test</span>
          {saved?.mastered ? (
            <span className="ml-auto font-mono text-[11px] font-semibold text-fin-cash-ink">
              Mastered {Math.round(saved.best_score * 100)}%
            </span>
          ) : null}
        </li>
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onStart}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-[var(--fill)] px-4 text-[14px] font-semibold text-[var(--on-fill)] hover:opacity-90 disabled:opacity-50"
        >
          <Play aria-hidden className="size-4 fill-current" />
          {started ? "Resume Lesson" : "Start Lesson"}
        </button>
        <button
          type="button"
          onClick={onOpenQa}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:border-[var(--ink)]"
        >
          <MessageCircleQuestion aria-hidden className="size-4" />
          Ask freely in Open Q&amp;A
        </button>
      </div>
    </section>
  );
}

/** "Try this experiment" over the stage, until the learner has worked the step's widget. */
export function ExperimentBanner({ experiment }: { experiment: string }) {
  return (
    <div
      data-testid="experiment-banner"
      className="flex items-start gap-2.5 rounded-[10px] border border-fin-growth-border bg-fin-growth-bg px-3.5 py-2.5"
    >
      <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-fin-growth-ink" />
      <p className="text-[13.5px] leading-relaxed text-[var(--ink)]">
        <span className="font-semibold text-fin-growth-ink">Try this experiment: </span>
        {experiment}
      </p>
    </div>
  );
}

/** The stage before any turn of a lesson: which widgets the lesson's concepts use. */
export function LessonStageEmpty({ unit }: { unit: LessonUnit }) {
  return (
    <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--wash)] p-5">
      <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-fin-equity-ink">Lesson stage</p>
      <h2 className="mt-2 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[var(--ink)]">
        Each concept opens an interactive widget here.
      </h2>
      <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--muted)]">
        Work the widget, then share what you found with the tutor: it answers what you discovered.
      </p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {unit.expectedWidgets.map((label) => (
          <span
            key={label}
            className="rounded-[6px] border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-2)]"
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The mastery test on stage: loading, an error with a retry, or the LessonAssessmentCard surface. */
export function ExamStage({
  exam,
  context,
  banner,
  onRetry,
}: {
  exam: ExamSession;
  context: LessonWidgetContextValue;
  banner: ReactNode;
  onRetry: () => void;
}) {
  return (
    <section aria-label="Mastery test" className="flex min-w-0 flex-col gap-4">
      {banner}
      {exam.status === "loading" ? (
        <div className="flex flex-col gap-3 rounded-[10px] border border-fin-growth-border bg-fin-growth-bg p-5">
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-fin-growth-ink">
            <span className="size-2 rounded-full bg-fin-growth motion-safe:animate-pulse" />
            Preparing your mastery test
          </p>
          <p className="text-[13.5px] text-[var(--muted)]">
            Drawing questions from the lesson and the course&apos;s post-class tests…
          </p>
        </div>
      ) : null}
      {exam.error ? <ErrorBanner error={exam.error} onRetry={onRetry} /> : null}
      {exam.processor ? (
        <LessonWidgetProvider value={context}>
          <RagSurface processor={exam.processor} surfaceId={WIDGETS_SURFACE_ID} />
        </LessonWidgetProvider>
      ) : null}
    </section>
  );
}

/** Under a tutor turn: the key takeaway, what to do next, and (latest turn) follow-up chips. */
export function CourseTurnFooter({
  turn,
  latest,
  busy,
  onAsk,
}: {
  turn: CourseTurn;
  latest: boolean;
  busy: boolean;
  onAsk: (question: string) => void;
}) {
  const answer = turn.courseAnswer;
  if (!answer || answer.refusal || turn.status !== "done") return null;
  return (
    <div className="flex flex-col gap-2.5">
      {answer.key_takeaway ? (
        <p
          data-testid="key-takeaway"
          className="flex items-start gap-2 rounded-[8px] border border-fin-cash-border bg-fin-cash-bg px-3 py-2 text-[13.5px] leading-relaxed text-[var(--ink)]"
        >
          <Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0 text-fin-cash-ink" />
          <span>
            <span className="font-semibold text-fin-cash-ink">Key takeaway: </span>
            {answer.key_takeaway}
          </span>
        </p>
      ) : null}
      {latest && answer.next_action_hint ? (
        <p className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--muted)]">
          <BookOpenCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
          {answer.next_action_hint}
        </p>
      ) : null}
      {latest ? (
        <div role="group" aria-label="Follow-up questions" className="flex flex-wrap gap-1.5">
          {FOLLOW_UP_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={busy}
              onClick={() => onAsk(chip)}
              className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1 text-[12.5px] text-[var(--ink-2)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)] disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
