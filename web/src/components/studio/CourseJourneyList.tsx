"use client";

// The 7-course journey list: grouped under 3 track dividers, translucent Liquid Glass cards
// with sculpted SVG progress rings around 01–07 numerals, controlled grid-row accordions,
// and inviting mist-glass locked progression with tappable lesson previews.

import Link from "next/link";
import { Fragment, useId, useState, type CSSProperties } from "react";
import { Award, Check, ChevronDown, CircleDot, Clock, Lock, LockOpen } from "lucide-react";
import { cn } from "@/components/workspace/cn";
import type { CourseJourneySummary, LessonProgress, LessonStatus } from "@/lib/a2ui/schemas";
import {
  COURSE_MODULES,
  findLesson,
  getCourseBySlug,
  getTrackById,
  type LessonUnit,
  type TrackId,
} from "@/lib/curriculum/curriculum";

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
  duration: string;
  summary: string;
  topics: readonly string[];
  completedSteps: number;
  totalSteps: number;
  bestScore: number | null;
  attempts: number;
};

export type JourneyCourseRow = {
  slug: string;
  code: string;
  title: string;
  /** The course's place in the sequence, from 1. */
  order: number;
  tagline: string;
  trackId: TrackId;
  estimatedHours: string;
  prerequisiteTitle: string | null;
  /** Whether the server keeps the course locked; null before journey arrives. */
  locked: boolean | null;
  completed: boolean;
  lockReason: string | null;
  masteredLessons: number;
  totalLessons: number;
  lessons: readonly JourneyLessonRow[];
};

const TRACK_DOT: Record<TrackId, string> = {
  foundations: "bg-fin-equity",
  "corporate-finance": "bg-fin-debt",
  "valuation-investing": "bg-fin-growth",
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

function completedStepCount(unit: LessonUnit | undefined, progress: LessonProgress | null): number {
  if (!unit || !progress) return 0;
  return unit.steps.reduce((count, step) => {
    const status = progress.steps[step.id]?.status;
    return status === "completed" || status === "interacted" ? count + 1 : count;
  }, 0);
}

function scorePercentOf(progress: LessonProgress | null): number | null {
  if (!progress) return null;
  if (!progress.mastered && progress.attempts === 0) return null;
  const pct = Math.round(progress.best_score * 100);
  return pct > 0 ? pct : null;
}

function staticCourseRows(
  saved: (lessonId: string) => LessonProgress | null,
): JourneyCourseRow[] {
  return COURSE_MODULES.map((course) => {
    const prerequisiteTitle = getCourseBySlug(course.prerequisiteSlug)?.title ?? null;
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
        duration: unit.duration,
        summary: unit.summary,
        topics: unit.steps.map((step) => step.title),
        completedSteps: completedStepCount(unit, progress),
        totalSteps: unit.steps.length,
        bestScore: scorePercentOf(progress),
        attempts: progress?.attempts ?? 0,
      };
    });
    const masteredLessons = lessons.filter((lesson) => lesson.mastered).length;
    return {
      slug: course.slug,
      code: course.code,
      title: course.title,
      order: course.order,
      tagline: course.tagline,
      trackId: course.trackId,
      estimatedHours: course.estimatedHours,
      prerequisiteTitle,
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
    .map((course) => {
      const meta = getCourseBySlug(course.slug);
      const prerequisiteTitle = getCourseBySlug(meta?.prerequisiteSlug)?.title ?? null;
      return {
        slug: course.slug,
        code: course.code,
        title: course.title,
        order: course.order,
        tagline: meta?.tagline ?? "",
        trackId: meta?.trackId ?? "foundations",
        estimatedHours: meta?.estimatedHours ?? "",
        prerequisiteTitle,
        locked: !course.unlocked,
        completed: course.completed,
        lockReason: course.unlocked ? null : course.lock_reason,
        masteredLessons: course.mastered_lessons,
        totalLessons: course.total_lessons,
        lessons: [...course.lessons]
          .sort((a, b) => a.order - b.order)
          .map((lesson) => {
            const unit = findLesson(lesson.lesson_id)?.unit;
            const progress = saved(lesson.lesson_id);
            return {
              id: lesson.lesson_id,
              order: lesson.order,
              title: unit?.title ?? lesson.lesson_id,
              href: lessonHref(lesson.course_slug, lesson.lesson_id),
              locked: !lesson.unlocked,
              mastered: lesson.mastered,
              state: lessonStateOf(!lesson.unlocked, lesson.mastered, lesson.status),
              lockReason: lesson.unlocked ? null : lesson.lock_reason,
              duration: unit?.duration ?? "",
              summary: unit?.summary ?? "",
              topics: unit?.steps.map((step) => step.title) ?? [],
              completedSteps: completedStepCount(unit, progress),
              totalSteps: unit?.steps.length ?? 0,
              bestScore: scorePercentOf(progress),
              attempts: progress?.attempts ?? 0,
            };
          }),
      };
    });
}

/** "01" to "07": a course's number as the journey shows it. */
export function courseNumber(order: number): string {
  return String(order).padStart(2, "0");
}

const PILL_CLASS =
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.3]";

function CourseProgressRing({
  order,
  percent,
  completed,
  recommended,
  locked,
}: {
  order: number;
  percent: number;
  completed: boolean;
  recommended: boolean;
  locked: boolean;
}) {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const dashOffset = circumference * (1 - clamped / 100);
  const strokeColor = completed
    ? "var(--fin-cash)"
    : recommended
      ? "var(--blue)"
      : "var(--ink)";

  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
        locked
          ? "bg-[var(--glass-tile-bg)]"
          : recommended
            ? "bg-[var(--glass-tile-active-bg)]"
            : "bg-[var(--glass-tile-bg)]",
      )}
    >
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        fill="none"
        className="absolute inset-0 -rotate-90"
      >
        <circle
          cx="22"
          cy="22"
          r={radius}
          stroke="var(--glass-progress-track-bg)"
          strokeWidth="2.75"
        />
        {clamped > 0 ? (
          <circle
            cx="22"
            cy="22"
            r={radius}
            stroke={strokeColor}
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ "--ring-length": circumference } as CSSProperties}
            className="animate-ring-draw transition-[stroke-dashoffset] duration-300 ease-[var(--ease-spring)] motion-reduce:animate-none motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      <span
        className={cn(
          "relative font-display text-[15px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
          locked
            ? "text-[var(--muted)]"
            : completed
              ? "text-fin-cash-ink"
              : recommended
                ? "text-[var(--blue)]"
                : "text-[var(--ink)]",
        )}
      >
        {courseNumber(order)}
      </span>
    </div>
  );
}

function CourseStatePill({ course }: { course: JourneyCourseRow }) {
  if (course.completed) {
    return (
      <span className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}>
        <Check aria-hidden="true" className="size-3" strokeWidth={2.4} />
        Complete
      </span>
    );
  }
  if (
    !course.locked &&
    (course.masteredLessons > 0 ||
      course.lessons.some((lesson) => lesson.state === "in_progress"))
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
  return null;
}

const LESSON_ROW_CLASS =
  "flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[12px] px-3 py-2.5 text-left text-[14px] leading-snug sm:flex-nowrap";

function LessonRow({
  lesson,
  next,
  unknownLessons,
  courseOpen,
  onUnlockAll,
  unlockPending,
}: {
  lesson: JourneyLessonRow;
  next: boolean;
  unknownLessons: "plain" | "link";
  courseOpen: boolean;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewId = useId();

  const known = lesson.locked !== null;
  const linked = lesson.locked === false || (!known && unknownLessons === "link");
  const isLocked = lesson.locked === true;
  const tabIndex = courseOpen ? undefined : -1;

  const recommendedAccentClass = next
    ? "relative bg-[var(--glass-tile-active-bg)] border border-[var(--glass-tile-active-border)] pl-4 before:pointer-events-none before:absolute before:inset-y-2 before:left-1.5 before:w-[3px] before:rounded-full before:bg-[var(--blue)] shadow-[var(--glass-tile-active-shadow)]"
    : "";

  const statusBadge =
    lesson.state === "mastered" ? (
      <span className={cn(PILL_CLASS, "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink")}>
        <Award aria-hidden="true" className="size-3" strokeWidth={2} />
        {lesson.bestScore !== null ? `Mastered ${lesson.bestScore}%` : "Mastered"}
      </span>
    ) : lesson.state === "in_progress" ? (
      <span className="inline-flex items-center gap-1.5">
        {lesson.attempts > 0 && lesson.bestScore !== null ? (
          <span
            className={cn(PILL_CLASS, "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink")}
          >
            Best {lesson.bestScore}%
          </span>
        ) : null}
        <span
          className={cn(
            PILL_CLASS,
            "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
          )}
        >
          <CircleDot aria-hidden="true" className="size-3" strokeWidth={2} />
          In progress
        </span>
      </span>
    ) : next ? (
      <span className="lg-glass-pill lg-glass-tint inline-flex shrink-0 items-center whitespace-nowrap px-2.5 py-0.5 text-[11.5px] font-semibold leading-[1.3]">
        Up next
      </span>
    ) : isLocked ? (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] text-[var(--muted)]">
        <Lock
          aria-label="Locked"
          className="size-3.5 shrink-0 text-[var(--faint)]"
          strokeWidth={1.9}
        />
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-3.5 text-[var(--faint)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
            previewOpen && "rotate-180 text-[var(--ink)]",
          )}
        />
      </span>
    ) : null;

  const stepMeta =
    lesson.state === "in_progress" && lesson.completedSteps > 0 && lesson.totalSteps > 0
      ? `${lesson.completedSteps}/${lesson.totalSteps} topics`
      : null;

  const body = (
    <>
      <span className="w-5 shrink-0 font-mono text-[12px] tabular-nums text-[var(--muted)]">
        <span className="sr-only">Lesson</span> {lesson.order}
      </span>{" "}
      <span className="min-w-0 grow shrink basis-[calc(100%-3rem)] sm:basis-0">
        <span
          className={cn(
            "block leading-snug",
            next ? "font-semibold text-[var(--ink)]" : isLocked ? "text-[var(--ink-2)]" : "font-medium text-[var(--ink)]",
          )}
        >
          {lesson.title}
        </span>
        {stepMeta ? (
          <span className="mt-0.5 block text-[12px] tabular-nums text-[var(--muted)]">
            {stepMeta}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-2.5 pl-8 sm:pl-0">
        {lesson.duration ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums text-[var(--muted)]">
            <Clock aria-hidden="true" className="size-3 opacity-75" />
            {lesson.duration}
          </span>
        ) : null}
        {statusBadge}
      </span>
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
          tabIndex={tabIndex}
          className={cn(
            LESSON_ROW_CLASS,
            "transition-[background-color,border-color,box-shadow,color] duration-150 motion-reduce:transition-none",
            next
              ? cn(
                  recommendedAccentClass,
                  "hover:brightness-[0.99] dark:hover:brightness-100 dark:hover:bg-[var(--glass-tile-hover)] dark:hover:border-[var(--line-strong)]",
                )
              : "border border-transparent hover:border-[var(--glass-tile-border)] hover:bg-[var(--glass-tile-hover)]",
          )}
        >
          {body}
        </Link>
      ) : isLocked ? (
        <div
          className={cn(
            "rounded-[12px] border transition-[background-color,border-color] duration-180 motion-reduce:transition-none",
            previewOpen
              ? "lg-glass-tile border-[var(--glass-tile-border)]"
              : "border-transparent hover:border-[var(--glass-tile-border)] hover:bg-[var(--glass-tile-bg)]",
          )}
        >
          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={previewOpen}
            aria-controls={previewId}
            onClick={() => setPreviewOpen((prev) => !prev)}
            className={cn(LESSON_ROW_CLASS, "cursor-pointer")}
          >
            {body}
          </button>

          <div
            id={previewId}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-250 ease-[var(--ease-spring)] motion-reduce:transition-none",
              previewOpen ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              {previewOpen ? (
                <div className="lg-glass-divider border-t px-3 pb-3 pt-2.5 sm:pl-11">
                  {lesson.summary ? (
                    <p className="text-[13px] leading-relaxed text-[var(--ink-2)]">
                      {lesson.summary}
                    </p>
                  ) : null}

                  {lesson.topics.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {lesson.topics.map((topic, idx) => (
                        <span
                          key={topic}
                          className="lg-glass-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] text-[var(--ink-2)]"
                        >
                          <span className="font-mono text-[10.5px] tabular-nums text-[var(--muted)]">
                            {idx + 1}
                          </span>
                          <span>{topic}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {onUnlockAll ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] text-[var(--muted)]">
                        Want to jump straight here?
                      </span>
                      <button
                        type="button"
                        disabled={unlockPending}
                        onClick={onUnlockAll}
                        className="lg-btn-glass inline-flex h-7 items-center gap-1.5 px-3 text-[12px] font-medium"
                      >
                        <LockOpen aria-hidden="true" className="size-3" />
                        <span>Unlock all lessons</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div className={cn(LESSON_ROW_CLASS, "text-[var(--ink-2)]", recommendedAccentClass)}>
          {body}
        </div>
      )}
    </li>
  );
}

function CourseCard({
  course,
  open,
  onToggle,
  recommendedLessonId,
  unknownLessons,
  headingLevel,
  onUnlockAll,
  unlockPending,
}: {
  course: JourneyCourseRow;
  open: boolean;
  onToggle: () => void;
  recommendedLessonId: string | null;
  unknownLessons: "plain" | "link";
  headingLevel: 2 | 3;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const panelId = useId();
  const known = course.locked !== null;
  const isLocked = course.locked === true;
  const isRecommendedCourse =
    recommendedLessonId !== null &&
    course.lessons.some((lesson) => lesson.id === recommendedLessonId);
  const mastered = `${course.masteredLessons} of ${course.totalLessons} lessons mastered`;
  const percent =
    course.totalLessons > 0 ? Math.round((course.masteredLessons / course.totalLessons) * 100) : 0;

  // Inside an unlocked course with locked follow-up lessons, place ONE calm inline hint above the first locked row.
  const firstLockedIndex = !isLocked
    ? course.lessons.findIndex((lesson) => lesson.locked === true)
    : -1;
  const unlockedBeforeFirstLocked =
    firstLockedIndex > 0 ? course.lessons[firstLockedIndex - 1] : null;

  const prerequisiteCaption = course.prerequisiteTitle
    ? `Unlocks after ${course.prerequisiteTitle}`
    : "Unlocks as you progress";

  return (
    <li
      data-testid={`journey-course-${course.slug}`}
      data-locked={known ? String(course.locked) : undefined}
      data-completed={known ? String(course.completed) : undefined}
      className={cn(
        "overflow-hidden rounded-[18px] transition-[border-color,box-shadow,background-color] duration-200 motion-reduce:transition-none",
        isLocked
          ? "lg-glass-tile border-dashed bg-[color-mix(in_srgb,var(--glass-tile-bg)_72%,var(--wash)_28%)]"
          : isRecommendedCourse
            ? "lg-glass-card ring-1 ring-[var(--blue)]/35 shadow-[0_0_0_0.5px_color-mix(in_srgb,var(--blue)_30%,transparent),0_14px_34px_-16px_color-mix(in_srgb,var(--blue)_28%,transparent)] dark:shadow-[var(--glass-inner-glow),var(--glass-shadow-md)] dark:ring-1 dark:ring-[var(--blue)]/40"
            : "lg-glass-card",
      )}
    >
      <div className="flex items-start gap-3.5 px-4 pb-3.5 pt-4 sm:gap-4 sm:px-5 sm:pt-5">
        <CourseProgressRing
          order={course.order}
          percent={percent}
          completed={course.completed}
          recommended={isRecommendedCourse}
          locked={isLocked}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Heading className="font-display text-[20px] font-semibold leading-[1.2] tracking-[-0.018em] text-[var(--ink)]">
                {course.title}
              </Heading>
              <CourseStatePill course={course} />
            </div>

            {isLocked ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--muted)]">
                <Lock aria-hidden="true" className="size-3 shrink-0 text-[var(--faint)]" />
                <span>{prerequisiteCaption}</span>
              </span>
            ) : null}
          </div>

          {course.tagline ? (
            <p className="mt-1 text-[13.5px] leading-[1.48] text-[var(--muted)]">
              {course.tagline}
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
              className="lg-glass-progress-track h-1.5 min-w-0 flex-1"
            >
              <div
                className={cn(
                  "lg-glass-progress-fill motion-reduce:transition-none",
                  course.completed && "lg-glass-progress-fill-complete",
                )}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="shrink-0 text-[12px] tabular-nums text-[var(--muted)]">{mastered}</p>
          </div>
        </div>
      </div>

      {/* Controlled glass accordion toggle + smooth CSS grid-row transition */}
      <div className="lg-glass-divider border-t">
        <button
          type="button"
          data-testid={`journey-toggle-${course.slug}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-[13px] font-medium text-[var(--ink-2)] transition-colors duration-150 hover:bg-[var(--fill-soft)] hover:text-[var(--ink)] motion-reduce:transition-none sm:px-5"
        >
          <span className="inline-flex items-center gap-2">
            <span className="sr-only">{course.title}:</span>
            <span>{open ? "Hide lessons" : "Show lessons"}</span>
            {course.estimatedHours ? (
              <span className="font-mono text-[11.5px] font-normal tabular-nums text-[var(--muted)]">
                · ~{course.estimatedHours}
              </span>
            ) : null}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
              open && "rotate-180 text-[var(--ink)]",
            )}
          />
        </button>

        <div
          id={panelId}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
            open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <ol
              aria-label={`${course.title} lessons`}
              className="flex flex-col gap-1 px-2.5 pb-3.5 pt-1 sm:px-3.5"
            >
              {course.lessons.map((lesson, index) => (
                <Fragment key={lesson.id}>
                  {index === firstLockedIndex ? (
                    <li role="presentation" className="my-1.5">
                      <div className="lg-glass-tile flex flex-wrap items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-[12.5px] text-[var(--ink-2)]">
                        <span className="min-w-0 flex-1 leading-snug">
                          {unlockedBeforeFirstLocked
                            ? `Complete Lesson ${unlockedBeforeFirstLocked.order} to unlock the rest — or unlock all anytime.`
                            : "Complete the current lesson to unlock the rest — or unlock all anytime."}
                        </span>
                        {onUnlockAll ? (
                          <button
                            type="button"
                            tabIndex={open ? undefined : -1}
                            disabled={unlockPending}
                            onClick={onUnlockAll}
                            className="lg-btn-glass inline-flex h-7 shrink-0 items-center gap-1.5 px-3 text-[12px] font-medium"
                          >
                            <LockOpen aria-hidden="true" className="size-3" />
                            <span>Unlock all</span>
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ) : null}

                  <LessonRow
                    lesson={lesson}
                    next={lesson.id === recommendedLessonId}
                    unknownLessons={unknownLessons}
                    courseOpen={open}
                    onUnlockAll={onUnlockAll}
                    unlockPending={unlockPending}
                  />
                </Fragment>
              ))}
            </ol>
          </div>
        </div>
      </div>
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
  /** Optional callback to enable Unlock All directly from inline locked hints and previews. */
  onUnlockAll?: () => void;
  unlockPending?: boolean;
};

/**
 * Every course of the journey in order (01 to 07), grouped under 3 track chapters
 * and free of institutional course codes.
 */
export function CourseJourneyList({
  courses,
  recommendedLessonId = null,
  unknownLessons = "plain",
  busy = false,
  headingLevel = 2,
  className,
  onUnlockAll,
  unlockPending = false,
}: Props) {
  const fromServer = courses.some((course) => course.locked !== null);
  const recommendedSlug = recommendedLessonId
    ? (courses.find((course) => course.lessons.some((lesson) => lesson.id === recommendedLessonId))
        ?.slug ?? null)
    : null;
  const defaultOpenSlug = recommendedSlug ?? courses[0]?.slug ?? null;

  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});

  return (
    <ol
      aria-label="Courses in order"
      aria-busy={busy}
      data-journey={fromServer ? "ready" : "static"}
      className={cn("flex flex-col gap-3.5", className)}
    >
      {courses.map((course, index) => {
        const prevTrackId = index > 0 ? courses[index - 1]?.trackId : null;
        const showTrackHeader = course.trackId !== prevTrackId;
        const track = showTrackHeader ? getTrackById(course.trackId) : null;
        const isOpen = manualOpen[course.slug] ?? course.slug === defaultOpenSlug;

        return (
          <Fragment key={course.slug}>
            {track ? (
              <li
                role="presentation"
                className={cn("flex items-center gap-3 px-1", index === 0 ? "pt-0.5" : "pt-3")}
              >
                <span className="inline-flex shrink-0 items-center gap-2 text-[12px] font-semibold tracking-[-0.005em] text-[var(--muted)]">
                  <span
                    aria-hidden="true"
                    className={cn("size-2 rounded-full", TRACK_DOT[track.id])}
                  />
                  <span>{track.label}</span>
                </span>
                <span aria-hidden="true" className="lg-glass-divider h-px flex-1 border-t" />
              </li>
            ) : null}

            <CourseCard
              course={course}
              open={isOpen}
              onToggle={() =>
                setManualOpen((prev) => ({
                  ...prev,
                  [course.slug]: !isOpen,
                }))
              }
              recommendedLessonId={recommendedLessonId}
              unknownLessons={unknownLessons}
              headingLevel={headingLevel}
              onUnlockAll={onUnlockAll}
              unlockPending={unlockPending}
            />
          </Fragment>
        );
      })}
    </ol>
  );
}
