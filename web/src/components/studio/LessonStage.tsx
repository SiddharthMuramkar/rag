"use client";

// The lesson-mode pieces of the workspace panes: lesson intro, locked lesson panel,
// calm translucent glass experiment & adaptation notes, mastery-test stage,
// editorial key takeaway, and the unified Post-Reply Action Row.

import {
  ArrowLeft,
  ArrowRight,
  Clock,
  FlaskConical,
  GraduationCap,
  Lock,
  LockOpen,
  Play,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/components/workspace/cn";
import { STILL_CONFUSED_LABEL } from "@/components/workspace/Composer";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import { RagSurface } from "@/lib/a2ui/catalog";
import {
  WIDGETS_SURFACE_ID,
  type AdaptiveWidgetEvent,
  type LessonProgress,
  type PrerequisiteDetour,
  type StepCheckStatus,
} from "@/lib/a2ui/schemas";
import { conversationalCtaLabel, type LessonCta } from "@/lib/course/lessonFlow";
import { JOURNEY_HREF } from "@/lib/course/routes";
import type { CourseTurn, ExamSession } from "@/lib/course/types";
import type { CourseModule, LessonUnit } from "@/lib/curriculum/curriculum";
import { LessonWidgetProvider, type LessonWidgetContextValue } from "./WidgetInteractionBar";

export { STILL_CONFUSED_LABEL };

/** Follow-up question offered under the latest tutor turn in every course. */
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

const RESUME_CHECK_LABEL: Record<StepCheckStatus, string> = {
  pending: "Exercise waiting",
  attempted_wrong: "Tried · review suggested",
  revealed: "Answer viewed · review queued",
  passed: "Exercise complete",
};

/**
 * Clean lesson overview shown when resuming or restarting a lesson with an empty thread.
 */
export function LessonIntro({
  course,
  unit,
  saved,
  busy,
  opening = false,
  cta = null,
  onStart,
  onCta,
}: {
  course: CourseModule;
  unit: LessonUnit;
  saved: LessonProgress | null;
  busy: boolean;
  /** The lesson is about to start automatically: the start button waits and says so. */
  opening?: boolean;
  cta?: LessonCta;
  onStart: () => void;
  onCta?: (cta: NonNullable<LessonCta>) => void;
}) {
  const started = saved !== null && saved.status !== "not_started";
  const ctaKind = cta?.kind ?? (started ? "resume" : "start");
  const buttonLabel = opening
    ? "Opening your lesson…"
    : cta && onCta
      ? conversationalCtaLabel(unit, cta, null)
      : started
        ? "Resume Lesson"
        : "Start Lesson";

  return (
    <section aria-label="Lesson overview" className="flex flex-col gap-5 py-2">
      <div className="flex flex-col gap-2">
        <p className="text-[12.5px] font-medium text-[var(--blue)]">
          {course.title} · Lesson {unit.order} of {course.units.length}
        </p>
        <h2 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
          {unit.title}
        </h2>
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">{unit.summary}</p>
        <p className="flex flex-wrap items-center gap-3 text-[12.5px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden="true" className="size-3.5" />
            {unit.duration}
          </span>
          <span>{unit.steps.length} concepts + mastery test</span>
        </p>
      </div>

      <ol className="flex flex-col gap-2" aria-label="Concepts in this lesson">
        {unit.steps.map((step) => {
          const progress = saved?.steps[step.id];
          const current = saved?.active_step_id === step.id;
          return (
            <li
              key={step.id}
              aria-current={current ? "step" : undefined}
              className="flex items-center gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--raised)] px-3.5 py-2.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[11.5px] font-semibold tabular-nums",
                  progress?.status === "completed"
                    ? "bg-fin-cash-bg text-fin-cash-ink"
                    : "bg-[var(--fill-soft)] text-[var(--ink-2)]",
                )}
              >
                {step.order}
              </span>
              <span className="min-w-0 flex-1 text-[14px] font-medium leading-snug text-[var(--ink)]">
                {step.title}
                {current && progress ? (
                  <span className="mt-1 block text-xs font-normal text-[var(--muted)]">
                    {RESUME_CHECK_LABEL[progress.check_status]}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
        <li className="flex items-center gap-3 rounded-[14px] border border-[var(--rule)] bg-[var(--raised)] px-3.5 py-2.5">
          <span
            aria-hidden="true"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-fin-growth-bg text-fin-growth-ink"
          >
            <GraduationCap className="size-3.5" />
          </span>
          <span className="text-[14px] font-medium text-[var(--ink)]">Mastery Test</span>
          {saved?.mastered ? (
            <span className="ml-auto font-mono text-[11px] font-semibold tabular-nums text-fin-cash-ink">
              Mastered {Math.round(saved.best_score * 100)}%
            </span>
          ) : null}
        </li>
      </ol>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-cta={opening ? undefined : ctaKind}
          disabled={busy || opening}
          onClick={() => {
            if (cta && onCta) onCta(cta);
            else onStart();
          }}
          className="lg-btn-primary h-10 gap-2 px-5 text-[14px] font-semibold"
        >
          <Play aria-hidden="true" className="size-3.5 fill-current" />
          <span>{buttonLabel}</span>
          {!opening ? <ArrowRight aria-hidden="true" className="size-4" /> : null}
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

      <div className="flex items-start gap-3 rounded-[14px] border border-[var(--line)] bg-[var(--raised)] px-4 py-3.5">
        <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[var(--ink-2)]" />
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
        <Link href={JOURNEY_HREF} className="lg-btn-primary h-10 gap-2 px-5 text-[14px] font-semibold">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to your lessons
        </Link>
        <button
          type="button"
          data-testid="locked-lesson-unlock-all"
          disabled={unlocking}
          aria-describedby={hintId}
          onClick={unlock}
          className="lg-btn-glass h-10 gap-2 px-4 text-[14px] font-medium"
        >
          <LockOpen aria-hidden="true" className="size-4" />
          {unlocking ? "Unlocking…" : "Unlock all lessons"}
        </button>
      </div>
      <p id={hintId} className="text-[13px] leading-relaxed text-[var(--muted)]">
        Unlocking opens every lesson across all 7 courses in any order. You can turn it off anytime
        in your menu.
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
 * Concise secondary "Simpler visual" Liquid Glass pill inside the unified Post-Reply Action Row.
 * Preserves `data-testid="still-confused-btn"` and accessible name `STILL_CONFUSED_LABEL`.
 */
export function StillConfusedButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      data-testid="still-confused-btn"
      aria-label={STILL_CONFUSED_LABEL}
      disabled={busy}
      onClick={onClick}
      className="lg-btn-glass h-[34px] gap-1.5 px-3 text-[12.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
    >
      <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-[var(--blue)]" />
      <span>I don&apos;t understand</span>
    </button>
  );
}

/** Calm translucent glass banner shown when revisiting an earlier prerequisite concept before returning. */
export function DetourBanner({
  detour,
  busy = false,
  onReturn,
}: {
  detour: PrerequisiteDetour;
  busy?: boolean;
  onReturn: () => void;
}) {
  return (
    <div
      role="status"
      data-testid="prerequisite-detour-banner"
      style={{ "--glass-tint": "var(--fin-debt)" } as CSSProperties}
      className="lg-glass-tint flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] px-3.5 py-2.5 text-[var(--ink)]"
    >
      <div className="min-w-0 flex-1 basis-56">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-[var(--raised)]/85 px-2.5 py-0.5 text-[11.5px] font-semibold text-fin-debt-ink">
          Earlier idea refresher
        </span>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink)]">
          Quick review before jumping back to your step
          {detour.reason ? `: ${detour.reason}` : "."}
        </p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onReturn}
        className="lg-btn-glass h-8 shrink-0 gap-1.5 px-3 text-[12.5px] font-medium"
      >
        <ArrowLeft aria-hidden="true" className="size-3.5" />
        Back to your question
      </button>
    </div>
  );
}

/**
 * Calm translucent glass-tinted note shown over a simpler visual swapped in after confusion.
 */
export function AdaptiveWidgetBadge({ adaptive }: { adaptive: AdaptiveWidgetEvent }) {
  return (
    <div
      role="status"
      data-testid="adaptive-widget-badge"
      data-simplification-angle={adaptive.simplification_angle}
      style={{ "--glass-tint": "var(--fin-structure)" } as CSSProperties}
      className="lg-glass-tint flex flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-[14px] px-3.5 py-2.5 text-[var(--ink)]"
    >
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-[var(--raised)]/85 px-2.5 py-0.5 text-[12px] font-semibold text-fin-structure-ink">
        <Sparkles aria-hidden="true" className="size-3.5" />
        Simpler view
      </span>
      <p className="min-w-0 flex-1 basis-56 text-[13px] leading-relaxed text-[var(--ink)]">
        {adaptive.reason}
      </p>
    </div>
  );
}

/** Calm translucent pending strip shown over the held visual while a simpler one loads. */
export function SimplerVisualPending() {
  return (
    <p
      data-testid="simpler-visual-pending"
      style={{ "--glass-tint": "var(--fin-structure)" } as CSSProperties}
      className="lg-glass-tint flex items-center gap-2 rounded-[14px] border-dashed px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink-2)]"
    >
      <Sparkles
        aria-hidden="true"
        className="size-3.5 shrink-0 text-fin-structure-ink motion-safe:animate-pulse"
      />
      Preparing a simpler visual of this concept…
    </p>
  );
}

/** Calm translucent glass-tinted "Try this experiment" prompt above an active visual. */
export function ExperimentBanner({ experiment }: { experiment: string }) {
  return (
    <div
      data-testid="experiment-banner"
      style={{ "--glass-tint": "var(--fin-growth)" } as CSSProperties}
      className="lg-glass-tint flex items-start gap-2.5 rounded-[14px] px-3.5 py-2.5 text-[var(--ink)]"
    >
      <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fin-growth-ink" />
      <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
        <span className="font-semibold text-[var(--ink)]">Try this experiment: </span>
        {experiment}
      </p>
    </div>
  );
}

/** Calm stage placeholder before the first turn of a lesson opens a visual. */
export function LessonStageEmpty({ unit }: { unit: LessonUnit }) {
  return (
    <div className="rounded-[16px] border border-[var(--rule)] bg-[var(--raised)] p-5 shadow-[0_1px_2px_rgba(24,29,22,0.03)]">
      <p className="text-[12.5px] font-medium text-[var(--blue)]">{unit.title}</p>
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
  const stage = useRef<HTMLElement>(null);
  useEffect(() => {
    stage.current?.scrollIntoView?.({ block: "start", behavior: "instant" });
    stage.current?.focus({ preventScroll: true });
  }, [exam.id]);

  return (
    <section ref={stage} aria-label="Mastery test" tabIndex={-1} className="flex min-w-0 flex-col gap-4">
      {banner}
      {exam.status === "loading" ? (
        <div
          style={{ "--glass-tint": "var(--fin-growth)" } as CSSProperties}
          className="lg-glass-tint flex flex-col gap-2 rounded-[16px] p-5 text-[var(--ink)]"
        >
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

/**
 * Calm post-reply hierarchy beneath a completed tutor turn:
 * 1. Understated editorial Key Takeaway directly beneath the prose.
 * 2. ONE unified Post-Reply Action Row (latest completed turn only) pairing the primary
 *    conversational progression CTA (`[data-cta]`) with secondary `.lg-btn-glass` pills
 *    (`Simpler visual` + quiet follow-up prompts).
 */
export function CourseTurnFooter({
  turn,
  latest,
  busy,
  courseSlug = null,
  onAsk,
  unit = null,
  activeStepId = null,
  cta = null,
  canAdvance = true,
  examUnlocked = false,
  onCta,
  canBeConfused = false,
  onStillConfused,
  showTakeaway = true,
  showActions = true,
  assessmentPractice = false,
  onReturnToAssessment,
}: {
  turn: CourseTurn;
  latest: boolean;
  busy: boolean;
  courseSlug?: string | null;
  onAsk: (question: string) => void;
  unit?: LessonUnit | null;
  activeStepId?: string | null;
  cta?: LessonCta;
  canAdvance?: boolean;
  examUnlocked?: boolean;
  onCta?: (cta: NonNullable<LessonCta>) => void;
  canBeConfused?: boolean;
  onStillConfused?: () => void;
  showTakeaway?: boolean;
  showActions?: boolean;
  assessmentPractice?: boolean;
  onReturnToAssessment?: () => void;
}) {
  if (turn.status !== "done") return null;

  const answer = turn.courseAnswer;
  const showAnswerExtras = Boolean(answer && !answer.refusal);
  const showCta = latest && !assessmentPractice && Boolean(cta && unit && onCta);
  const showConfused = latest && canBeConfused && Boolean(onStillConfused);
  const gatedByCheck =
    !canAdvance &&
    cta !== null &&
    (cta.kind === "next" || (cta.kind === "exam" && !examUnlocked));

  if (!showAnswerExtras && !showCta && !showConfused) return null;

  return (
    <div className="flex flex-col gap-3 pt-0.5">
      {showTakeaway && showAnswerExtras && answer?.key_takeaway ? (
        <p
          data-testid="key-takeaway"
          className="border-l-2 border-fin-cash/70 py-0.5 pl-3.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
        >
          <span className="font-semibold text-[var(--ink)]">Key takeaway: </span>
          {answer.key_takeaway}
        </p>
      ) : null}

      {showActions && latest && (showCta || showConfused || showAnswerExtras || assessmentPractice) ? (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {assessmentPractice && onReturnToAssessment ? (
            <button
              type="button"
              disabled={busy}
              onClick={onReturnToAssessment}
              className="lg-btn-primary min-h-9 px-4 text-[13px] font-semibold"
            >
              Return to a fresh test
            </button>
          ) : null}
          {showCta && cta && unit && onCta ? (
            <button
              type="button"
              data-cta={cta.kind}
              disabled={busy || gatedByCheck}
              onClick={() => onCta(cta)}
              className="lg-btn-primary h-9 gap-1.5 px-4 text-[13px] font-semibold tracking-[-0.01em]"
            >
              {cta.kind === "start" || cta.kind === "resume" ? (
                <Play aria-hidden="true" className="size-3.5 fill-current" />
              ) : null}
              <span>{conversationalCtaLabel(unit, cta, activeStepId)}</span>
              <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
            </button>
          ) : null}

          {showConfused && onStillConfused ? (
            <StillConfusedButton busy={busy} onClick={onStillConfused} />
          ) : null}

          {showAnswerExtras && !assessmentPractice ? (
            <div role="group" aria-label="Follow-up questions" className="flex flex-wrap gap-1.5">
              {followUpChipsFor(courseSlug).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={busy}
                  onClick={() => onAsk(chip)}
                  className="lg-btn-glass h-[34px] px-3 text-[12.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
                >
                  {chip}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {showActions && latest && gatedByCheck && !assessmentPractice ? (
        <p data-testid="advance-locked-hint" className="text-[12px] leading-snug text-[var(--muted)]">
          Try the exercise to continue.
        </p>
      ) : null}
    </div>
  );
}
