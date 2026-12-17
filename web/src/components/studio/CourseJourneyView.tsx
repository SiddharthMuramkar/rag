"use client";

// The /learn 7-course journey map: docked 52px .lg-glass-bar header, translucent Liquid Glass hero
// with sculpted progress bar + mini progress ring, explicit course+lesson resume CTA,
// segmented course filters, 3-track course list, and Liquid Glass Unlock All switch.

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock,
  GraduationCap,
  History,
  LockOpen,
  MessagesSquare,
  MoreHorizontal,
  RotateCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { AuthNavControl, type AuthMenuItem } from "@/components/auth/AuthNavControl";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/components/workspace/cn";
import type { CourseJourneySummary } from "@/lib/a2ui/schemas";
import { BETA_VALUATOR_HREF, OPEN_QA_HREF } from "@/lib/course/routes";
import {
  COURSE_MODULES,
  findLesson,
  getCourseBySlug,
  getTotalUnitCount,
} from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";
import {
  CourseJourneyList,
  journeyCourseRows,
  lessonHref,
  type JourneyCourseRow,
} from "./CourseJourneyList";
import { ProgressExportControls } from "./ProgressExportControls";
import { UnlockAllToggle } from "./UnlockAllToggle";

/** The journey's one primary link: where it leads, what it says, and the detail line. */
export type JourneyCta = {
  href: string;
  label: string;
  detail: string;
  untouched: boolean;
  courseTitle?: string;
  duration?: string;
};

type JourneyFilter = "all" | "in_progress" | "completed";

function shortTitle(title: string): string {
  return title.split(":")[0]?.trim() || title;
}

/**
 * The primary link for a journey:
 * - New learners: "Start Lesson 1: Financial Statements"
 * - Returning learners: "Continue Accounting · Lesson 2: The Income Statement"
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
  const unit = findLesson(lessonId)?.unit;
  const lessonTitle = unit?.title ?? lessonId;
  const courseShort = getCourseBySlug(course.slug)?.shortTitle ?? course.title;
  const untouched =
    journey.mastered_lessons === 0 &&
    journey.courses.every((item) => item.lessons.every((entry) => entry.status === "not_started"));
  return {
    href: lessonHref(course.slug, lessonId),
    label: untouched
      ? `Start Lesson ${lesson.order}: ${shortTitle(lessonTitle)}`
      : `Continue ${courseShort} · Lesson ${lesson.order}: ${shortTitle(lessonTitle)}`,
    detail: `Course ${course.order} · ${course.title} · Lesson ${lesson.order}: ${lessonTitle}`,
    untouched,
    courseTitle: course.title,
    duration: unit?.duration,
  };
}

const FOCUSABLE_MENU_ITEM_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([disabled]):not([aria-disabled="true"])';

function getFocusableMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_MENU_ITEM_SELECTOR));
}

function isCourseInProgress(course: JourneyCourseRow): boolean {
  if (course.completed || course.locked) return false;
  return (
    course.masteredLessons > 0 ||
    course.lessons.some((lesson) => lesson.state === "in_progress")
  );
}

function HeroMiniProgressRing({
  percent,
  completed,
}: {
  percent: number;
  completed: boolean;
}) {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div
      aria-hidden="true"
      className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--glass-tile-bg)] shadow-[var(--glass-tile-shadow)]"
    >
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx="24"
          cy="24"
          r={radius}
          stroke="var(--glass-progress-track-bg)"
          strokeWidth="3"
        />
        {clamped > 0 ? (
          <circle
            cx="24"
            cy="24"
            r={radius}
            stroke={completed ? "var(--fin-cash)" : "var(--blue)"}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ "--ring-length": circumference } as CSSProperties}
            className="animate-ring-draw transition-[stroke-dashoffset] duration-500 ease-[var(--ease-spring)] motion-reduce:animate-none motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <span className="relative font-mono text-[11.5px] font-semibold tabular-nums text-[var(--ink)]">
        {clamped}%
      </span>
    </div>
  );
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
    worldContext,
    setWorldContext,
    lessonState,
    exportProgressJson,
    importProgressJson,
  } = useCourseProgress({ serverSync: true });

  const [moreOpen, setMoreOpen] = useState(false);
  const [unlockPending, setUnlockPending] = useState(false);
  const [unlockError, setUnlockError] = useState(false);
  const [examplesPending, setExamplesPending] = useState(false);
  const [examplesError, setExamplesError] = useState(false);
  const [courseFilter, setCourseFilter] = useState<JourneyFilter>("all");

  const ctaDetailId = useId();
  const moreMenuId = useId();
  const moreRootRef = useRef<HTMLDivElement>(null);
  const moreTriggerRef = useRef<HTMLButtonElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const focusIntentRef = useRef<"first" | "last" | null>(null);

  const totalCourses = journey?.total_courses ?? COURSE_MODULES.length;
  const totalLessons = journey?.total_lessons ?? getTotalUnitCount();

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

  const handleSetUnlockAll = useCallback(
    async (next: boolean) => {
      if (unlockPending) return;
      setUnlockPending(true);
      setUnlockError(false);
      try {
        await setUnlockAllMode(next);
      } catch (error) {
        setUnlockError(true);
        throw error;
      } finally {
        setUnlockPending(false);
      }
    },
    [setUnlockAllMode, unlockPending],
  );

  const handleToggleUnlockAll = useCallback(() => {
    void handleSetUnlockAll(!unlockAllMode).catch(() => undefined);
  }, [handleSetUnlockAll, unlockAllMode]);

  const handleEnableUnlockAll = useCallback(() => {
    void handleSetUnlockAll(true).catch(() => undefined);
  }, [handleSetUnlockAll]);

  const journeyMenuItems = useMemo<AuthMenuItem[]>(
    () => [
      {
        id: "browse-curriculum",
        label: "Browse Curriculum",
        description: `Search all ${totalLessons} lessons by topic`,
        href: "/curriculum",
        icon: <BookOpen className="h-3.5 w-3.5" />,
      },
      {
        id: "unlock-all-lessons",
        label: "Unlock all lessons",
        description: unlockAllMode
          ? `All ${totalLessons} lessons open`
          : "Jump to any course or lesson",
        icon: <LockOpen className="h-3.5 w-3.5" />,
        active: unlockAllMode,
        disabled: unlockPending,
        separatorBefore: true,
        onSelect: handleToggleUnlockAll,
      },
    ],
    [handleToggleUnlockAll, totalLessons, unlockAllMode, unlockPending],
  );

  const progressMenuContent = (
    <div className="px-1 py-0.5">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <p className="text-[11px] font-medium text-[var(--muted)]">Progress backup</p>
        {signedIn ? (
          <span className="text-[10.5px] text-fin-cash-ink">Cloud sync on</span>
        ) : null}
      </div>
      <ProgressExportControls
        variant="menu"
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

  const courses = useMemo(() => journeyCourseRows(journey, lessonState), [journey, lessonState]);
  const cta = journey ? journeyCta(journey) : null;
  const overallPercent =
    journey && journey.total_lessons > 0
      ? Math.round((journey.mastered_lessons / journey.total_lessons) * 100)
      : 0;
  const waiting = journeyStatus === "idle" || journeyStatus === "loading";
  const isNewLearner = Boolean(cta?.untouched);
  const firstCourse = courses[0];
  const firstLesson = firstCourse?.lessons[0];

  // Proportional course-boundary tick positions across the sculpted hero progress groove.
  const courseTickPercents = useMemo(() => {
    if (totalLessons <= 0 || courses.length <= 1) return [];
    const ticks: number[] = [];
    let running = 0;
    for (let i = 0; i < courses.length - 1; i += 1) {
      running += courses[i].totalLessons;
      ticks.push((running / totalLessons) * 100);
    }
    return ticks;
  }, [courses, totalLessons]);

  const inProgressCount = useMemo(
    () => courses.filter((course) => isCourseInProgress(course)).length,
    [courses],
  );
  const completedCount = useMemo(
    () => courses.filter((course) => course.completed).length,
    [courses],
  );

  const visibleCourses = useMemo(() => {
    if (courseFilter === "in_progress") {
      return courses.filter((course) => isCourseInProgress(course));
    }
    if (courseFilter === "completed") {
      return courses.filter((course) => course.completed);
    }
    return courses;
  }, [courseFilter, courses]);

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Docked 52px macOS Tahoe Liquid Glass header */}
      <header className="lg-glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-[52px] w-full max-w-[960px] items-center justify-between gap-2.5 px-4 sm:px-6">
          <Link
            href="/"
            aria-label="Back to Diversified home"
            className="inline-flex shrink-0 items-center rounded-full px-1 py-0.5"
          >
            <DiversifiedLogo compact />
          </Link>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/curriculum"
              className="lg-glass-pill hidden h-8 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink-2)] transition-[background,color] duration-150 hover:bg-[var(--glass-bg-hover)] hover:text-[var(--ink)] sm:inline-flex"
            >
              <BookOpen aria-hidden="true" className="size-3.5" />
              <span>Curriculum</span>
            </Link>

            {signedIn && (
              <Link
                href={BETA_VALUATOR_HREF}
                aria-label="Valuation workbench"
                className="lg-btn-glass h-8 gap-1.5 whitespace-nowrap px-2.5 text-[12.5px] font-medium text-[var(--ink)] sm:px-3 sm:text-[13px]"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-[var(--fin-cash)]"
                />
                <span>Valuation</span>
              </Link>
            )}

            <Link
              href={OPEN_QA_HREF}
              aria-label="Ask a Question"
              className="lg-btn-glass h-8 gap-1.5 whitespace-nowrap px-2.5 text-[12.5px] font-medium sm:px-3 sm:text-[13px]"
            >
              <MessagesSquare aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                Ask<span className="hidden min-[420px]:inline"> a Question</span>
              </span>
            </Link>

            {signedIn && (
              <Link
                href="/history"
                aria-label="History"
                className="lg-btn-glass h-8 gap-1.5 px-2.5 text-[12.5px] font-medium sm:px-3 sm:text-[13px]"
              >
                <History aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="hidden min-[480px]:inline">History</span>
              </Link>
            )}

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
                      "lg-btn-icon h-8 w-8 shrink-0",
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
                        className="lg-glass-popover w-[272px] max-w-[calc(100vw-24px)] origin-top-right overflow-hidden rounded-[16px] p-1.5 text-[var(--ink)]"
                      >
                        <div role="none" className="flex flex-col gap-0.5">
                          {journeyMenuItems.map((item, idx) => (
                            <div key={item.id} role="none">
                              {idx > 0 && item.separatorBefore ? (
                                <div role="separator" className="lg-glass-divider my-1 border-t" />
                              ) : null}
                              {item.href ? (
                                <Link
                                  href={item.href}
                                  role="menuitem"
                                  onClick={() => closeMore(false)}
                                  className="flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--fill-soft-hover)] focus-visible:bg-[var(--fill-soft-hover)] focus-visible:outline-none"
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
                                </Link>
                              ) : (
                                <button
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
                              )}
                            </div>
                          ))}
                        </div>
                        <div role="separator" className="lg-glass-divider my-1.5 border-t" />
                        <div className="px-0.5 py-0.5">{progressMenuContent}</div>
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
        className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-7 outline-none sm:px-6 sm:pt-9"
      >
        {/* Liquid Glass Journey Hero Card */}
        <section
          aria-label="Course journey summary"
          className="lg-glass-card relative overflow-hidden rounded-[22px] p-6 sm:p-8"
        >
          {/* Ambient radial accent glow behind hero glass */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-60 blur-3xl"
            style={{
              background:
                "radial-gradient(circle, color-mix(in srgb, var(--blue) 22%, transparent) 0%, color-mix(in srgb, var(--fin-cash) 12%, transparent) 55%, transparent 75%)",
            }}
          />

          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-[13px] font-medium text-[var(--muted)]">
                {totalCourses} courses · {totalLessons} lessons · step by step
              </p>

              {unlockAllMode ? (
                <div className="lg-glass-pill lg-glass-tint inline-flex flex-wrap items-center gap-2 py-1 pl-3 pr-1.5 text-[12px] font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>Free-explore mode · All {totalLessons} lessons open</span>
                  </span>
                  <button
                    type="button"
                    disabled={unlockPending}
                    onClick={handleToggleUnlockAll}
                    className="lg-btn-glass h-6 px-2.5 text-[11.5px] font-medium"
                  >
                    Guided order
                  </button>
                </div>
              ) : null}
            </div>

            <h1 className="mt-2.5 font-display text-[clamp(30px,5vw,44px)] font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--ink)]">
              Your course journey
            </h1>

            {journey && isNewLearner ? (
              <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-[var(--ink-2)]">
                Start with Accounting — no finance background needed. Every lesson teaches visually
                and unlocks the next with a short check.
              </p>
            ) : journey ? (
              <div className="mt-5 flex items-center gap-4">
                <HeroMiniProgressRing
                  percent={overallPercent}
                  completed={journey.all_courses_completed}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <p
                      data-testid="journey-summary"
                      className="text-[14.5px] font-medium leading-[1.45] text-[var(--ink-2)]"
                    >
                      {journey.mastered_lessons} of {journey.total_lessons} lessons mastered ·{" "}
                      {journey.completed_courses} of {journey.total_courses} courses complete
                    </p>
                  </div>

                  {/* Sculpted Liquid Glass progress groove with 7 proportional course boundary ticks */}
                  <div
                    role="progressbar"
                    aria-label="Overall course journey progress"
                    aria-valuemin={0}
                    aria-valuemax={journey.total_lessons}
                    aria-valuenow={journey.mastered_lessons}
                    aria-valuetext={`${overallPercent}% complete`}
                    className="lg-glass-progress-track mt-2.5 h-2.5 w-full"
                  >
                    <div
                      className={cn(
                        "lg-glass-progress-fill motion-reduce:transition-none",
                        journey.all_courses_completed && "!bg-fin-cash",
                      )}
                      style={{ width: `${overallPercent}%` }}
                    />
                    {courseTickPercents.map((tick) => (
                      <span
                        key={tick}
                        aria-hidden="true"
                        style={{ left: `${tick}%` }}
                        className="pointer-events-none absolute inset-y-0 w-px bg-[var(--paper)]/70 dark:bg-[var(--paper)]/45"
                      />
                    ))}
                  </div>
                </div>
              </div>
            ) : waiting ? (
              <div className="mt-5">
                <p role="status" className="text-[15px] leading-[1.5] text-[var(--muted)]">
                  Loading your progress…
                </p>
                <div aria-hidden="true" className="lg-glass-progress-track mt-2.5 h-2.5 w-full">
                  <div className="h-full w-1/4 rounded-full bg-[var(--dim)] motion-safe:animate-pulse" />
                </div>
              </div>
            ) : null}

            {/* Top-visible inline glass alert for journey loading failure */}
            {journeyStatus === "error" ? (
              <div
                role="alert"
                className="lg-glass-tile mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[14px] border-fin-debt-border bg-fin-debt-bg/90 px-4 py-3"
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
                      : `You can still browse all ${totalCourses} courses below.`}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={refreshJourney}
                  className="lg-btn-glass h-8 gap-1.5 px-3.5 text-[13px] font-medium"
                >
                  <RotateCw aria-hidden="true" className="size-3.5" />
                  Try again
                </button>
              </div>
            ) : null}

            {/* Top-visible inline glass alert for Unlock All request errors */}
            {unlockError ? (
              <div
                role="alert"
                className="lg-glass-tile mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border-fin-risk-border bg-fin-risk-bg/90 px-4 py-2.5"
              >
                <p className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px] leading-snug text-[var(--ink)]">
                  <TriangleAlert
                    aria-hidden="true"
                    className="size-4 shrink-0 text-fin-risk-ink"
                  />
                  <span>Couldn&apos;t update that setting right now. Please try again.</span>
                </p>
                <button
                  type="button"
                  disabled={unlockPending}
                  onClick={handleToggleUnlockAll}
                  className="lg-btn-glass h-7 gap-1.5 px-3 text-[12px] font-medium"
                >
                  <RotateCw aria-hidden="true" className="size-3" />
                  Try again
                </button>
              </div>
            ) : null}

            {/* Primary Sapphire Liquid Glass CTA */}
            {cta ? (
              <div className="mt-6 flex flex-col items-start gap-2.5">
                {!isNewLearner ? (
                  <p
                    id={ctaDetailId}
                    className="inline-flex flex-wrap items-center gap-2 text-[13px] leading-snug text-[var(--muted)]"
                  >
                    <span>{cta.detail}</span>
                    {cta.duration ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[12px] tabular-nums text-[var(--ink-2)]">
                        <Clock aria-hidden="true" className="size-3 opacity-75" />~{cta.duration}
                      </span>
                    ) : null}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={cta.href}
                    data-testid="journey-primary-cta"
                    aria-describedby={isNewLearner ? undefined : ctaDetailId}
                    className="lg-btn-primary inline-flex min-h-[46px] max-w-full items-center gap-2.5 px-5 py-2.5 text-left text-[15px] font-medium leading-snug tracking-[-0.012em]"
                  >
                    <span>{cta.label}</span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                  </Link>
                </div>
              </div>
            ) : journey?.all_courses_completed ? (
              <section
                aria-label="Journey complete"
                data-testid="journey-complete"
                className="lg-glass-tile mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[16px] border-fin-cash-border bg-fin-cash-bg/85 px-5 py-4"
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
                    You mastered every one of the {journey.total_lessons} lessons. Each stays open
                    to revisit anytime.
                  </p>
                </div>
                {firstCourse && firstLesson ? (
                  <Link
                    href={firstLesson.href}
                    data-testid="journey-complete-action"
                    className="lg-btn-primary h-10 gap-2 px-4 text-[14px] font-medium"
                  >
                    Review from Course {firstCourse.order}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                ) : null}
              </section>
            ) : null}
          </div>
        </section>

        {/* Segmented Course Filter Bar */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter courses"
            className="lg-glass-segment inline-flex items-center gap-0.5 rounded-full p-[3px]"
          >
            {(
              [
                { id: "all", label: "All", count: courses.length },
                { id: "in_progress", label: "In progress", count: inProgressCount },
                { id: "completed", label: "Completed", count: completedCount },
              ] as const
            ).map((option) => {
              const active = courseFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCourseFilter(option.id)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none",
                    active
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                  )}
                >
                  <span>{option.label}</span>
                  {option.count > 0 ? (
                    <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      {option.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {courseFilter !== "all" ? (
            <p className="text-[12.5px] tabular-nums text-[var(--muted)]">
              Showing {visibleCourses.length} of {courses.length} courses
            </p>
          ) : null}
        </div>

        {/* 7-Course Journey List OR Calm Filtered Empty State */}
        {visibleCourses.length === 0 ? (
          <div
            role="status"
            className="lg-glass-card mt-5 flex flex-col items-center rounded-[18px] px-6 py-10 text-center"
          >
            <p className="font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              {courseFilter === "completed"
                ? "No completed courses yet."
                : "No courses in progress yet."}
            </p>
            <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-[var(--muted)]">
              {courseFilter === "completed"
                ? "Master every lesson in a course to mark it complete and see it here."
                : `Start your first lesson to begin tracking progress across all ${totalCourses} courses.`}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setCourseFilter("all")}
                className="lg-btn-glass h-9 px-4 text-[13.5px] font-medium"
              >
                Show all courses
              </button>
              {cta ? (
                <Link
                  href={cta.href}
                  className="lg-btn-primary h-9 gap-1.5 px-4 text-[13.5px] font-medium"
                >
                  <span>{cta.untouched ? "Start Lesson 1" : "Resume learning"}</span>
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <CourseJourneyList
            courses={visibleCourses}
            recommendedLessonId={journey?.recommended_lesson_id ?? null}
            busy={waiting}
            onUnlockAll={!unlockAllMode ? handleEnableUnlockAll : undefined}
            unlockPending={unlockPending}
            className="mt-4"
          />
        )}

        {/* Quiet page-bottom Liquid Glass Unlock All switch */}
        <footer className="lg-glass-divider mt-12 flex flex-col items-center gap-5 border-t pt-7 text-center">
          <UnlockAllToggle
            checked={unlockAllMode}
            onChange={handleSetUnlockAll}
            totalLessons={totalLessons}
            pending={unlockPending}
            showInlineError={false}
          />
          <label className="flex flex-wrap items-center justify-center gap-2 text-sm">
            Examples for the tutor
            <select
              value={worldContext || "everyday business"}
              disabled={examplesPending}
              onChange={async (event) => {
                setExamplesPending(true);
                setExamplesError(false);
                try {
                  await setWorldContext(event.target.value);
                } catch {
                  setExamplesError(true);
                } finally {
                  setExamplesPending(false);
                }
              }}
              className="rounded-lg border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5"
            >
              <option value="everyday business">Everyday businesses</option>
              <option value="clinic">Clinic</option>
              <option value="coffee shop">Coffee shop</option>
              <option value="bike repair shop">Bike repair shop</option>
              {worldContext && !["everyday business", "clinic", "coffee shop", "bike repair shop"].includes(worldContext) ? (
                <option value={worldContext}>{worldContext}</option>
              ) : null}
            </select>
          </label>
          {examplesError ? <p role="alert">The example setting could not be saved.</p> : null}
        </footer>
      </main>
    </div>
  );
}
