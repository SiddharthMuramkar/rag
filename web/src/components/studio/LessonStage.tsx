"use client";

// The lesson-mode pieces of the workspace panes: lesson intro, locked lesson panel,
// "Try this experiment" callout, mastery-test stage, key takeaway with follow-up chips,
// the single "I don't understand" button, and the "Simpler view" note over an adapted visual.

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

/** Follow-up question offered under the latest tutor turn in every course (single confusion trigger lives above). */
export const COMMON_FOLLOW_UP_CHIPS = ["Walk me through a numeric example"] as const;

/**
 * The follow-up question that ties a concept back to what its course is about, by course slug.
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

/** Fallback course follow-up chip. */
export const DEFAULT_FOLLOW_UP_CHIP = "Why does this matter in practice?";

/** Follow-up chips for a course: the common numeric walkthrough plus the course-specific prompt. */
export function followUpChipsFor(courseSlug: string | null | undefined): readonly string[] {
  const own =
    courseSlug && Object.hasOwn(COURSE_FOLLOW_UP_CHIP, courseSlug)
      ? COURSE_FOLLOW_UP_CHIP[courseSlug]
      : null;
  return [...COMMON_FOLLOW_UP_CHIPS, own ?? DEFAULT_FOLLOW_UP_CHIP];
}

/** Fallback message when a lesson is locked and the server gave no reason of its own. */
export const DEFAULT_LOCK_REASON =
  "Master the lessons before this one, or turn on Unlock All, to start this lesson.";

/**
 * Clean lesson overview shown before the first turn arrives or when reopening a completed lesson.
 * Free of internal course codes, passage counts, and component names.
 */
export function LessonIntro({
  course,
  unit,
  saved,
  busy,
  opening = false,
  onStart,
}: {
  course: CourseModule;
  unit: LessonUnit;
  saved: LessonProgress | null;
  detail?: LessonDetailResponse | null;
  busy: boolean;
  /** The lesson is about to start automatically: the start button waits and says so. */
  opening?: boolean;
  onStart: () => void;
  onOpenQa?: () => void;
}) {
  const started = saved !== null && saved.status !== "not_started";
  return (
    <section aria-label="Lesson overview" className="flex flex-col gap-5 py-2">
      <div className="flex flex-col gap-2">
        <p className="text-[12.5px] font-medium text-fin-equity-ink">
          {course.title} · Lesson {unit.order} of {course.units.length}
        </p>
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
          {unit.title}
        </h2>
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">{unit.summary}</p>
        <p className="flex flex-wrap items-center gap-3 text-[12.5px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden className="size-3.5" />
            {unit.duration}
          </span>
          <span>{unit.steps.length} concepts + mastery test</span>
        </p>
      </div>

      <ol className="flex flex-col gap-2" aria-label="Concepts in this lesson">
        {unit.steps.map((step) => {
          const status = saved?.steps[step.id]?.status;
          return (
            <li
              key={step.id}
              className="flex items-center gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5"
            >
              <span
                aria-hidden
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[11.5px] font-semibold",
                  status === "completed"
                    ? "bg-fin-cash-bg text-fin-cash-ink"
                    : "bg-fin-equity-bg text-fin-equity-ink",
                )}
              >
                {step.order}
              </span>
              <span className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-[var(--ink)]">
                {step.title}
              </span>
            </li>
          );
        })}
        <li className="flex items-center gap-3 rounded-[12px] border border-fin-growth-border bg-fin-growth-bg px-3.5 py-2.5">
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
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[var(--fill)] px-5 text-[14px] font-semibold text-[var(--on-fill)] transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--fill-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          <Play aria-hidden className="size-4 fill-current" />
          {started ? "Resume Lesson" : opening ? "Opening your lesson…" : "Start Lesson"}
        </button>
      </div>
    </section>
  );
}

/**
 * Shown when a lesson is locked by sequential progression, with a direct link back
 * to the course journey and an option to unlock all lessons.
 */
export function LessonLocked({
  course,
  unit,
  reason,
  onUnlockAll,
}: {
  course: CourseModule;
  unit: LessonUnit;
  reason: string;
  onUnlockAll: () => Promise<void>;
}) {
  const [unlocking, setUnlocking] = useState(false);
  const [failed, setFailed] = useState(false);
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
    <section
      aria-label="Lesson locked"
      data-testid="lesson-locked"
      className="flex flex-col gap-5 py-2"
    >
      <div className="flex flex-col gap-2">
        <p className="text-[12.5px] font-medium text-[var(--muted)]">
          {course.title} · Lesson {unit.order} of {course.units.length}
        </p>
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
          {unit.title}
        </h2>
      </div>

      <div className="flex items-start gap-3 rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-4 py-3.5">
        <Lock aria-hidden className="mt-0.5 size-5 shrink-0 text-[var(--ink-2)]" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[var(--ink)]">This lesson is locked</p>
          <p
            data-testid="lesson-lock-reason"
            className="mt-1 break-words text-[14.5px] leading-relaxed text-[var(--ink-2)]"
          >
            {reason}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href={JOURNEY_HREF}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--fill)] px-5 text-[14px] font-semibold text-[var(--on-fill)] transition-colors hover:bg-[var(--fill-hover)]"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Back to your lessons
        </Link>
        <button
          type="button"
          data-testid="locked-lesson-unlock-all"
          disabled={unlocking}
          aria-describedby={hintId}
          onClick={unlock}
          className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--paper)] px-4 text-[14px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <LockOpen aria-hidden className="size-4" />
          {unlocking ? "Unlocking…" : "Unlock all lessons"}
        </button>
      </div>
      <p id={hintId} className="text-[13px] leading-relaxed text-[var(--muted)]">
        Unlocking opens every lesson across all 7 courses in any order. You can turn it off
        anytime in your menu.
      </p>
      {failed ? (
        <p role="alert" className="text-[13.5px] leading-relaxed text-[var(--danger)]">
          Couldn&apos;t update your lesson preference right now. Please try again in a moment.
        </p>
      ) : null}
    </section>
  );
}

/**
 * Single "I don't understand — show a simpler visual" trigger placed directly beneath
 * the tutor's latest reply.
 */
export function StillConfusedButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <div>
      <button
        type="button"
        data-testid="still-confused-btn"
        disabled={busy}
        onClick={onClick}
        className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-fin-structure-border bg-fin-structure-bg px-3.5 py-1.5 text-left text-[13px] font-medium text-fin-structure-ink transition-colors duration-150 hover:border-fin-structure disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
      >
        <CircleHelp aria-hidden className="size-4 shrink-0" />
        <span>{STILL_CONFUSED_LABEL}</span>
      </button>
    </div>
  );
}

/**
 * Calm note shown over a simpler visual swapped in when the learner clicks "I don't understand".
 */
export function AdaptiveWidgetBadge({ adaptive }: { adaptive: AdaptiveWidgetEvent }) {
  return (
    <div
      role="status"
      data-testid="adaptive-widget-badge"
      data-simplification-angle={adaptive.simplification_angle}
      className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-[12px] border border-fin-structure-border bg-fin-structure-bg px-3.5 py-2.5"
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-fin-structure-border bg-[var(--paper)] px-2.5 py-0.5 text-[12px] font-semibold text-fin-structure-ink">
        <Sparkles aria-hidden className="size-3.5" />
        Simpler view
      </span>
      <p className="min-w-0 flex-1 basis-56 text-[13.5px] leading-relaxed text-[var(--ink)]">
        {adaptive.reason}
      </p>
    </div>
  );
}

/** Shown over the held visual while the tutor prepares a simpler one. */
export function SimplerVisualPending() {
  return (
    <p
      data-testid="simpler-visual-pending"
      className="flex items-center gap-2 rounded-[12px] border border-dashed border-fin-structure-border bg-fin-structure-bg px-3.5 py-2.5 text-[13.5px] leading-relaxed text-fin-structure-ink"
    >
      <Sparkles aria-hidden className="size-3.5 shrink-0" />
      Preparing a simpler visual of this concept…
    </p>
  );
}

/** Single "Try this experiment" prompt above the visual until the learner explores it. */
export function ExperimentBanner({ experiment }: { experiment: string }) {
  return (
    <div
      data-testid="experiment-banner"
      className="flex items-start gap-2.5 rounded-[12px] border border-fin-growth-border bg-fin-growth-bg px-3.5 py-2.5"
    >
      <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-fin-growth-ink" />
      <p className="text-[13.5px] leading-relaxed text-[var(--ink)]">
        <span className="font-semibold text-fin-growth-ink">Try this experiment: </span>
        {experiment}
      </p>
    </div>
  );
}

/** Calm stage placeholder before the first turn of a lesson opens a visual. */
export function LessonStageEmpty({ unit }: { unit: LessonUnit }) {
  return (
    <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5">
      <p className="text-[12.5px] font-medium text-fin-equity-ink">{unit.title}</p>
      <h2 className="mt-1.5 font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[var(--ink)]">
        Explore this lesson&apos;s visual here.
      </h2>
      <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-[var(--muted)]">
        As you move through each concept, interactive charts, calculators, and diagrams open on this
        side. Change the numbers and share what you discover with your tutor.
      </p>
    </div>
  );
}

/** The mastery test on stage: loading, an error with retry, or the assessment card. */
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
        <div className="flex flex-col gap-2.5 rounded-[14px] border border-fin-growth-border bg-fin-growth-bg p-5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-fin-growth-ink">
            <span className="size-2 rounded-full bg-fin-growth motion-safe:animate-pulse" />
            Preparing your mastery test
          </p>
          <p className="text-[13.5px] text-[var(--ink-2)]">
            Putting together exam questions from this lesson…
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

/** Under a tutor turn: key takeaway, next step hint, and course-tailored follow-up chips. */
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
          className="flex items-start gap-2 rounded-[12px] border border-fin-cash-border bg-fin-cash-bg px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink)]"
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
              className="cursor-pointer rounded-full border border-[var(--line)] bg-[var(--paper)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-2)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
