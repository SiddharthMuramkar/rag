"use client";

// The lesson-mode pieces of the studio panes (SPEC 7.1; v2 SPEC 9.2): the lesson intro, the panel of a lesson the
// journey keeps locked, the "Try this experiment" banner, the mastery-test stage, the key takeaway with follow-up
// chips under a tutor turn, the "I don't understand" button and the pill over a widget the tutor adapted.

import {
  ArrowLeft,
  BookOpenCheck,
  CircleHelp,
  Clock,
  FlaskConical,
  GraduationCap,
  Lightbulb,
  Lock,
  LockOpen,
  MessageCircleQuestion,
  Play,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/components/workspace/cn";
import { STILL_CONFUSED_LABEL } from "@/components/workspace/Composer";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { RagSurface } from "@/lib/a2ui/catalog";
import {
  WIDGETS_SURFACE_ID,
  type AdaptiveWidgetEvent,
  type LessonDetailResponse,
  type LessonProgress,
} from "@/lib/a2ui/schemas";
import { JOURNEY_HREF } from "@/lib/course/routes";
import type { CourseTurn, ExamSession } from "@/lib/course/types";
import type { CourseModule, LessonUnit } from "@/lib/curriculum/curriculum";
import { LessonWidgetProvider, type LessonWidgetContextValue } from "./WidgetInteractionBar";

/** The follow-up questions offered under the latest tutor turn in every course. */
export const COMMON_FOLLOW_UP_CHIPS = ["Explain that more simply", "Walk me through a numeric example"] as const;

/**
 * The follow-up question that ties a concept back to what its course is about, by course slug: a learner in
 * Accounting or Statistics is not asked about valuation before valuation has been taught.
 */
export const COURSE_FOLLOW_UP_CHIP: Readonly<Record<string, string>> = {
  accounting: "Where does this show up in the financial statements?",
  statistics: "What does this tell me about risk in real data?",
  "foundations-of-finance": "How does this change what a cash flow is worth today?",
  "corporate-finance": "How would this change a company's investing or financing decision?",
  valuation: "Why does this matter for valuation?",
  "investment-philosophies": "Which kind of investor relies on this, and why?",
  "corporate-life-cycle": "How does this change as a company ages?",
};

/** The third chip in a course this file does not know. */
export const DEFAULT_FOLLOW_UP_CHIP = "Why does this matter in practice?";

/** The follow-up chips of a course: the two common ones, then the course's own question. */
export function followUpChipsFor(courseSlug: string | null | undefined): readonly string[] {
  const own = courseSlug && Object.hasOwn(COURSE_FOLLOW_UP_CHIP, courseSlug) ? COURSE_FOLLOW_UP_CHIP[courseSlug] : null;
  return [...COMMON_FOLLOW_UP_CHIPS, own ?? DEFAULT_FOLLOW_UP_CHIP];
}

/** What a locked lesson says when the server gave no reason of its own. */
export const DEFAULT_LOCK_REASON = "Master the lessons before this one, or turn on Unlock All, to start this lesson.";

/**
 * The left pane before the first turn of a lesson: what it covers and how to start. A lesson not started yet
 * starts by itself (v2 SPEC 9.2), so the learner sees this only while the lesson opens (`opening`); a lesson
 * started or mastered stays here until the learner resumes it.
 */
export function LessonIntro({
  course,
  unit,
  saved,
  detail,
  busy,
  opening = false,
  onStart,
  onOpenQa,
}: {
  course: CourseModule;
  unit: LessonUnit;
  saved: LessonProgress | null;
  detail: LessonDetailResponse | null;
  busy: boolean;
  /** The lesson is about to start by itself: the start button waits and says so. */
  opening?: boolean;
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
          disabled={busy || opening}
          onClick={onStart}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-[var(--fill)] px-4 text-[14px] font-semibold text-[var(--on-fill)] hover:opacity-90 disabled:opacity-50"
        >
          <Play aria-hidden className="size-4 fill-current" />
          {started ? "Resume Lesson" : opening ? "Opening your lesson…" : "Start Lesson"}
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

/**
 * The left pane of a lesson the journey keeps locked (v2 SPEC 6.3): the server's reason, the way back to the
 * journey map, and Unlock All, which opens every lesson and then starts this one. No turn is sent while it shows.
 */
export function LessonLocked({
  course,
  unit,
  reason,
  onUnlockAll,
}: {
  course: CourseModule;
  unit: LessonUnit;
  /** The server's lock_reason for the lesson (the journey's, or its refusal of the welcome). */
  reason: string;
  /** Turns Unlock All on; rejects when the preference could not be saved. */
  onUnlockAll: () => Promise<void>;
}) {
  const [unlocking, setUnlocking] = useState(false);
  const [failed, setFailed] = useState(false);
  // Next keeps a hidden page's DOM (cacheComponents), so a fixed id could exist twice in the document.
  const hintId = useId();

  function unlock() {
    setUnlocking(true);
    setFailed(false);
    onUnlockAll().then(
      () => setUnlocking(false),
      () => {
        setUnlocking(false);
        setFailed(true);
      },
    );
  }

  return (
    <section aria-label="Lesson locked" data-testid="lesson-locked" className="flex flex-col gap-5 py-2">
      <div className="flex flex-col gap-2">
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
          {course.code} · Lesson {unit.order} of {course.units.length}
        </p>
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
          {unit.title}
        </h2>
      </div>

      <div className="flex items-start gap-3 rounded-[10px] border border-[var(--line)] bg-[var(--wash)] px-4 py-3.5">
        <Lock aria-hidden className="mt-0.5 size-5 shrink-0 text-[var(--ink-2)]" />
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--ink)]">
            This lesson is locked
          </p>
          <p data-testid="lesson-lock-reason" className="mt-1 break-words text-[14.5px] leading-relaxed text-[var(--ink-2)]">
            {reason}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={JOURNEY_HREF}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] bg-[var(--fill)] px-4 text-[14px] font-semibold text-[var(--on-fill)] hover:opacity-90"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Back to your course journey
        </Link>
        <button
          type="button"
          data-testid="locked-lesson-unlock-all"
          disabled={unlocking}
          aria-describedby={hintId}
          onClick={unlock}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-[var(--line)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] hover:border-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <LockOpen aria-hidden className="size-4" />
          {unlocking ? "Unlocking…" : "Unlock All lessons"}
        </button>
      </div>
      <p id={hintId} className="text-[13px] leading-relaxed text-[var(--muted)]">
        Unlock All opens every lesson of all 7 courses, in any order. You can turn it off again on the journey map.
      </p>
      {failed ? (
        <p role="alert" className="text-[13.5px] leading-relaxed text-[var(--danger)]">
          Unlock All could not be saved: the course server did not answer. Try again in a moment.
        </p>
      ) : null}
    </section>
  );
}

/**
 * "I don't understand — show a simpler visual" (v2 SPEC 9.2), directly under the tutor's latest message: one click
 * sends a still_confused turn, and the tutor answers with a simpler widget on the stage.
 */
export function StillConfusedButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <div>
      <button
        type="button"
        data-testid="still-confused-btn"
        disabled={busy}
        onClick={onClick}
        className="inline-flex min-h-9 items-center gap-2 rounded-[8px] border border-fin-structure-border bg-fin-structure-bg px-3 py-1.5 text-left text-[13.5px] font-medium text-fin-structure-ink transition-colors duration-[140ms] hover:border-fin-structure disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
      >
        <CircleHelp aria-hidden className="size-4 shrink-0" />
        <span>{STILL_CONFUSED_LABEL}</span>
      </button>
    </div>
  );
}

/**
 * Over a widget the tutor chose for a confused learner in place of the step's own (the turn's adaptive_widget
 * frame): the "Adapted Visual Breakdown" pill and the tutor's reason. A status, so a screen reader hears that the
 * visual changed and why.
 */
export function AdaptiveWidgetBadge({ adaptive }: { adaptive: AdaptiveWidgetEvent }) {
  return (
    <div
      role="status"
      data-testid="adaptive-widget-badge"
      data-simplification-angle={adaptive.simplification_angle}
      className="flex flex-wrap items-start gap-x-2.5 gap-y-1.5 rounded-[10px] border border-fin-structure-border bg-fin-structure-bg px-3.5 py-2.5"
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-fin-structure-border bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-fin-structure-ink">
        <Sparkles aria-hidden className="size-3.5" />
        Adapted Visual Breakdown
      </span>
      <p className="min-w-0 flex-1 basis-56 text-[13.5px] leading-relaxed text-[var(--ink)]">{adaptive.reason}</p>
    </div>
  );
}

/**
 * Over the widget the stage keeps showing while the tutor composes a simpler one: the learner asked for it, and
 * the widget in front of them is about to change. Not a live region: the turn's own progress is announced once.
 */
export function SimplerVisualPending() {
  return (
    <p
      data-testid="simpler-visual-pending"
      className="flex items-center gap-2 rounded-[10px] border border-dashed border-fin-structure-border bg-fin-structure-bg px-3.5 py-2.5 text-[13.5px] leading-relaxed text-fin-structure-ink"
    >
      <Sparkles aria-hidden className="size-3.5 shrink-0" />
      Preparing a simpler visual of this concept…
    </p>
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

/** Under a tutor turn: the key takeaway, what to do next, and (latest turn) the follow-up chips of its course. */
export function CourseTurnFooter({
  turn,
  latest,
  busy,
  courseSlug = null,
  onAsk,
}: {
  turn: CourseTurn;
  latest: boolean;
  busy: boolean;
  /** The course the lesson belongs to: it decides the third follow-up chip. */
  courseSlug?: string | null;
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
          {followUpChipsFor(courseSlug).map((chip) => (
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
