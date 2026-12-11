// The 7-class journey as a list (v2 SPEC 9.1): every course in order with its number, progress and lock state,
// and its lessons. /learn (CourseJourneyView) and the landing page's curriculum section (CurriculumBoard) both
// render it. What is open or locked is the server's journey and nothing else: without a journey the list is the
// static curriculum and claims no lock.

import Link from "next/link";
import { Award, Check, ChevronDown, CircleDashed, CircleDot, Lock, LockOpen } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import type { CourseJourneySummary, LessonProgress, LessonStatus } from "@/lib/a2ui/schemas";
import { COURSE_MODULES, findLesson, getCourseBySlug } from "@/lib/curriculum/curriculum";

/** The Lesson Flow link of a lesson: its course's studio page, opened on the lesson. */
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
  /** Whether the server keeps the lesson locked; null while it has not said (no journey), so no lock is claimed. */
  locked: boolean | null;
  mastered: boolean;
  state: JourneyLessonState;
  /** The server's reason for the lock, when it is locked. */
  lockReason: string | null;
};

export type JourneyCourseRow = {
  slug: string;
  code: string;
  title: string;
  /** The course's place in the sequence, from 1. */
  order: number;
  tagline: string;
  /** Whether the server keeps the course locked; null while it has not said. */
  locked: boolean | null;
  completed: boolean;
  lockReason: string | null;
  masteredLessons: number;
  totalLessons: number;
  lessons: readonly JourneyLessonRow[];
};

function lessonStateOf(locked: boolean, mastered: boolean, status: LessonStatus): JourneyLessonState {
  if (locked) return "locked";
  if (mastered) return "mastered";
  return status === "not_started" ? "not_started" : "in_progress";
}

/** The static curriculum with this browser's saved progress: no journey, so nothing is said to be locked. */
function staticCourseRows(saved: (lessonId: string) => LessonProgress | null): JourneyCourseRow[] {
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

/**
 * The rows of the journey list. With a journey they are the server's courses and lessons, in its order, with its
 * lock state, reasons and counts; the journey carries no lesson titles, so those are joined from the curriculum on
 * the lesson id. Without one they are the static curriculum with the progress saved in this browser (`saved`).
 */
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
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium leading-[1.3] tracking-[0.02em]";

// Every state is an icon and a word, never a colour alone.
const LESSON_STATE: Record<JourneyLessonState, { label: string; icon: typeof Lock; className: string }> = {
  mastered: { label: "Mastered", icon: Award, className: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink" },
  in_progress: {
    label: "In progress",
    icon: CircleDot,
    className: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  },
  not_started: { label: "Not started", icon: CircleDashed, className: "border-[var(--rule)] text-[var(--muted)]" },
  locked: { label: "Locked", icon: Lock, className: "border-[var(--rule)] bg-[var(--wash)] text-[var(--muted)]" },
};

function LessonStatePill({ state }: { state: JourneyLessonState }) {
  const { label, icon: Icon, className } = LESSON_STATE[state];
  return (
    <span className={cn(PILL_CLASS, className)}>
      <Icon aria-hidden="true" className="size-3" strokeWidth={2} />
      {label}
    </span>
  );
}

function CourseStatePill({ course }: { course: JourneyCourseRow }) {
  if (course.locked) {
    return (
      <span className={cn(PILL_CLASS, LESSON_STATE.locked.className)}>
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
  if (course.masteredLessons > 0 || course.lessons.some((lesson) => lesson.state === "in_progress")) {
    return (
      <span className={cn(PILL_CLASS, LESSON_STATE.in_progress.className)}>
        <CircleDot aria-hidden="true" className="size-3" strokeWidth={2} />
        In progress
      </span>
    );
  }
  // Open is the server's word: the static list has not been told what is open.
  if (course.locked === null) return null;
  return (
    <span className={cn(PILL_CLASS, "border-[var(--line)] text-[var(--ink-2)]")}>
      <LockOpen aria-hidden="true" className="size-3" strokeWidth={2} />
      Open
    </span>
  );
}

const LESSON_ROW_CLASS =
  "flex flex-wrap items-start gap-x-3 gap-y-1.5 rounded-[10px] px-2.5 py-2.5 text-[14px] leading-snug sm:flex-nowrap";

function LessonRow({
  lesson,
  next,
  unknownLessons,
}: {
  lesson: JourneyLessonRow;
  next: boolean;
  unknownLessons: "plain" | "link";
}) {
  const known = lesson.locked !== null;
  // Before the server has said anything, only what this browser saved is shown: mastered or in progress.
  const showState = known || lesson.state === "mastered" || lesson.state === "in_progress";
  const linked = lesson.locked === false || (!known && unknownLessons === "link");
  const recommendedAccentClass = next
    ? "relative bg-[var(--blue-wash)]/70 pl-4 before:pointer-events-none before:absolute before:inset-y-1.5 before:left-1 before:w-[3px] before:rounded-full before:bg-[var(--blue)]"
    : "";
  // The spaces between the parts are for the row's accessible name ("Lesson 1 <title> Next up Not started"): a
  // flex row shows none of them, and without them the parts are read as one word.
  const body = (
    <>
      <span className="mt-px w-5 shrink-0 font-mono text-[12px] tabular-nums text-[var(--muted)]">
        <span className="sr-only">Lesson</span> {lesson.order}
      </span>{" "}
      <span className="min-w-0 grow shrink basis-[calc(100%-2.5rem)] sm:basis-0">
        <span className={cn("block", next && "font-medium")}>{lesson.title}</span>
        {lesson.locked && lesson.lockReason ? (
          <>
            {" "}
            <span className="mt-0.5 block text-[12.5px] leading-snug text-[var(--muted)]">{lesson.lockReason}</span>
          </>
        ) : null}
      </span>
      {next || showState ? (
        <>
          {" "}
          <span className="flex shrink-0 flex-wrap items-center gap-1.5 pl-8 sm:pl-0">
            {next ? (
              <span className={cn(PILL_CLASS, "border-transparent bg-[var(--fill)] text-[var(--on-fill)]")}>
                Next up
              </span>
            ) : null}
            {next && showState ? " " : null}
            {showState ? <LessonStatePill state={lesson.state} /> : null}
          </span>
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
            "text-[var(--ink)] transition-[background-color,color] duration-[160ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
            next
              ? cn(recommendedAccentClass, "hover:bg-[var(--blue-wash)]")
              : "hover:bg-[var(--fill-soft-hover)]",
          )}
        >
          {body}
        </Link>
      ) : (
        // A locked lesson is text, not a link: nothing to focus, nothing to click.
        <div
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
    recommendedLessonId !== null && course.lessons.some((lesson) => lesson.id === recommendedLessonId);
  const mastered = `${course.masteredLessons} of ${course.totalLessons} lessons mastered`;
  const percent = course.totalLessons > 0 ? (course.masteredLessons / course.totalLessons) * 100 : 0;
  return (
    <li
      data-testid={`journey-course-${course.slug}`}
      data-locked={known ? String(course.locked) : undefined}
      data-completed={known ? String(course.completed) : undefined}
      className={cn(
        "overflow-hidden rounded-[14px] border transition-[border-color,box-shadow,background-color] duration-[220ms] ease-[var(--ease-spring)] motion-reduce:transition-none",
        course.locked
          ? "border-dashed border-[var(--line)] bg-[var(--paper)]"
          : isRecommendedCourse
            ? "border-[var(--blue)]/40 bg-[var(--pane)] shadow-[0_1px_2px_rgba(24,29,22,0.04),0_10px_28px_-18px_rgba(37,88,216,0.22)] hover:border-[var(--blue)]/60 dark:shadow-[0_1px_2px_rgba(0,0,0,0.35),0_14px_30px_-18px_rgba(0,0,0,0.65)]"
            : "border-[var(--line)] bg-[var(--pane)] shadow-[0_1px_2px_rgba(24,29,22,0.03)] hover:border-[var(--ink)]/35 hover:shadow-[0_8px_24px_-16px_rgba(24,29,22,0.16)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.3)] dark:hover:shadow-[0_10px_26px_-16px_rgba(0,0,0,0.58)]",
      )}
    >
      <div className="flex items-start gap-4 px-4 pb-3.5 pt-4 sm:px-5 sm:pt-5">
        <span
          aria-hidden="true"
          className={cn(
            "w-9 shrink-0 font-display text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums",
            course.locked ? "text-[var(--faint)]" : isRecommendedCourse ? "text-[var(--blue)]" : "text-[var(--ink)]",
          )}
        >
          {courseNumber(course.order)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-[12px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
              {course.code}
            </span>
            <CourseStatePill course={course} />
          </div>
          <Heading className="mt-1 font-display text-[20px] font-semibold leading-[1.2] tracking-[-0.018em] text-[var(--ink)]">
            {course.title}
          </Heading>
          {course.tagline ? (
            <p className="mt-1 text-[13.5px] leading-[1.45] text-[var(--muted)]">{course.tagline}</p>
          ) : null}
          {course.locked && course.lockReason ? (
            <p className="mt-2 flex items-start gap-1.5 text-[13px] leading-snug text-[var(--ink-2)]">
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
                  course.completed ? "bg-fin-cash" : isRecommendedCourse ? "bg-[var(--blue)]" : "bg-[var(--ink)]",
                )}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="shrink-0 font-mono text-[12px] tabular-nums text-[var(--ink-2)]">{mastered}</p>
          </div>
        </div>
      </div>

      {/* Native disclosure: a closed course keeps its lessons in the document, and the summary is a keyboard control. */}
      <details open={open} className="group border-t border-[var(--rule)]">
        <summary
          data-testid={`journey-toggle-${course.slug}`}
          className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-[160ms] ease-[var(--ease-spring)] hover:bg-[var(--fill-soft)] hover:text-[var(--ink)] motion-reduce:transition-none sm:px-5 [&::-webkit-details-marker]:hidden"
        >
          <span>
            <span className="sr-only">{course.title}:</span> {course.lessons.length}{" "}
            {course.lessons.length === 1 ? "lesson" : "lessons"}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-[var(--muted)] transition-transform duration-[220ms] ease-[var(--ease-spring)] group-hover:text-[var(--ink)] group-open:rotate-180 motion-reduce:transition-none"
          />
        </summary>
        <ol aria-label={`${course.title} lessons`} className="flex flex-col gap-0.5 px-2 pb-3 pt-1 sm:px-3">
          {course.lessons.map((lesson) => (
            <LessonRow
              key={lesson.id}
              lesson={lesson}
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
  /** The lesson the journey recommends next: its row is marked and its course starts open. */
  recommendedLessonId?: string | null;
  /**
   * A lesson the server has not described yet (no journey): "plain" shows it without a link (/learn waits for the
   * journey), "link" keeps the curriculum's link (the landing page, which is also read with no backend running).
   */
  unknownLessons?: "plain" | "link";
  /** The journey is on its way. */
  busy?: boolean;
  /** The level of a course's heading under the page's own. */
  headingLevel?: 2 | 3;
  className?: string;
};

/**
 * Every course of the journey in order, each with its number (01 to 07), code, title, progress, lock state and a
 * disclosure of its lessons. One course starts open: the recommended lesson's, or the first course of the static
 * list; the lessons of the others stay in the document, a click away.
 */
export function CourseJourneyList({
  courses,
  recommendedLessonId = null,
  unknownLessons = "plain",
  busy = false,
  headingLevel = 2,
  className,
}: Props) {
  // `data-journey`: "ready" once the rows are the server's (they carry data-locked), "static" before.
  const fromServer = courses.some((course) => course.locked !== null);
  const recommendedSlug = recommendedLessonId
    ? (courses.find((course) => course.lessons.some((lesson) => lesson.id === recommendedLessonId))?.slug ?? null)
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
