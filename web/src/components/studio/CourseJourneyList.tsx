// The 7-course journey list: clean numbered headings (01 Accounting .. 07 The Corporate Life Cycle),
// single "Up next" pill for the recommended lesson, and softly muted locked courses without
// spamming "Locked" pills on every child row.

import Link from "next/link";
import { Award, Check, ChevronDown, CircleDot, Lock, LockOpen } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import type { CourseJourneySummary, LessonProgress, LessonStatus } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, findLesson, getCourseBySlug } from "@/lib/curriculum/curriculum";

/** The Lesson Flow link of a lesson: its course's page, opened on the lesson. */
export function lessonHref(courseSlug: string, lessonId: string): string {
  return `/learn/${courseSlug}?lesson=${encodeURIComponent(lessonId)}`;
}

/** What a learner reads on a lesson row. */
export type JourneyLessonState = "mastered" | "in_progress" | "not_started" | "locked";

export type JourneyLessonRow = {
  id: string;
  order: number;
  title: string;
  href: string;
  /** Whether the server keeps the lesson locked; null before journey arrives. */
  locked: boolean | null;
  mastered: boolean;
  state: JourneyLessonState;
  /** The server's reason for the lock, when locked. */
  lockReason: string | null;
};

export type JourneyCourseRow = {
  slug: string;
  code: string;
  title: string;
  /** The course's place in the sequence, from 1. */
  order: number;
  tagline: string;
  /** Whether the server keeps the course locked; null before journey arrives. */
  locked: boolean | null;
  completed: boolean;
  lockReason: string | null;
  masteredLessons: number;
  totalLessons: number;
  lessons: readonly JourneyLessonRow[];
};

function lessonStateOf(
  locked: boolean,
  mastered: boolean,
  status: LessonStatus,
): JourneyLessonState {
  if (locked) return "locked";
  if (mastered) return "mastered";
  return status === "not_started" ? "not_started" : "in_progress";
}

function staticCourseRows(
  saved: (lessonId: string) => LessonProgress | null,
): JourneyCourseRow[] {
  return COURSE_MODULES.map((course) => {
    const lessons = course.units.map((unit): JourneyLessonRow => {
      const progress = saved(unit.id);
      const mastered = progress?.mastered ?? false;
      return {
        id: unit.id,
        order: unit.order,
        title: unit.title,
        href: lessonHref(course.slug, unit.id),
        locked: null,
        mastered,
        state: lessonStateOf(false, mastered, progress?.status ?? "not_started"),
        lockReason: null,
      };
    });
    const masteredLessons = lessons.filter((lesson) => lesson.mastered).length;
    return {
      slug: course.slug,
      code: course.code,
      title: course.title,
      order: course.order,
      tagline: course.tagline,
      locked: null,
      completed: lessons.length > 0 && masteredLessons === lessons.length,
      lockReason: null,
      masteredLessons,
      totalLessons: lessons.length,
      lessons,
    };
  });
}

export function journeyCourseRows(
  journey: CourseJourneySummary | null,
  saved: (lessonId: string) => LessonProgress | null,
): JourneyCourseRow[] {
  if (!journey) return staticCourseRows(saved);
  return [...journey.courses]
    .sort((a, b) => a.order - b.order)
    .map((course) => ({
      slug: course.slug,
      code: course.code,
      title: course.title,
      order: course.order,
      tagline: getCourseBySlug(course.slug)?.tagline ?? "",
      locked: !course.unlocked,
      completed: course.completed,
      lockReason: course.unlocked ? null : course.lock_reason,
      masteredLessons: course.mastered_lessons,
      totalLessons: course.total_lessons,
      lessons: [...course.lessons]
        .sort((a, b) => a.order - b.order)
        .map((lesson) => ({
          id: lesson.lesson_id,
          order: lesson.order,
          title: findLesson(lesson.lesson_id)?.unit.title ?? lesson.lesson_id,
          href: lessonHref(lesson.course_slug, lesson.lesson_id),
          locked: !lesson.unlocked,
          mastered: lesson.mastered,
          state: lessonStateOf(!lesson.unlocked, lesson.mastered, lesson.status),
          lockReason: lesson.unlocked ? null : lesson.lock_reason,
        })),
    }));
}

/** "01" to "07": a course's number as the journey shows it. */
export function courseNumber(order: number): string {
  return String(order).padStart(2, "0");
}

const PILL_CLASS =
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.3]";

function CourseStatePill({ course }: { course: JourneyCourseRow }) {
  if (course.locked) {
    return (
      <span className={cn(PILL_CLASS, "border-[var(--rule)] bg-[var(--wash)] text-[var(--muted)]")}>
        <Lock aria-hidden="true" className="size-3" strokeWidth={2} />
        Locked
      </span>
    );
  }
  if (course.completed) {
    return (
      <span className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}>
        <Check aria-hidden="true" className="size-3" strokeWidth={2.4} />
        Complete
      </span>
    );
  }
  if (
    course.masteredLessons > 0 ||
    course.lessons.some((lesson) => lesson.state === "in_progress")
  ) {
    return (
      <span
        className={cn(PILL_CLASS, "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink")}
      >
        <CircleDot aria-hidden="true" className="size-3" strokeWidth={2} />
        In progress
      </span>
    );
  }
  if (course.locked === null) return null;
  return (
    <span className={cn(PILL_CLASS, "border-[var(--line)] text-[var(--ink-2)]")}>
      <LockOpen aria-hidden="true" className="size-3" strokeWidth={2} />
      Open
    </span>
  );
}

const LESSON_ROW_CLASS =
  "flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[10px] px-2.5 py-2.5 text-[14px] leading-snug sm:flex-nowrap";

function LessonRow({
  lesson,
  courseLocked,
  next,
  unknownLessons,
}: {
  lesson: JourneyLessonRow;
  courseLocked: boolean;
  next: boolean;
  unknownLessons: "plain" | "link";
}) {
  const known = lesson.locked !== null;
  const linked = lesson.locked === false || (!known && unknownLessons === "link");
  const recommendedAccentClass = next
    ? "relative bg-[var(--blue-wash)]/70 pl-4 before:pointer-events-none before:absolute before:inset-y-1.5 before:left-1 before:w-[3px] before:rounded-full before:bg-[var(--blue)]"
    : "";

  // Single calm status indicator per row:
  // - Recommended lesson merges "Next up" + "Not started" into a single "Up next" badge.
  // - Mastered / In progress keep clean badges.
  // - Locked rows stay quiet (subtle lock icon only — no repeated "Locked" pills).
  const statusBadge = lesson.state === "mastered" ? (
    <span className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}>
      <Award aria-hidden="true" className="size-3" strokeWidth={2} />
      Mastered
    </span>
  ) : lesson.state === "in_progress" ? (
    <span className={cn(PILL_CLASS, "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink")}>
      <CircleDot aria-hidden="true" className="size-3" strokeWidth={2} />
      In progress
    </span>
  ) : next ? (
    <span className={cn(PILL_CLASS, "border-transparent bg-[var(--fill)] text-[var(--on-fill)]")}>
      Up next
    </span>
  ) : lesson.locked ? (
    <Lock
      aria-label="Locked"
      className="size-3.5 shrink-0 text-[var(--faint)]"
      strokeWidth={2}
    />
  ) : null;

  const body = (
    <>
      <span className="w-5 shrink-0 font-mono text-[12px] tabular-nums text-[var(--muted)]">
        <span className="sr-only">Lesson</span> {lesson.order}
      </span>{" "}
      <span className="min-w-0 grow shrink basis-[calc(100%-3rem)] sm:basis-0">
        <span className={cn("block", next && "font-medium")}>{lesson.title}</span>
        {/* Only show row-level prerequisite hint when the parent course itself is unlocked */}
        {lesson.locked && !courseLocked && lesson.lockReason ? (
          <>
            {" "}
            <span className="mt-0.5 block text-[12px] leading-snug text-[var(--muted)]">
              {lesson.lockReason}
            </span>
          </>
        ) : null}
      </span>
      {statusBadge ? (
        <>
          {" "}
          <span className="flex shrink-0 items-center pl-8 sm:pl-0">{statusBadge}</span>
        </>
      ) : null}
    </>
  );

  return (
    <li
      data-testid={`journey-lesson-${lesson.id}`}
      data-locked={known ? String(lesson.locked) : undefined}
      data-mastered={known ? String(lesson.mastered) : undefined}
      data-state={known ? lesson.state : undefined}
    >
      {linked ? (
        <Link
          href={lesson.href}
          className={cn(
            LESSON_ROW_CLASS,
            "text-[var(--ink)] transition-[background-color,color] duration-150 motion-reduce:transition-none",
            next
              ? cn(recommendedAccentClass, "hover:bg-[var(--blue-wash)]")
              : "hover:bg-[var(--fill-soft-hover)]",
          )}
        >
          {body}
        </Link>
      ) : (
        <div
          title={lesson.locked && lesson.lockReason ? lesson.lockReason : undefined}
          className={cn(
            LESSON_ROW_CLASS,
            lesson.locked ? "text-[var(--muted)]" : "text-[var(--ink-2)]",
            recommendedAccentClass,
          )}
        >
          {body}
        </div>
      )}
    </li>
  );
}

function CourseCard({
  course,
  open,
  recommendedLessonId,
  unknownLessons,
  headingLevel,
}: {
  course: JourneyCourseRow;
  open: boolean;
  recommendedLessonId: string | null;
  unknownLessons: "plain" | "link";
  headingLevel: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const known = course.locked !== null;
  const isRecommendedCourse =
    recommendedLessonId !== null &&
    course.lessons.some((lesson) => lesson.id === recommendedLessonId);
  const mastered = `${course.masteredLessons} of ${course.totalLessons} lessons mastered`;
  const percent = course.totalLessons > 0 ? (course.masteredLessons / course.totalLessons) * 100 : 0;

  return (
    <li
      data-testid={`journey-course-${course.slug}`}
      data-locked={known ? String(course.locked) : undefined}
      data-completed={known ? String(course.completed) : undefined}
      className={cn(
        "overflow-hidden rounded-[16px] border transition-[border-color,box-shadow,background-color,opacity] duration-200 motion-reduce:transition-none",
        course.locked
          ? "border-[var(--rule)] bg-[var(--paper)] opacity-80"
          : isRecommendedCourse
            ? "border-[var(--blue)]/35 bg-[var(--pane)] shadow-[0_1px_2px_rgba(24,29,22,0.04),0_10px_28px_-18px_rgba(37,88,216,0.22)] hover:border-[var(--blue)]/55 dark:shadow-[0_1px_2px_rgba(0,0,0,0.35),0_14px_30px_-18px_rgba(0,0,0,0.65)]"
            : "border-[var(--rule)] bg-[var(--pane)] shadow-[0_1px_2px_rgba(24,29,22,0.03)] hover:border-[var(--line-strong)]",
      )}
    >
      <div className="flex items-start gap-4 px-4 pb-3.5 pt-4 sm:px-5 sm:pt-5">
        <span
          aria-hidden="true"
          className={cn(
            "w-9 shrink-0 font-display text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums",
            course.locked
              ? "text-[var(--faint)]"
              : isRecommendedCourse
                ? "text-[var(--blue)]"
                : "text-[var(--ink)]",
          )}
        >
          {courseNumber(course.order)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Heading className="font-display text-[20px] font-semibold leading-[1.2] tracking-[-0.018em] text-[var(--ink)]">
              {course.title}
            </Heading>
            <CourseStatePill course={course} />
          </div>
          {course.tagline ? (
            <p className="mt-1 text-[13.5px] leading-[1.45] text-[var(--muted)]">
              {course.tagline}
            </p>
          ) : null}
          {course.locked && course.lockReason ? (
            <p className="mt-2 flex items-start gap-1.5 text-[12.5px] leading-snug text-[var(--muted)]">
              <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
              <span>{course.lockReason}</span>
            </p>
          ) : null}
          <div className="mt-3.5 flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={`${course.title} progress`}
              aria-valuemin={0}
              aria-valuemax={course.totalLessons}
              aria-valuenow={course.masteredLessons}
              aria-valuetext={mastered}
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--track)]"
            >
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
                  course.completed
                    ? "bg-fin-cash"
                    : isRecommendedCourse
                      ? "bg-[var(--blue)]"
                      : "bg-[var(--ink)]",
                )}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="shrink-0 text-[12px] tabular-nums text-[var(--muted)]">{mastered}</p>
          </div>
        </div>
      </div>

      <details open={open} className="group border-t border-[var(--rule)]">
        <summary
          data-testid={`journey-toggle-${course.slug}`}
          className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--fill-soft)] hover:text-[var(--ink)] motion-reduce:transition-none sm:px-5 [&::-webkit-details-marker]:hidden"
        >
          <span>
            <span className="sr-only">{course.title}:</span> {course.lessons.length}{" "}
            {course.lessons.length === 1 ? "lesson" : "lessons"}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-[var(--muted)] transition-transform duration-200 group-hover:text-[var(--ink)] group-open:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <ol
          aria-label={`${course.title} lessons`}
          className="flex flex-col gap-0.5 px-2 pb-3 pt-1 sm:px-3"
        >
          {course.lessons.map((lesson) => (
            <LessonRow
              key={lesson.id}
              lesson={lesson}
              courseLocked={Boolean(course.locked)}
              next={lesson.id === recommendedLessonId}
              unknownLessons={unknownLessons}
            />
          ))}
        </ol>
      </details>
    </li>
  );
}

type Props = {
  courses: readonly JourneyCourseRow[];
  recommendedLessonId?: string | null;
  unknownLessons?: "plain" | "link";
  busy?: boolean;
  headingLevel?: 2 | 3;
  className?: string;
};

/**
 * Every course of the journey in order (01 to 07), free of institutional course codes.
 */
export function CourseJourneyList({
  courses,
  recommendedLessonId = null,
  unknownLessons = "plain",
  busy = false,
  headingLevel = 2,
  className,
}: Props) {
  const fromServer = courses.some((course) => course.locked !== null);
  const recommendedSlug = recommendedLessonId
    ? (courses.find((course) => course.lessons.some((lesson) => lesson.id === recommendedLessonId))
        ?.slug ?? null)
    : null;
  const openSlug = recommendedSlug ?? (fromServer ? null : (courses[0]?.slug ?? null));

  return (
    <ol
      aria-label="Courses in order"
      aria-busy={busy}
      data-journey={fromServer ? "ready" : "static"}
      className={cn("flex flex-col gap-3", className)}
    >
      {courses.map((course) => (
        <CourseCard
          key={course.slug}
          course={course}
          open={course.slug === openSlug}
          recommendedLessonId={recommendedLessonId}
          unknownLessons={unknownLessons}
          headingLevel={headingLevel}
        />
      ))}
    </ol>
  );
}
