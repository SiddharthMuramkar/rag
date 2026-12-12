"use client";

// The mastery and course progression celebration (v2 SPEC 9.3): shown over the studio after a passed Mastery Test.

import { useId, useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Award, GraduationCap, LockOpen, Trophy, X } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import { IosBottomSheet, useMediaQuery } from "./IosBottomSheet";

/**
 * What the learner just achieved by passing a lesson's Mastery Test:
 * - `lesson`: a lesson with more of its course to go (score badge, the lesson it unlocked, "Next Lesson →");
 * - `course`: the course's final lesson (the graduation banner: "Accounting Complete! Next up: Statistics");
 * - `journey`: the final lesson of the last course (the 7-Class Complete celebration across every lesson).
 */
export type MasteryCelebration = {
  kind: "lesson" | "course" | "journey";
  /** The passing Mastery Test score, from 0 to 1. */
  score: number;
  /** The lesson just mastered. */
  lesson: { id: string; title: string; order: number };
  /** Its course. */
  course: { slug: string; code: string; title: string; order: number };
  /**
   * The lesson the primary button opens: the next lesson of the course (`lesson`), or the first lesson of the next
   * course (`course`). Null for `journey`, and whenever nothing follows.
   */
  next: {
    lessonId: string;
    lessonTitle: string;
    lessonOrder: number;
    courseSlug: string;
    courseCode: string;
    courseTitle: string;
  } | null;
  /** The learner's totals, counting the lesson just mastered. */
  totals: { masteredLessons: number; totalLessons: number; completedCourses: number; totalCourses: number };
};

type Props = {
  /** The celebration to show, or null when there is none (the modal renders nothing). */
  celebration: MasteryCelebration | null;
  /** The primary button: opens `celebration.next`, or goes back to the journey map when nothing follows. */
  onContinue: () => void;
  /** Dismissed: the close button, Escape, or the backdrop. */
  onClose: () => void;
};

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A press on a modal dialog's backdrop lands on the dialog itself, outside its box. */
function isBackdropPress(event: MouseEvent<HTMLDialogElement>): boolean {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
  );
}

/**
 * The ambient glass glow and progress bar fill of each celebration tier:
 * mastery green, graduation violet, and the brand's spectrum for the complete journey.
 */
const KIND_STYLE: Record<MasteryCelebration["kind"], { bar: string; glow: string; chip: string }> = {
  lesson: {
    bar: "bg-fin-cash",
    glow: "bg-[radial-gradient(110%_100%_at_50%_0%,color-mix(in_srgb,var(--fin-cash)_18%,transparent),transparent_72%)]",
    chip: "border-fin-cash-border/70 bg-fin-cash-bg text-fin-cash-ink",
  },
  course: {
    bar: "bg-fin-growth",
    glow: "bg-[radial-gradient(110%_100%_at_50%_0%,color-mix(in_srgb,var(--fin-growth)_18%,transparent),transparent_72%)]",
    chip: "border-fin-growth-border/70 bg-fin-growth-bg text-fin-growth-ink",
  },
  journey: {
    bar: "bg-[linear-gradient(90deg,#8ab0ff,#b080f6_50%,#e070b4)]",
    glow: "bg-[radial-gradient(70%_100%_at_18%_0%,rgba(138,176,255,0.26),transparent_70%),radial-gradient(70%_100%_at_52%_0%,rgba(176,128,246,0.22),transparent_70%),radial-gradient(70%_100%_at_86%_0%,rgba(224,112,180,0.22),transparent_70%)]",
    chip: "border-fin-growth-border/70 bg-fin-growth-bg text-fin-growth-ink",
  },
};

/** What each kind says. The primary button's label is the way on, or the way back when nothing follows. */
function copyOf(celebration: MasteryCelebration): {
  eyebrow: string;
  icon: typeof Award;
  title: ReactNode;
  summary: string;
  action: string;
} {
  const { kind, lesson, course, next, totals } = celebration;
  const back = "Back to your journey";
  if (kind === "journey") {
    return {
      eyebrow: `${totals.totalCourses}-Class Complete`,
      icon: Trophy,
      title: `All ${totals.totalCourses} classes complete!`,
      summary: `You finished the whole path with "${lesson.title}", the last lesson of ${course.title}.`,
      action: back,
    };
  }
  if (kind === "course") {
    return {
      eyebrow: "Course complete",
      icon: GraduationCap,
      title: next ? (
        <>
          {course.title} Complete! <span className="block text-[0.72em] font-medium">Next up: {next.courseTitle}</span>
        </>
      ) : (
        `${course.title} Complete!`
      ),
      summary: `You mastered "${lesson.title}", the last lesson of ${course.title}.`,
      action: next ? `Start ${next.courseTitle} →` : back,
    };
  }
  return {
    eyebrow: "Lesson mastered",
    icon: Award,
    title: `You mastered "${lesson.title}"`,
    summary: `Lesson ${lesson.order} of ${course.title} is done.`,
    action: next ? "Next Lesson →" : back,
  };
}

function Stat({ value, total, label }: { value: number; total: number; label: string }) {
  return (
    <div className="lg-glass-tile rounded-[14px] px-3.5 py-2.5">
      <p className="font-display text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[var(--ink)]">
        {value}
        <span className="text-[15px] font-medium text-[var(--muted)]"> of {total}</span>
      </p>
      <p className="mt-1 text-[12.5px] leading-snug text-[var(--muted)]">{label}</p>
    </div>
  );
}

function CelebrationDialog({
  celebration,
  onContinue,
  onClose,
}: {
  celebration: MasteryCelebration;
  onContinue: () => void;
  onClose: () => void;
}) {
  const isMobileSheet = useMediaQuery("(max-width: 639px)", false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const summaryId = useId();

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (isMobileSheet) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
      continueRef.current?.focus();
      return () => {
        if (dialog.open) dialog.close();
      };
    }
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.setAttribute("open", "");
    dialog.setAttribute("aria-modal", "true");
    continueRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = dialog.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      dialog.removeAttribute("open");
      if (opener?.isConnected) opener.focus();
    };
  }, [isMobileSheet]);

  const { kind, score, lesson, course, next, totals } = celebration;
  const style = KIND_STYLE[kind];
  const copy = copyOf(celebration);
  const Icon = copy.icon;
  const percent = Math.round(Math.min(1, Math.max(0, score)) * 100);
  const ringRadius = 17;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - percent / 100);
  const masteryPercent =
    totals.totalLessons > 0
      ? Math.min(100, Math.round((totals.masteredLessons / totals.totalLessons) * 100))
      : 0;

  const celebrationBody = (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div className={cn("flex items-center gap-3 rounded-[14px] border px-4 py-3", style.chip)}>
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            fill="none"
            aria-hidden="true"
            focusable="false"
            className="shrink-0"
          >
            <circle
              cx="22"
              cy="22"
              r={ringRadius}
              stroke="currentColor"
              strokeOpacity={0.2}
              strokeWidth="4"
            />
            <circle
              cx="22"
              cy="22"
              r={ringRadius}
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 22 22)"
              style={{ "--ring-length": `${ringCircumference}` } as CSSProperties}
              className="animate-ring-draw"
            />
          </svg>
          <div className="flex flex-col justify-center">
            <p
              data-testid="completion-score"
              className="font-display text-[30px] font-semibold leading-none tracking-[-0.03em] tabular-nums"
            >
              {percent}%
            </p>
            <p className="mt-1 text-[12.5px] leading-snug">Mastery Test score</p>
          </div>
        </div>

        {next && kind !== "journey" ? (
          <div
            data-testid="completion-next"
            className="lg-glass-tile flex min-w-0 flex-col justify-center rounded-[14px] px-3.5 py-2.5"
          >
            <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--muted)]">
              <LockOpen aria-hidden="true" className="size-3.5 shrink-0" />
              {kind === "course" ? `Unlocked: ${next.courseTitle}` : "Unlocked next"}
            </p>
            <p className="mt-1 text-[14.5px] font-medium leading-snug text-[var(--ink)]">
              Lesson {next.lessonOrder}: {next.lessonTitle}
            </p>
          </div>
        ) : (
          <div data-testid="completion-totals" className="grid grid-cols-2 gap-3">
            <Stat value={totals.masteredLessons} total={totals.totalLessons} label="lessons mastered" />
            <Stat value={totals.completedCourses} total={totals.totalCourses} label="courses complete" />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        {next && kind !== "journey" ? (
          <p data-testid="completion-totals" className="text-[13px] leading-snug text-[var(--muted)]">
            {totals.masteredLessons} of {totals.totalLessons} lessons mastered · {totals.completedCourses} of{" "}
            {totals.totalCourses} courses complete
          </p>
        ) : null}
        <div
          role="progressbar"
          aria-label="Overall mastery progress"
          aria-valuemin={0}
          aria-valuemax={totals.totalLessons}
          aria-valuenow={totals.masteredLessons}
          aria-valuetext={`${masteryPercent}% mastered`}
          className="lg-glass-progress-track h-1.5 w-full"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-500 ease-[var(--ease-spring)] motion-reduce:transition-none",
              style.bar,
            )}
            style={{ width: `${masteryPercent}%` }}
          />
        </div>
      </div>
    </div>
  );

  if (isMobileSheet) {
    return (
      <IosBottomSheet
        open
        onClose={onClose}
        title={copy.eyebrow}
        subtitle={copy.summary}
        detents={["large"]}
        initialDetent="large"
        className="pb-[calc(20px+var(--safe-bottom))]"
        footer={
          <button
            ref={continueRef}
            type="button"
            data-testid="completion-continue"
            onClick={onContinue}
            className="lg-btn-primary h-12 w-full cursor-pointer px-6 text-[15.5px] font-medium tracking-[-0.014em]"
          >
            {copy.action}
          </button>
        }
      >
        <div data-testid="course-completion-modal" data-kind={kind} className="relative flex flex-col gap-5">
          <div
            aria-hidden="true"
            className={cn("pointer-events-none absolute -inset-x-4 -top-3 h-36 rounded-t-[20px]", style.glow)}
          />
          <div className="relative">
            <p
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold",
                style.chip,
              )}
            >
              <Icon aria-hidden="true" className="size-3.5" />
              {copy.eyebrow}
            </p>
            <h3
              data-testid="completion-title"
              className="mt-3 font-display text-[clamp(22px,6vw,28px)] font-semibold leading-[1.14] tracking-[-0.025em] text-[var(--ink)]"
            >
              {copy.title}
            </h3>
            <p className="mt-2 text-[14.5px] leading-[1.5] text-[var(--ink-2)]">{copy.summary}</p>
            {kind !== "lesson" ? (
              <p className="mt-2 text-[12.5px] font-medium text-[var(--muted)]">
                Course {course.order} · {course.title} · Lesson {lesson.order}
              </p>
            ) : null}
          </div>
          {celebrationBody}
        </div>
      </IosBottomSheet>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="course-completion-modal"
      data-kind={kind}
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      closedby="any"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (!("closedBy" in event.currentTarget) && isBackdropPress(event)) onClose();
      }}
      className={cn(
        "lg-glass-sheet fixed inset-0 z-[70] m-auto h-fit max-h-[calc(var(--vvh,100dvh)-2rem-var(--safe-top)-var(--safe-bottom))] w-[min(31rem,calc(100vw-max(2rem,var(--safe-left)+var(--safe-right))))] max-w-none overflow-y-auto overscroll-contain rounded-[22px] border-0 p-0 text-[var(--ink)]",
        "backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-black/32 [@media(hover:hover)_and_(pointer:fine)]:backdrop:backdrop-blur-[4px] dark:backdrop:bg-black/48",
        "transition-[opacity,scale] duration-300 ease-out starting:open:opacity-0 motion-safe:starting:open:scale-95 motion-reduce:transition-none",
      )}
    >
      {/* Ambient top radial refraction glow illuminating the curved Liquid Glass rim organically */}
      <div
        aria-hidden="true"
        className={cn("pointer-events-none absolute inset-x-0 top-0 h-44 rounded-t-[22px]", style.glow)}
      />

      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="lg-btn-icon absolute right-3.5 top-3.5 z-10 h-11 w-11 cursor-pointer sm:size-9"
      >
        <X aria-hidden="true" className="size-4" />
      </button>

      <div className="relative flex flex-col gap-5 px-6 pb-[calc(24px+var(--safe-bottom))] pt-6 sm:px-7">
        {/* Clear of the close button. */}
        <div className="pr-10">
          <p
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold",
              style.chip,
            )}
          >
            <Icon aria-hidden="true" className="size-3.5" />
            {copy.eyebrow}
          </p>
          <h2
            id={titleId}
            data-testid="completion-title"
            className="mt-3 font-display text-[clamp(24px,5vw,30px)] font-semibold leading-[1.12] tracking-[-0.025em] text-[var(--ink)]"
          >
            {copy.title}
          </h2>
          <p id={summaryId} className="mt-2 text-[14.5px] leading-[1.5] text-[var(--ink-2)]">
            {copy.summary}
          </p>
          {kind !== "lesson" ? (
            <p className="mt-2 text-[12.5px] font-medium text-[var(--muted)]">
              Course {course.order} · {course.title} · Lesson {lesson.order}
            </p>
          ) : null}
        </div>

        {celebrationBody}

        <button
          ref={continueRef}
          type="button"
          data-testid="completion-continue"
          onClick={onContinue}
          className="lg-btn-primary h-12 w-full cursor-pointer px-6 text-[15.5px] font-medium tracking-[-0.014em]"
        >
          {copy.action}
        </button>
      </div>
    </dialog>
  );
}

/**
 * The celebration over the studio once a Mastery Test is passed: a modal dialog (`data-testid=
 * "course-completion-modal"`, `data-kind`) with the score, what the pass unlocked and one way on
 * (`data-testid="completion-continue"`). It is open exactly while `celebration` is not null.
 */
export function CourseCompletionModal({ celebration, onContinue, onClose }: Props) {
  if (!celebration) return null;
  return (
    <CelebrationDialog
      key={`${celebration.kind}:${celebration.lesson.id}`}
      celebration={celebration}
      onContinue={onContinue}
      onClose={onClose}
    />
  );
}
