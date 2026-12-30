"use client";

// "What you know": learned abilities grouped by course (newest first), each linking
// back to the exact lesson step (`?step=1..3`), with "Show more" folding after 4 lessons
// and an empty-state preview of the first lesson's three lines.
// Rendered inside Notebook's Worth Another Look tab disclosure.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { LessonLink, useOpening } from "@/components/lessons/LessonLink";
import { afterYouCan, type LearnedCourse } from "@/components/progress/abilities";
import { classLabel, PROGRESS_COPY } from "@/copy/glass/progress";
import { LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import { cn } from "@/lib/cn";
import { JOURNEY_HREF } from "@/lib/curriculum/courseCatalog";
import { lessonHref, stepHref } from "@/lib/links";
import { LESSON_TITLE_MAP, type FirstLessonPreview } from "./progressModel";

/** Lessons shown per course before the rest fold behind a "Show N more lessons" button. */
const DEFAULT_SHOWN_LESSONS = 4;

export interface WhatYouKnowProps {
  courses: readonly LearnedCourse[];
  /** Preview of the first (or next) lesson's 3 ability lines before any lesson is finished. */
  firstLesson?: FirstLessonPreview | null;
  /** Optional map of session_id -> plain lesson title (defaults to COURSE_CATALOG titles). */
  lessonTitles?: ReadonlyMap<string, string>;
  /** Number of lessons shown per course before folding (default 4). */
  initialVisibleLessons?: number;
  /** Suppress the section <h2> when embedded inside a <details> disclosure with its own <summary>. */
  hideHeading?: boolean;
  className?: string;
}

function GoalText({ goal }: { goal: string }) {
  const rest = afterYouCan(goal);
  if (rest === null) return <>{goal}</>;
  return (
    <>
      <span className="font-normal text-[var(--ink-2)]">You can</span>{" "}
      <span className="font-medium text-[var(--ink)]">{rest}</span>
    </>
  );
}

function StartLabel({ children }: { children: string }) {
  return useOpening() ? LESSONS.opening : children;
}

function LearnedCourseCard({
  group,
  lessonTitles,
  initialVisibleLessons,
}: {
  group: LearnedCourse;
  lessonTitles: ReadonlyMap<string, string>;
  initialVisibleLessons: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? group.lessons : group.lessons.slice(0, initialVisibleLessons);
  const remaining = group.lessons.length - visible.length;
  const newlyAddedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Move focus to the first newly revealed link when the expand button disappears.
    if (expanded) {
      newlyAddedRef.current?.querySelector("a")?.focus();
    }
  }, [expanded]);

  return (
    <section
      aria-label={group.course.title}
      className="lg-glass-tile overflow-hidden rounded-[14px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2.5">
        <h3 className="flex min-w-0 flex-wrap items-center gap-2 text-[15px] font-semibold text-[var(--ink)]">
          <span>{classLabel(group.course.courseNumber)}</span>
          <span aria-hidden="true">·</span>
          <span data-course-content="">{group.course.title}</span>
        </h3>
      </div>

      <div className="lg-glass-divider divide-y divide-[var(--glass-divider-color)] border-t px-4">
        {visible.map(({ id, goals }, index) => {
          const title = lessonTitles.get(id);
          return (
            <div
              key={id}
              ref={index === initialVisibleLessons ? newlyAddedRef : undefined}
              className="space-y-1 py-2.5"
            >
              <ul className="space-y-1">
                {goals.map((goal, stepIdx) => (
                  <li key={`${id}-${stepIdx}`}>
                    <LessonLink
                      href={stepHref(id, stepIdx + 1)}
                      className="-mx-2.5 flex min-h-[44px] items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 text-[14.5px] leading-snug text-[var(--ink)] transition-colors hover:bg-[var(--glass-tile-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                    >
                      <span data-course-content="">
                        <GoalText goal={goal} />
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--muted)]"
                      />
                    </LessonLink>
                  </li>
                ))}
              </ul>
              {title ? (
                <p className="text-[12.5px] text-[var(--ink-2)]">
                  {PROGRESS.from}{" "}
                  <span data-course-content="" className="font-medium text-[var(--ink-2)]">
                    {title}
                  </span>
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {remaining > 0 ? (
        <div className="lg-glass-divider border-t px-4 py-2.5">
          <button
            type="button"
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)]"
            onClick={() => setExpanded(true)}
          >
            {PROGRESS.more(remaining)}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function FirstLessonEmptyState({ preview }: { preview: FirstLessonPreview }) {
  return (
    <div className="lg-glass-divider space-y-3 border-t pt-3">
      <ul className="space-y-2">
        {preview.goals.map((goal, index) => {
          const earned = preview.currentStep !== undefined && index + 1 < preview.currentStep;
          return (
            <li
              key={`${preview.lessonId}-${index}`}
              data-earned={earned}
              className="lg-glass-tile flex items-start gap-3 rounded-[12px] px-3.5 py-2.5"
            >
              <span
                className={cn(
                  "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full",
                  earned
                    ? "border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                    : "border border-[var(--glass-border)] bg-[var(--glass-tile-bg)]",
                )}
              >
                {earned ? (
                  <Check
                    aria-label={PROGRESS.earned}
                    className="h-3.5 w-3.5"
                    role="img"
                    strokeWidth={3}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-[var(--ink-3)]/45"
                  />
                )}
              </span>
              <p
                data-course-content=""
                className={cn(
                  "text-[14.5px] leading-snug",
                  earned ? "text-[var(--ink)]" : "text-[var(--ink-2)]",
                )}
              >
                <GoalText goal={goal} />
              </p>
            </li>
          );
        })}
      </ul>
      <LessonLink
        href={lessonHref(preview.lessonId)}
        eager
        className="lg-btn-primary inline-flex h-11 items-center gap-2 px-4 text-[14px] font-medium"
      >
        <StartLabel>{preview.currentStep ? LESSONS.carryOn : LESSONS.start}</StartLabel>
      </LessonLink>
    </div>
  );
}

export function WhatYouKnow({
  courses,
  firstLesson,
  lessonTitles = LESSON_TITLE_MAP,
  initialVisibleLessons = DEFAULT_SHOWN_LESSONS,
  hideHeading = false,
  className,
}: WhatYouKnowProps) {
  const hasPreview = Boolean(firstLesson && firstLesson.goals.length > 0);
  const introText =
    courses.length > 0
      ? PROGRESS.intro
      : hasPreview
        ? firstLesson?.currentStep
          ? PROGRESS.halfwayText
          : PROGRESS.firstText
        : PROGRESS_COPY.whatYouKnowIntro;

  return (
    <section
      aria-labelledby={hideHeading ? undefined : "progress-know"}
      aria-label={hideHeading ? PROGRESS_COPY.whatYouKnow : undefined}
      data-testid="progress-know"
      className={cn("space-y-3", className)}
    >
      <div className="space-y-1">
        {!hideHeading ? (
          <h2
            id="progress-know"
            className="font-display text-[17px] font-semibold text-[var(--ink)]"
          >
            {PROGRESS_COPY.whatYouKnow}
          </h2>
        ) : null}
        <p className="text-[14px] text-[var(--ink-2)]">{introText}</p>
      </div>

      {courses.length > 0 ? (
        <div className="space-y-2.5">
          {courses.map((group) => (
            <LearnedCourseCard
              key={group.course.slug}
              group={group}
              lessonTitles={lessonTitles}
              initialVisibleLessons={initialVisibleLessons}
            />
          ))}
        </div>
      ) : hasPreview && firstLesson ? (
        <FirstLessonEmptyState preview={firstLesson} />
      ) : (
        <div className="lg-glass-divider space-y-3 border-t pt-3">
          <p className="text-[14.5px] text-[var(--ink-2)]">{PROGRESS_COPY.nothingYet}</p>
          <Link
            href={JOURNEY_HREF}
            className="lg-btn-primary inline-flex h-11 items-center px-4 text-[14px] font-medium"
          >
            {PROGRESS_COPY.goToLessons}
          </Link>
        </div>
      )}
    </section>
  );
}
