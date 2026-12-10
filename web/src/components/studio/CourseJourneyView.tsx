"use client";

// The /learn 7-class journey map (v2 SPEC 9.1): the courses in order with what is open, mastered and next, one
// primary button, and the Unlock All switch. Everything it shows of locks and progress is the server's journey
// (useCourseProgress): nothing here works out what is open.

import Link from "next/link";
import { useId } from "react";
import { ArrowRight, GraduationCap, MessagesSquare, RotateCw, TriangleAlert } from "lucide-react";
import { OPEN_QA_HREF } from "@/app/learn/LearnStudioClient";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { DiversifiedLogo, swissButtonClass } from "@/components/brand/BrandMark";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import type { CourseJourneySummary } from "@/lib/a2ui/schemas";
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

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-10 outline-none sm:px-6">
        <p className="font-mono text-[12px] font-medium uppercase tracking-[0.1em] text-[var(--muted)]">
          {totalCourses} classes · {totalLessons} lessons · one path, in order
        </p>
        <h1 className="mt-3 font-display text-[clamp(34px,5vw,52px)] font-semibold leading-[1.02] tracking-[-0.032em]">
          Your course journey
        </h1>

        {journey ? (
          <p data-testid="journey-summary" className="mt-4 text-[16px] leading-[1.5] text-[var(--ink-2)]">
            {journey.mastered_lessons} of {journey.total_lessons} lessons mastered · {journey.completed_courses} of{" "}
            {journey.total_courses} courses complete
          </p>
        ) : waiting ? (
          <p role="status" className="mt-4 text-[16px] leading-[1.5] text-[var(--muted)]">
            Loading your progress…
          </p>
        ) : null}

        {journeyStatus === "error" ? (
          <div
            role="alert"
            className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[10px] border border-fin-debt-border bg-fin-debt-bg px-4 py-3"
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
          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2.5">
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
            className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[12px] border border-fin-cash-border bg-fin-cash-bg px-5 py-4"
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

        <CourseJourneyList
          courses={courses}
          recommendedLessonId={journey?.recommended_lesson_id ?? null}
          busy={waiting}
          className="mt-9"
        />
      </main>
    </div>
  );
}
