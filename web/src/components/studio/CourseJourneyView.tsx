"use client";

// The /learn 7-course journey map: calm 52px Liquid Glass header, focused hero card,
// numbered courses 01–07 without institutional codes, and quiet Unlock All controls
// in the Account/More menu + page bottom.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  ArrowRight,
  Check,
  GraduationCap,
  LockOpen,
  MessagesSquare,
  MoreHorizontal,
  RotateCw,
  TriangleAlert,
} from "lucide-react";
import { AuthNavControl, type AuthMenuItem } from "@/components/auth/AuthNavControl";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { DiversifiedLogo, swissButtonClass } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/components/workspace/cn";
import type { CourseJourneySummary } from "@/lib/a2ui/schemas";
import { OPEN_QA_HREF } from "@/lib/course/routes";
import { COURSE_MODULES, findLesson, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";
import { CourseJourneyList, journeyCourseRows, lessonHref } from "./CourseJourneyList";
import { ProgressExportControls } from "./ProgressExportControls";

/** The journey's one primary link: where it leads, what it says, and the detail line. */
export type JourneyCta = { href: string; label: string; detail: string; untouched: boolean };

function shortTitle(title: string): string {
  return title.split(":")[0]?.trim() || title;
}

/**
 * The primary link for a journey:
 * - New learners: "Start Lesson 1: Financial Statements"
 * - Returning learners: "Continue: Lesson N"
 * - Complete journey: null
 */
export function journeyCta(journey: CourseJourneySummary): JourneyCta | null {
  const lessonId = journey.recommended_lesson_id;
  if (!lessonId) return null;
  const course = journey.courses.find((item) =>
    item.lessons.some((lesson) => lesson.lesson_id === lessonId),
  );
  const lesson = course?.lessons.find((item) => item.lesson_id === lessonId);
  if (!course || !lesson) return null;
  const lessonTitle = findLesson(lessonId)?.unit.title ?? lessonId;
  const untouched =
    journey.mastered_lessons === 0 &&
    journey.courses.every((item) => item.lessons.every((entry) => entry.status === "not_started"));
  return {
    href: lessonHref(course.slug, lessonId),
    label: untouched
      ? `Start Lesson ${lesson.order}: ${shortTitle(lessonTitle)}`
      : `Continue: Lesson ${lesson.order}`,
    detail: `Course ${course.order} · ${course.title} · Lesson ${lesson.order}: ${lessonTitle}`,
    untouched,
  };
}

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

/** The learner's calm 7-course journey map at `/learn`. */
export function CourseJourneyView() {
  const auth = useDiversifiedAuth();
  const signedIn = auth.enabled && Boolean(auth.user);

  const {
    journey,
    journeyStatus,
    refreshJourney,
    unlockAllMode,
    setUnlockAllMode,
    lessonState,
    exportProgressJson,
    importProgressJson,
  } = useCourseProgress({ serverSync: true });

  const [moreOpen, setMoreOpen] = useState(false);
  const [unlockPending, setUnlockPending] = useState(false);
  const [unlockError, setUnlockError] = useState(false);

  const ctaDetailId = useId();
  const moreMenuId = useId();
  const moreRootRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const closeMore = useCallback((restoreFocus = false) => {
    setMoreOpen(false);
    focusIntentRef.current = null;
    if (restoreFocus) moreTriggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const items = getFocusableMenuItems(moreMenuRef.current);
    if (items.length > 0) {
      const target = focusIntentRef.current === "last" ? items[items.length - 1] : items[0];
      target?.focus();
    }
    focusIntentRef.current = null;

    const handlePointerDown = (event: PointerEvent) => {
      if (moreRootRef.current && !moreRootRef.current.contains(event.target as Node)) {
        closeMore(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMore(true);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [moreOpen, closeMore]);

  const handleToggleUnlockAll = useCallback(() => {
    if (unlockPending) return;
    setUnlockPending(true);
    setUnlockError(false);
    setUnlockAllMode(!unlockAllMode)
      .catch(() => setUnlockError(true))
      .finally(() => setUnlockPending(false));
  }, [setUnlockAllMode, unlockAllMode, unlockPending]);

  const journeyMenuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "unlock-all-lessons",
        label: "Unlock all lessons",
        description: unlockAllMode ? "All 45 lessons open" : "Jump to any course or lesson",
        icon: <LockOpen className="h-3.5 w-3.5" />,
        active: unlockAllMode,
        disabled: unlockPending,
        onSelect: handleToggleUnlockAll,
      },
    ],
    [handleToggleUnlockAll, unlockAllMode, unlockPending],
  );

  const progressMenuContent = (
    <div className="px-1.5 py-1">
      <p className="mb-1.5 text-[11px] font-medium text-[var(--muted)]">Local progress backup</p>
      <ProgressExportControls
        exportProgressJson={exportProgressJson}
        importProgressJson={importProgressJson}
      />
    </div>
  );

  function handleMoreTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusIntentRef.current = "first";
      setMoreOpen(true);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusIntentRef.current = "last";
      setMoreOpen(true);
    } else if (event.key === "Escape" && moreOpen) {
      event.preventDefault();
      closeMore(true);
    }
  }

  function handleMoreMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMore(true);
      return;
    }
    if (event.key === "Tab") {
      closeMore(false);
      return;
    }
    const items = getFocusableMenuItems(moreMenuRef.current);
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[currentIndex < 0 ? 0 : (currentIndex + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[currentIndex <= 0 ? items.length - 1 : currentIndex - 1]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  const courses = journeyCourseRows(journey, lessonState);
  const cta = journey ? journeyCta(journey) : null;
  const totalCourses = journey?.total_courses ?? COURSE_MODULES.length;
  const totalLessons = journey?.total_lessons ?? getTotalUnitCount();
  const overallPercent =
    journey && journey.total_lessons > 0
      ? Math.round((journey.mastered_lessons / journey.total_lessons) * 100)
      : 0;
  const waiting = journeyStatus === "idle" || journeyStatus === "loading";
  const isNewLearner = Boolean(cta?.untouched);
  const firstCourse = courses[0];
  const firstLesson = firstCourse?.lessons[0];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Minimal 52px Apple Liquid Glass floating header */}
      <header className="lg-glass sticky top-0 z-30">
        <div className="mx-auto flex h-[52px] w-full max-w-[960px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            aria-label="Back to Diversified home"
            className="inline-flex shrink-0 items-center rounded-full px-1 py-0.5"
          >
            <DiversifiedLogo compact />
          </Link>

          <div className="flex items-center gap-1.5">
            <Link
              href={OPEN_QA_HREF}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
            >
              <MessagesSquare aria-hidden="true" className="size-3.5" />
              <span>Ask a Question</span>
            </Link>

            {signedIn ? (
              <AuthNavControl
                variant="studio"
                returnTo="/learn"
                extraMenuItems={journeyMenuItems}
                extraMenuContent={progressMenuContent}
              />
            ) : (
              <>
                <AuthNavControl variant="studio" returnTo="/learn" />
                <ThemeToggle className="h-8 w-8" />

                <div ref={moreRootRef} className="relative inline-flex items-center">
                  <button
                    ref={moreTriggerRef}
                    type="button"
                    aria-label="Journey options"
                    aria-haspopup="menu"
                    aria-expanded={moreOpen}
                    aria-controls={moreOpen ? moreMenuId : undefined}
                    onClick={() => {
                      if (moreOpen) closeMore(false);
                      else {
                        focusIntentRef.current = "first";
                        setMoreOpen(true);
                      }
                    }}
                    onKeyDown={handleMoreTriggerKeyDown}
                    className={cn(
                      "lg-glass-pill inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-[var(--ink-2)] transition-[background-color,color,transform] duration-150 hover:text-[var(--ink)] active:scale-[0.95] motion-reduce:transition-none motion-reduce:active:scale-100",
                      moreOpen && "text-[var(--ink)] ring-1 ring-[var(--line-strong)]",
                    )}
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {moreOpen ? (
                    <div className="absolute right-0 top-full z-50 mt-2">
                      <div
                        ref={moreMenuRef}
                        id={moreMenuId}
                        role="menu"
                        aria-label="Journey options"
                        onKeyDown={handleMoreMenuKeyDown}
                        className="lg-glass-sheet w-[264px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[16px] p-1.5 text-[var(--ink)]"
                      >
                        <div role="none" className="flex flex-col gap-0.5">
                          {journeyMenuItems.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={Boolean(item.active)}
                              disabled={item.disabled}
                              onClick={() => {
                                if (item.disabled) return;
                                closeMore(false);
                                item.onSelect?.();
                              }}
                              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--fill-soft-hover)] focus-visible:bg-[var(--fill-soft-hover)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              {item.icon ? (
                                <span
                                  aria-hidden="true"
                                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center opacity-80"
                                >
                                  {item.icon}
                                </span>
                              ) : null}
                              <span className="min-w-0 flex-1">
                                <span className="block truncate leading-snug">{item.label}</span>
                                {item.description ? (
                                  <span className="mt-0.5 block truncate text-[11.5px] font-normal leading-snug text-[var(--muted)]">
                                    {item.description}
                                  </span>
                                ) : null}
                              </span>
                              {item.active ? (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]"
                                  aria-hidden="true"
                                />
                              ) : null}
                            </button>
                          ))}
                        </div>
                        <div role="separator" className="my-1 h-px bg-[var(--rule)]" />
                        <div className="px-1 py-1">{progressMenuContent}</div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-8 outline-none sm:px-6 sm:pt-10"
      >
        <section
          aria-label="Course journey summary"
          className="rex-pane border border-[var(--rule)] p-6 shadow-[0_1px_2px_rgba(24,29,22,0.04)] sm:p-8 dark:shadow-[0_12px_32px_-20px_rgba(0,0,0,0.6)]"
        >
          <p className="text-[13px] font-medium text-[var(--muted)]">
            {totalCourses} courses · {totalLessons} lessons · step by step
          </p>

          <h1 className="mt-2 font-display text-[clamp(32px,5vw,46px)] font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--ink)]">
            Your course journey
          </h1>

          {journey && isNewLearner ? (
            <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-[var(--ink-2)]">
              Start with Accounting — no finance background needed. Every lesson teaches visually
              and unlocks the next with a short check.
            </p>
          ) : journey ? (
            <div className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p
                  data-testid="journey-summary"
                  className="text-[15px] leading-[1.5] text-[var(--ink-2)]"
                >
                  {journey.mastered_lessons} of {journey.total_lessons} lessons mastered ·{" "}
                  {journey.completed_courses} of {journey.total_courses} courses complete
                </p>
                <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--ink)]">
                  {overallPercent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Overall course journey progress"
                aria-valuemin={0}
                aria-valuemax={journey.total_lessons}
                aria-valuenow={journey.mastered_lessons}
                aria-valuetext={`${overallPercent}% complete`}
                className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--track)]"
              >
                <div
                  className={
                    journey.all_courses_completed
                      ? "h-full rounded-full bg-fin-cash transition-[width] duration-500 ease-[var(--ease-spring)] motion-reduce:transition-none"
                      : "h-full rounded-full bg-[var(--blue)] transition-[width] duration-500 ease-[var(--ease-spring)] motion-reduce:transition-none"
                  }
                  style={{ width: `${overallPercent}%` }}
                />
              </div>
            </div>
          ) : waiting ? (
            <div className="mt-5">
              <p role="status" className="text-[15px] leading-[1.5] text-[var(--muted)]">
                Loading your progress…
              </p>
              <div
                aria-hidden="true"
                className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--track)]"
              >
                <div className="h-full w-1/4 rounded-full bg-[var(--dim)] motion-safe:animate-pulse" />
              </div>
            </div>
          ) : null}

          {journeyStatus === "error" ? (
            <div
              role="alert"
              className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[14px] border border-fin-debt-border bg-fin-debt-bg px-4 py-3"
            >
              <p className="flex min-w-0 flex-1 items-start gap-2 text-[14px] leading-snug text-[var(--ink)]">
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-fin-debt-ink"
                />
                <span>
                  We couldn&apos;t load your saved progress right now.{" "}
                  {journey
                    ? "Showing your last loaded journey."
                    : "You can still browse all 7 courses below."}
                </span>
              </p>
              <button
                type="button"
                onClick={refreshJourney}
                className={swissButtonClass("quiet-sm", "bg-[var(--paper)]")}
              >
                <RotateCw aria-hidden="true" className="size-3.5" />
                Try again
              </button>
            </div>
          ) : null}

          {cta ? (
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2.5">
              <Link
                href={cta.href}
                data-testid="journey-primary-cta"
                aria-describedby={isNewLearner ? undefined : ctaDetailId}
                className={swissButtonClass("primary-lg")}
              >
                {cta.label}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              {!isNewLearner ? (
                <p id={ctaDetailId} className="min-w-0 text-[14px] leading-snug text-[var(--muted)]">
                  {cta.detail}
                </p>
              ) : null}
            </div>
          ) : journey?.all_courses_completed ? (
            <section
              aria-label="Journey complete"
              data-testid="journey-complete"
              className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[14px] border border-fin-cash-border bg-fin-cash-bg px-5 py-4"
            >
              <GraduationCap
                aria-hidden="true"
                className="size-7 shrink-0 text-fin-cash-ink"
                strokeWidth={1.6}
              />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[20px] font-semibold leading-tight tracking-[-0.018em] text-[var(--ink)]">
                  All {journey.total_courses} courses complete
                </p>
                <p className="mt-1 text-[14px] leading-snug text-[var(--ink-2)]">
                  You mastered every one of the {journey.total_lessons} lessons. Each stays open to
                  revisit anytime.
                </p>
              </div>
              {firstCourse && firstLesson ? (
                <Link
                  href={firstLesson.href}
                  data-testid="journey-complete-action"
                  className={swissButtonClass("primary-sm")}
                >
                  Review from Course {firstCourse.order}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              ) : null}
            </section>
          ) : null}
        </section>

        <CourseJourneyList
          courses={courses}
          recommendedLessonId={journey?.recommended_lesson_id ?? null}
          busy={waiting}
          className="mt-7"
        />

        {/* Quiet page-bottom Unlock All option */}
        <footer className="mt-10 flex flex-col items-center gap-2 border-t border-[var(--rule)] pt-6 text-center">
          <button
            type="button"
            role="switch"
            aria-checked={unlockAllMode}
            aria-disabled={unlockPending || undefined}
            data-testid="unlock-all-toggle"
            onClick={handleToggleUnlockAll}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-[13.5px] font-medium text-[var(--muted)] transition-colors hover:bg-[var(--fill-soft)] hover:text-[var(--ink)]"
          >
            <LockOpen aria-hidden="true" className="size-3.5" />
            <span>
              {unlockAllMode
                ? "All 45 lessons unlocked · Return to guided order"
                : "Already know the basics? Unlock all lessons"}
            </span>
          </button>
          {unlockError ? (
            <p role="alert" className="text-[12.5px] text-[var(--danger)]">
              Couldn&apos;t update that setting right now. Please try again.
            </p>
          ) : null}
        </footer>
      </main>
    </div>
  );
}
