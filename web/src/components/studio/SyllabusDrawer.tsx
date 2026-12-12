"use client";

import { Award, Check, GraduationCap, Lock, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/components/workspace/cn";
import type {
  CourseJourneySummary,
  LessonProgress,
  LessonView,
  StepStatus,
} from "@/lib/a2ui/schemas";
import { STATUS_LABEL, stepStatuses } from "@/lib/course/lessonFlow";
import {
  getTracksWithCourses,
  type CourseModule,
  type LessonUnit,
} from "@/lib/curriculum/curriculum";
import { courseNumber } from "./CourseJourneyList";
import { useIosScrollLock } from "@/lib/ios/useIosScrollLock";
import { IosBottomSheet, useMediaQuery } from "./IosBottomSheet";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Props = {
  open: boolean;
  activeCourse: CourseModule | null;
  activeUnitId: string | null;
  /** Server journey for consistent course/lesson lock indicators. */
  journey?: CourseJourneySummary | null;
  courseProgress: (slug: string) => { completed: number; total: number; percent: number };
  overallProgress: { completed: number; total: number; percent: number };
  onSelectUnit: (courseSlug: string, unit: LessonUnit) => void;
  onSelectCourse: (slug: string) => void;
  onClose: () => void;
  /** Saved state of a lesson, for its mastery badge and action label. */
  lessonState?: (lessonId: string) => LessonProgress | null;
  /** Live session state for the active lesson so its concept steps expand inline. */
  activeLessonView?: LessonView | null;
  activeStepId?: string | null;
  examOpen?: boolean;
  busy?: boolean;
  onSelectStep?: (stepId: string) => void;
  onOpenExam?: () => void;
};

/** What a lesson card's call to action says, from its saved state. */
export function lessonActionLabel(state: LessonProgress | null): string {
  if (!state || state.status === "not_started") return "Start lesson";
  if (state.mastered) return "Review lesson";
  return "Resume lesson";
}

function journeyLessonLocked(
  journey: CourseJourneySummary | null | undefined,
  lessonId: string,
): { locked: boolean; reason: string | null } {
  if (!journey) return { locked: false, reason: null };
  for (const course of journey.courses) {
    const match = course.lessons.find((entry) => entry.lesson_id === lessonId);
    if (match) {
      return { locked: !match.unlocked, reason: match.unlocked ? null : match.lock_reason };
    }
  }
  return { locked: false, reason: null };
}

function journeyCourseLocked(
  journey: CourseJourneySummary | null | undefined,
  courseSlug: string,
): boolean {
  if (!journey) return false;
  const match = journey.courses.find((course) => course.slug === courseSlug);
  return match ? !match.unlocked : false;
}

/**
 * Collapsible Apple Liquid Glass Course Syllabus drawer.
 * Condenses sibling lessons to calm 2-line rows and expands the active lesson inline
 * with its concept steps and Mastery Test so learners can orient and jump directly.
 */
export function SyllabusDrawer({
  open,
  activeCourse,
  activeUnitId,
  journey = null,
  courseProgress,
  overallProgress,
  onSelectUnit,
  onSelectCourse,
  onClose,
  lessonState,
  activeLessonView = null,
  activeStepId = null,
  examOpen = false,
  busy = false,
  onSelectStep,
  onOpenExam,
}: Props) {
  const activeSlug = activeCourse?.slug ?? null;
  const isMobileSheet = useMediaQuery("(max-width: 767px)", false);
  const [viewChoice, setViewChoice] = useState<{
    courseSlug: string | null;
    view: "units" | "courses";
  } | null>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useIosScrollLock(open && !isMobileSheet);

  const defaultView = activeCourse ? "units" : "courses";
  const view =
    viewChoice !== null && viewChoice.courseSlug === activeSlug ? viewChoice.view : defaultView;
  const setView = (nextView: "units" | "courses") =>
    setViewChoice({ courseSlug: activeSlug, view: nextView });

  const restoreTriggerFocus = useCallback(() => {
    const breadcrumb = document.getElementById("lesson-breadcrumb-trigger");
    if (breadcrumb instanceof HTMLElement) {
      breadcrumb.focus();
    } else if (previousFocusRef.current?.isConnected) {
      previousFocusRef.current.focus();
    }
    previousFocusRef.current = null;
  }, []);

  const dismissWithFocusRestore = useCallback(() => {
    onClose();
    restoreTriggerFocus();
  }, [onClose, restoreTriggerFocus]);

  useEffect(() => {
    if (!open || isMobileSheet) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        dismissWithFocusRestore();
        return;
      }
      if (event.key !== "Tab") return;
      const root = drawerRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = root.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isMobileSheet, dismissWithFocusRestore]);

  if (!open) return null;

  const tracks = getTracksWithCourses();
  const activeProg = activeCourse ? courseProgress(activeCourse.slug) : null;

  const progressAndViewHeader = (
    <div className="lg-glass-divider shrink-0 border-b px-4 py-3">
      <div className="flex items-center justify-between text-[12px]">
        <span className="font-medium text-[var(--muted)]">Overall progress</span>
        <span className="tabular-nums font-medium text-[var(--ink)]">
          {overallProgress.completed} / {overallProgress.total} lessons
        </span>
      </div>
      <div className="lg-glass-progress-track mt-2 h-[5px] w-full">
        <div
          className="lg-glass-progress-fill motion-reduce:transition-none"
          style={{ width: `${overallProgress.percent}%` }}
        />
      </div>

      {activeCourse ? (
        <div className="lg-glass-segment mt-3 grid grid-cols-2 gap-0.5 rounded-full p-[3px]">
          <button
            type="button"
            onClick={() => setView("units")}
            className={cn(
              "min-h-[44px] cursor-pointer rounded-full text-[12.5px] font-medium transition-[background-color,border-color,color,box-shadow] duration-150 motion-reduce:transition-none md:min-h-0 md:h-7 md:text-[12px]",
              view === "units"
                ? "lg-glass-segment-active text-[var(--ink)]"
                : "border border-transparent text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
            )}
          >
            This course
          </button>
          <button
            type="button"
            onClick={() => setView("courses")}
            className={cn(
              "min-h-[44px] cursor-pointer rounded-full text-[12.5px] font-medium transition-[background-color,border-color,color,box-shadow] duration-150 motion-reduce:transition-none md:min-h-0 md:h-7 md:text-[12px]",
              view === "courses"
                ? "lg-glass-segment-active text-[var(--ink)]"
                : "border border-transparent text-[var(--muted)] [@media(hover:hover)]:hover:text-[var(--ink)]",
            )}
          >
            All 7 courses
          </button>
        </div>
      ) : null}
    </div>
  );

  const syllabusBody = (
    <div className={cn(!isMobileSheet && "studio-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5")}>
      {view === "units" && activeCourse ? (
        <div className="flex flex-col gap-3">
          <div className="lg-glass-tile rounded-[14px] p-3.5">
            <div className="flex items-center justify-between text-[12px] text-[var(--muted)]">
              <span>Course {courseNumber(activeCourse.order)}</span>
              <span className="tabular-nums">
                {activeProg?.completed ?? 0}/{activeProg?.total ?? activeCourse.units.length}{" "}
                mastered
              </span>
            </div>
            <h3 className="mt-1 font-display text-[17px] font-semibold leading-snug text-[var(--ink)]">
              {activeCourse.title}
            </h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
              {activeCourse.tagline}
            </p>
          </div>

          <ol className="flex flex-col gap-1.5">
            {activeCourse.units.map((unit) => {
              const active = activeUnitId === unit.id;
              const saved = lessonState?.(unit.id) ?? null;
              const lockInfo = journeyLessonLocked(journey, unit.id);

              if (active) {
                const statuses = stepStatuses(unit, activeLessonView, saved);
                const started =
                  Boolean(activeLessonView) || (saved !== null && saved.status !== "not_started");
                const examUnlocked =
                  activeLessonView?.exam_unlocked ?? saved?.exam_unlocked ?? false;
                const mastered = saved?.mastered ?? false;
                const examStatus: StepStatus = mastered
                  ? "completed"
                  : examUnlocked
                    ? "active"
                    : "locked";
                const examLabel = mastered
                  ? "mastered"
                  : examUnlocked
                    ? "unlocked"
                    : "locked";

                return (
                  <li key={unit.id}>
                    <div className="lg-glass-tile lg-glass-tile-active overflow-hidden rounded-[14px]">
                      <button
                        type="button"
                        onClick={() => onSelectUnit(activeCourse.slug, unit)}
                        className="flex min-h-[44px] w-full cursor-pointer flex-col p-3 text-left transition-colors duration-150 [@media(hover:hover)]:hover:bg-[var(--glass-tile-hover)]/40"
                      >
                        <span className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                          <span className="font-medium text-[var(--blue)]">
                            Lesson {unit.order}
                          </span>
                          <span>{unit.duration}</span>
                        </span>
                        <span className="mt-0.5 text-[13.5px] font-semibold leading-snug text-[var(--ink)]">
                          {unit.title}
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-2">
                          {lockInfo.locked ? (
                            <span className="text-[11.5px] text-[var(--muted)]">Locked</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--blue)]">
                              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              <span>{lessonActionLabel(saved)}</span>
                            </span>
                          )}
                          {saved?.mastered ? (
                            <span
                              data-mastered="true"
                              className="inline-flex items-center gap-1 rounded-full border border-fin-cash-border bg-fin-cash-bg px-2 py-px text-[11px] font-semibold text-fin-cash-ink"
                            >
                              <Award className="h-3 w-3" aria-hidden="true" />
                              Mastered {Math.round(saved.best_score * 100)}%
                            </span>
                          ) : saved && saved.attempts > 0 ? (
                            <span className="rounded-full border border-fin-debt-border bg-fin-debt-bg px-2 py-px text-[11px] font-semibold text-fin-debt-ink">
                              Best {Math.round(saved.best_score * 100)}%
                            </span>
                          ) : null}
                        </span>
                        {lockInfo.locked && lockInfo.reason ? (
                          <span className="mt-1 text-[11.5px] leading-snug text-[var(--muted)]">
                            {lockInfo.reason}
                          </span>
                        ) : null}
                      </button>

                      {/* Active lesson concept steps + Mastery Test expanded inline */}
                      <div className="lg-glass-divider border-t px-2 py-2">
                        <ol className="flex flex-col gap-0.5" aria-label="Active lesson steps">
                          {unit.steps.map((step, index) => {
                            const status = statuses[step.id] ?? "locked";
                            const isCurrent = step.id === activeStepId && !examOpen;
                            const reachable =
                              status !== "locked" || (!started && index === 0);
                            const isDisabled =
                              !reachable || busy || lockInfo.locked || !onSelectStep;
                            return (
                              <li key={step.id}>
                                <button
                                  type="button"
                                  data-step-status={status}
                                  aria-current={isCurrent ? "step" : undefined}
                                  aria-label={`Step ${index + 1}: ${step.title} (${STATUS_LABEL[status]})`}
                                  disabled={isDisabled}
                                  onClick={() => {
                                    onSelectStep?.(step.id);
                                    onClose();
                                  }}
                                  className={cn(
                                    "flex min-h-[44px] w-full items-center gap-2 rounded-[10px] px-2 py-2 text-left transition-colors duration-150 motion-reduce:transition-none md:min-h-0 md:items-start md:py-1.5",
                                    isCurrent
                                      ? "bg-[var(--blue-wash)] text-[var(--ink)]"
                                      : "enabled:cursor-pointer [@media(hover:hover)]:enabled:hover:bg-[var(--glass-tile-hover)]",
                                    isDisabled && "cursor-not-allowed opacity-55",
                                  )}
                                >
                                  <SyllabusStepBadge
                                    index={index}
                                    status={status}
                                    active={isCurrent}
                                  />
                                  <span className="min-w-0 flex-1 pt-0.5 text-[12.5px] font-medium leading-snug text-[var(--ink)]">
                                    {step.title}
                                  </span>
                                </button>
                              </li>
                            );
                          })}

                          <li className="mt-0.5">
                            <button
                              type="button"
                              data-step-status={examStatus}
                              aria-current={examOpen ? "step" : undefined}
                              aria-label={`Mastery Test (${examLabel})`}
                              disabled={!examUnlocked || busy || lockInfo.locked || !onOpenExam}
                              onClick={() => {
                                onOpenExam?.();
                                onClose();
                              }}
                              className={cn(
                                "flex min-h-[44px] w-full items-center gap-2 rounded-[10px] px-2 py-2 text-left transition-colors duration-150 motion-reduce:transition-none md:min-h-0 md:py-1.5",
                                examOpen
                                  ? "bg-[var(--blue-wash)] text-[var(--ink)]"
                                  : "enabled:cursor-pointer [@media(hover:hover)]:enabled:hover:bg-[var(--glass-tile-hover)]",
                                (!examUnlocked || busy || lockInfo.locked || !onOpenExam) &&
                                  "cursor-not-allowed opacity-55",
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "inline-flex size-5 shrink-0 items-center justify-center rounded-full",
                                  mastered
                                    ? "bg-fin-cash-bg text-fin-cash-ink"
                                    : examUnlocked || examOpen
                                      ? "bg-fin-growth-bg text-fin-growth-ink"
                                      : "bg-[var(--fill-soft)] text-[var(--muted)]",
                                )}
                              >
                                {mastered ? (
                                  <Check className="size-3" strokeWidth={2.5} />
                                ) : (
                                  <GraduationCap className="size-3" />
                                )}
                              </span>
                              <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug text-[var(--ink)]">
                                Mastery Test
                              </span>
                              {mastered && saved ? (
                                <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-fin-cash-ink">
                                  {Math.round(saved.best_score * 100)}%
                                </span>
                              ) : null}
                            </button>
                          </li>
                        </ol>
                      </div>
                    </div>
                  </li>
                );
              }

              // Calm, scannable row for non-active lessons with inline lock reason for touch screens
              return (
                <li key={unit.id}>
                  <button
                    type="button"
                    onClick={() => onSelectUnit(activeCourse.slug, unit)}
                    title={lockInfo.locked && lockInfo.reason ? lockInfo.reason : undefined}
                    className={cn(
                      "lg-glass-tile flex min-h-[48px] w-full cursor-pointer items-start gap-2.5 rounded-[14px] px-3 py-2.5 text-left transition-[background-color,border-color,box-shadow,opacity] duration-150 motion-reduce:transition-none",
                      lockInfo.locked && "opacity-75 [@media(hover:hover)]:hover:opacity-100",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums",
                        saved?.mastered
                          ? "border border-fin-cash-border/60 bg-fin-cash-bg text-fin-cash-ink"
                          : "bg-[var(--fill-soft)] text-[var(--muted)]",
                      )}
                    >
                      {saved?.mastered ? (
                        <Check className="size-3.5" strokeWidth={2.5} />
                      ) : lockInfo.locked ? (
                        <Lock className="size-3 text-[var(--faint)]" />
                      ) : (
                        String(unit.order).padStart(2, "0")
                      )}
                    </span>

                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-[13.5px] font-semibold leading-snug text-[var(--ink)]">
                        {unit.title}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[var(--muted)]">
                        <span>{unit.duration}</span>
                        {saved?.mastered ? (
                          <span
                            data-mastered="true"
                            className="inline-flex items-center gap-1 rounded-full border border-fin-cash-border bg-fin-cash-bg px-2 py-px text-[11px] font-semibold text-fin-cash-ink"
                          >
                            <Award className="h-2.5 w-2.5" aria-hidden="true" />
                            Mastered {Math.round(saved.best_score * 100)}%
                          </span>
                        ) : saved && saved.attempts > 0 ? (
                          <span className="rounded-full border border-fin-debt-border bg-fin-debt-bg px-2 py-px text-[11px] font-semibold text-fin-debt-ink">
                            Best {Math.round(saved.best_score * 100)}%
                          </span>
                        ) : lockInfo.locked ? (
                          <span className="text-[var(--faint)]">Locked</span>
                        ) : saved && saved.status !== "not_started" ? (
                          <span className="font-medium text-[var(--blue)]">In progress</span>
                        ) : null}
                      </span>
                      {lockInfo.locked && lockInfo.reason ? (
                        <span
                          data-testid="syllabus-lock-reason"
                          className="text-[11.5px] leading-snug text-[var(--muted)]"
                        >
                          {lockInfo.reason}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {tracks.map(({ track, courses }) => (
            <section key={track.id}>
              <p className="mb-2 text-[12px] font-semibold text-[var(--muted)]">
                {track.label}
              </p>
              <ul className="flex flex-col gap-1.5">
                {courses.map((course) => {
                  const prog = courseProgress(course.slug);
                  const selected = activeCourse?.slug === course.slug;
                  const courseDone = prog.total > 0 && prog.completed === prog.total;
                  const locked = journeyCourseLocked(journey, course.slug);
                  return (
                    <li key={course.slug}>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCourse(course.slug);
                          setView("units");
                        }}
                        className={cn(
                          "lg-glass-tile flex min-h-[48px] w-full cursor-pointer flex-col gap-1.5 rounded-[14px] px-3.5 py-2.5 text-left transition-[background-color,border-color,box-shadow,opacity] duration-150 motion-reduce:transition-none",
                          selected
                            ? "lg-glass-tile-active"
                            : locked
                              ? "opacity-75 [@media(hover:hover)]:hover:opacity-100"
                              : null,
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="font-mono tabular-nums">
                              {courseNumber(course.order)}
                            </span>
                            {locked ? (
                              <Lock
                                className="h-3 w-3 text-[var(--faint)]"
                                aria-label="Locked"
                              />
                            ) : null}
                          </span>
                          <span className="tabular-nums">
                            {prog.completed}/{prog.total}
                          </span>
                        </div>
                        <span className="text-[13.5px] font-semibold text-[var(--ink)]">
                          {course.title}
                        </span>
                        <div
                          aria-hidden="true"
                          className="lg-glass-progress-track mt-0.5 h-[3px] w-full"
                        >
                          <div
                            className={cn(
                              "h-full rounded-full transition-[width] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
                              courseDone ? "bg-fin-cash" : "bg-[var(--blue)]",
                            )}
                            style={{ width: `${prog.percent}%` }}
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );

  if (isMobileSheet) {
    return (
      <IosBottomSheet
        open={open}
        onClose={dismissWithFocusRestore}
        title="Syllabus"
        subtitle={`${overallProgress.completed} / ${overallProgress.total} lessons`}
        closeLabel="Close syllabus"
        detents={["medium", "large"]}
        initialDetent="large"
      >
        <aside aria-label="Course syllabus" className="flex flex-col gap-3">
          {progressAndViewHeader}
          {syllabusBody}
        </aside>
      </IosBottomSheet>
    );
  }

  return (
    <>
      {/* Unified translucent overlay scrim */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="lg-scrim fixed inset-0 z-40 transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
      />

      <aside
        ref={drawerRef}
        aria-label="Course syllabus"
        className="lg-glass-sheet fixed top-[max(8px,var(--safe-top))] bottom-[max(8px,var(--safe-bottom))] left-[max(8px,var(--safe-left))] z-50 flex w-[min(336px,calc(100vw-max(16px,var(--safe-left)+var(--safe-right))))] shrink-0 flex-col overflow-hidden rounded-[20px] text-[var(--ink)] starting:-translate-x-4 starting:opacity-0"
      >
        {/* Top bar */}
        <div className="lg-glass-divider flex h-[50px] shrink-0 items-center justify-between border-b px-4">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Syllabus
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close syllabus"
            onClick={dismissWithFocusRestore}
            className="lg-btn-icon h-11 w-11 md:h-8 md:w-8"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {progressAndViewHeader}
        {syllabusBody}
      </aside>
    </>
  );
}

function SyllabusStepBadge({
  index,
  status,
  active,
}: {
  index: number;
  status: StepStatus;
  active: boolean;
}) {
  if (status === "completed") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-fin-cash-bg text-fin-cash-ink"
      >
        <Check className="size-3" strokeWidth={2.5} />
      </span>
    );
  }
  if (status === "needs_review") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-fin-debt-bg"
      >
        <span className="size-1.5 rounded-full bg-fin-debt" />
      </span>
    );
  }
  if (active) {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--blue-wash)] ring-1 ring-[var(--blue)]/35"
      >
        <span className="size-1.5 rounded-full bg-[var(--blue)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] font-mono text-[10.5px] font-medium tabular-nums text-[var(--muted)]"
    >
      {index + 1}
    </span>
  );
}
