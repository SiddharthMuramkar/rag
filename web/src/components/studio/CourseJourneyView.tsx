"use client";

// The /learn 7-class journey map (v2 SPEC 9.1): the courses in order with what is open, mastered and next, one
// primary button, and the Unlock All switch. Everything it shows of locks and progress is the server's journey
// (useCourseProgress): nothing here works out what is open.

import Link from "next/link";
import { useId } from "react";
import {
  ArrowRight,
  BookOpen,
  Compass,
  GraduationCap,
  Layers,
  MessagesSquare,
  RotateCw,
  TriangleAlert,
} from "lucide-react";
import { OPEN_QA_HREF } from "@/lib/course/routes";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo, swissButtonClass } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { WIDGET_NAMES, type CourseJourneySummary } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, findLesson, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";
import { CourseJourneyList, journeyCourseRows, lessonHref } from "./CourseJourneyList";
import { UnlockAllToggle } from "./UnlockAllToggle";

/** The journey's one primary link: where it leads, what it says, and the line that says which lesson that is. */
export type JourneyCta = { href: string; label: string; detail: string };

/**
 * The primary link for a journey: the recommended lesson, as "Start Course 1: Accounting" for a learner who has
 * not started anything (nothing mastered, no lesson past not_started), else "Continue: Lesson N" (N is the
 * lesson's place in its course). Null when the journey recommends nothing: every course is complete.
 */
export function journeyCta(journey: CourseJourneySummary): JourneyCta | null {
  const lessonId = journey.recommended_lesson_id;
  if (!lessonId) return null;
  const course = journey.courses.find((item) => item.lessons.some((lesson) => lesson.lesson_id === lessonId));
  const lesson = course?.lessons.find((item) => item.lesson_id === lessonId);
  if (!course || !lesson) return null;
  const lessonTitle = findLesson(lessonId)?.unit.title ?? lessonId;
  const untouched =
    journey.mastered_lessons === 0 &&
    journey.courses.every((item) => item.lessons.every((entry) => entry.status === "not_started"));
  return {
    href: lessonHref(course.slug, lessonId),
    label: untouched ? `Start Course ${course.order}: ${course.title}` : `Continue: Lesson ${lesson.order}`,
    detail: `Course ${course.order} · ${course.title} · Lesson ${lesson.order}: ${lessonTitle}`,
  };
}

/** The learner's journey through the 7 courses, with the Unlock All toggle. */
export function CourseJourneyView() {
  const { journey, journeyStatus, refreshJourney, unlockAllMode, setUnlockAllMode, lessonState } = useCourseProgress({
    serverSync: true,
  });
  const ctaDetailId = useId();
  const courses = journeyCourseRows(journey, lessonState);
  const cta = journey ? journeyCta(journey) : null;
  // The counts are the journey's; before it answers, the curriculum's own.
  const totalCourses = journey?.total_courses ?? COURSE_MODULES.length;
  const totalLessons = journey?.total_lessons ?? getTotalUnitCount();
  const overallPercent =
    journey && journey.total_lessons > 0
      ? Math.round((journey.mastered_lessons / journey.total_lessons) * 100)
      : 0;
  const waiting = journeyStatus === "idle" || journeyStatus === "loading";
  const firstCourse = courses[0];
  const firstLesson = firstCourse?.lessons[0];

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] text-[var(--ink)]">
      {/* Pinned only from 768px: on a phone it is two rows tall (the switch has its own) and scrolls away with the page. */}
      <header className="rex-glass-nav z-30 border-b border-[var(--rule)] md:sticky md:top-0">
        <div className="mx-auto flex min-h-[54px] w-full max-w-[960px] flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 sm:px-6">
          <Link
            href="/"
            aria-label="Back to Diversified home"
            className="inline-flex shrink-0 items-center rounded-full px-1 py-0.5"
          >
            <DiversifiedLogo compact />
          </Link>

          <div className="ml-auto flex items-center gap-1.5">
            {/* Secondary on purpose: the quiet pill of the studio header, beside the course path's filled button. */}
            <Link href={OPEN_QA_HREF} className={swissButtonClass("quiet-sm", "h-8 px-3 text-[13px]")}>
              <MessagesSquare aria-hidden="true" className="size-3.5" />
              <span>Free-Form Q&amp;A</span>
            </Link>
            <AuthNavControl variant="studio" />
            <ThemeToggle className="h-9 w-9 sm:h-8 sm:w-8" />
          </div>

          {/* Last in the header and in the tab order at every width: its own row on a phone, the end of the row from 768px. */}
          <UnlockAllToggle
            checked={unlockAllMode}
            onChange={setUnlockAllMode}
            className="w-full md:w-auto md:border-l md:border-[var(--rule)] md:pl-3"
          />
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-8 outline-none sm:px-6 sm:pt-10">
        <section
          aria-label="Course journey summary"
          className="rex-pane border border-[var(--rule)] p-6 shadow-[0_1px_2px_rgba(24,29,22,0.04)] sm:p-8 dark:shadow-[0_12px_32px_-20px_rgba(0,0,0,0.6)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="font-mono text-[12px] font-medium uppercase tracking-[0.1em] text-[var(--muted)]">
              {totalCourses} classes · {totalLessons} lessons · one path, in order
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href="/curriculum"
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 text-[12px] font-medium text-[var(--ink-2)] transition-[background-color,border-color,color] duration-[180ms] ease-[var(--ease-spring)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] motion-reduce:transition-none"
              >
                <BookOpen aria-hidden="true" className="size-3 text-[var(--muted)]" />
                <span>Full syllabus</span>
              </Link>
              <Link
                href="/widgets"
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 text-[12px] font-medium text-[var(--ink-2)] transition-[background-color,border-color,color] duration-[180ms] ease-[var(--ease-spring)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] motion-reduce:transition-none"
              >
                <Layers aria-hidden="true" className="size-3 text-[var(--muted)]" />
                <span>{WIDGET_NAMES.length} live widgets</span>
              </Link>
            </div>
          </div>

          <h1 className="mt-3 font-display text-[clamp(34px,5vw,52px)] font-semibold leading-[1.02] tracking-[-0.032em] text-[var(--ink)]">
            Your course journey
          </h1>

          {journey ? (
            <div className="mt-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p data-testid="journey-summary" className="text-[15.5px] leading-[1.5] text-[var(--ink-2)]">
                  {journey.mastered_lessons} of {journey.total_lessons} lessons mastered · {journey.completed_courses} of{" "}
                  {journey.total_courses} courses complete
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

              {journey.mastered_lessons === 0 ? (
                <div className="mt-4 flex items-start gap-2.5 rounded-[12px] border border-[var(--blue)]/25 bg-[var(--blue-wash)]/75 px-3.5 py-2.5 text-[13.5px] leading-[1.5] text-[var(--ink-2)]">
                  <Compass aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--blue)]" />
                  <p>
                    Start at Course 01: Accounting — zero finance background required. Every lesson teaches visually and
                    unlocks the next with a Mastery Test.
                  </p>
                </div>
              ) : null}
            </div>
          ) : waiting ? (
            <div className="mt-5">
              <p role="status" className="text-[15.5px] leading-[1.5] text-[var(--muted)]">
                Loading your progress…
              </p>
              <div aria-hidden="true" className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--track)]">
                <div className="h-full w-1/4 rounded-full bg-[var(--dim)] motion-safe:animate-pulse" />
              </div>
            </div>
          ) : null}

          {journeyStatus === "error" ? (
            <div
              role="alert"
              className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[12px] border border-fin-debt-border bg-fin-debt-bg px-4 py-3"
            >
              <p className="flex min-w-0 flex-1 items-start gap-2 text-[14px] leading-snug text-[var(--ink)]">
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fin-debt-ink" />
                <span>
                  Your progress could not be loaded.{" "}
                  {journey
                    ? "This is the journey as it was last loaded."
                    : "The classes are listed below without what is open or locked."}
                </span>
              </p>
              <button type="button" onClick={refreshJourney} className={swissButtonClass("quiet-sm", "bg-[var(--paper)]")}>
                <RotateCw aria-hidden="true" className="size-3.5" />
                Try again
              </button>
            </div>
          ) : null}

          {cta ? (
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-[var(--rule)] pt-5">
              <Link
                href={cta.href}
                data-testid="journey-primary-cta"
                aria-describedby={ctaDetailId}
                className={swissButtonClass("primary-lg")}
              >
                {cta.label}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              <p id={ctaDetailId} className="min-w-0 text-[14px] leading-snug text-[var(--muted)]">
                {cta.detail}
              </p>
            </div>
          ) : journey?.all_courses_completed ? (
            <section
              aria-label="Journey complete"
              data-testid="journey-complete"
              className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[12px] border border-fin-cash-border bg-fin-cash-bg px-5 py-4"
            >
              <GraduationCap aria-hidden="true" className="size-7 shrink-0 text-fin-cash-ink" strokeWidth={1.6} />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[20px] font-semibold leading-tight tracking-[-0.018em] text-[var(--ink)]">
                  All {journey.total_courses} classes complete
                </p>
                <p className="mt-1 text-[14px] leading-snug text-[var(--ink-2)]">
                  You mastered every one of the {journey.total_lessons} lessons. Each stays open to revisit.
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
      </main>
    </div>
  );
}
