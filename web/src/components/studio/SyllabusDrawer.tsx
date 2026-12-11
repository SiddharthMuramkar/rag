"use client";

import { Award, Lock, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/workspace/cn";
import type { CourseJourneySummary, LessonProgress } from "@/lib/a2ui/schemas";
import {
  getTracksWithCourses,
  type CourseModule,
  type LessonUnit,
} from "@/lib/curriculum/curriculum";
import { courseNumber } from "./CourseJourneyList";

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
 * Clean course & lesson directory without manual completion checkboxes or institutional codes.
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
}: Props) {
  const activeSlug = activeCourse?.slug ?? null;
  const [viewChoice, setViewChoice] = useState<{
    courseSlug: string | null;
    view: "units" | "courses";
  } | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const defaultView = activeCourse ? "units" : "courses";
  const view =
    viewChoice !== null && viewChoice.courseSlug === activeSlug ? viewChoice.view : defaultView;
  const setView = (nextView: "units" | "courses") =>
    setViewChoice({ courseSlug: activeSlug, view: nextView });

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const tracks = getTracksWithCourses();
  const activeProg = activeCourse ? courseProgress(activeCourse.slug) : null;

  return (
    <>
      {/* Translucent overlay scrim */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px] transition-opacity duration-200 motion-reduce:transition-none"
      />

      <aside
        aria-label="Course syllabus"
        className="lg-glass-sheet fixed inset-y-2 left-2 z-50 flex w-[328px] max-w-[calc(100vw-16px)] shrink-0 flex-col overflow-hidden rounded-[20px] text-[var(--ink)]"
      >
        {/* Top bar */}
        <div className="flex h-[50px] shrink-0 items-center justify-between border-b border-[var(--rule)] px-4">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Syllabus
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close syllabus"
            onClick={onClose}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.94] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Overall Progress + View Switch */}
        <div className="shrink-0 border-b border-[var(--rule)] px-4 py-3">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[var(--muted)]">Overall progress</span>
            <span className="tabular-nums font-medium text-[var(--ink)]">
              {overallProgress.completed} / {overallProgress.total} lessons
            </span>
          </div>
          <div className="mt-2 h-[4px] w-full overflow-hidden rounded-full bg-[var(--track)]">
            <div
              className="h-full rounded-full bg-[var(--blue)] transition-[width] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none"
              style={{ width: `${overallProgress.percent}%` }}
            />
          </div>

          {activeCourse ? (
            <div className="mt-3 grid grid-cols-2 gap-0.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] p-[3px]">
              <button
                type="button"
                onClick={() => setView("units")}
                className={cn(
                  "h-7 cursor-pointer rounded-full text-[12px] font-medium transition-[background-color,color,box-shadow] duration-150",
                  view === "units"
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-xs dark:bg-[var(--raised)]"
                    : "text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                This course
              </button>
              <button
                type="button"
                onClick={() => setView("courses")}
                className={cn(
                  "h-7 cursor-pointer rounded-full text-[12px] font-medium transition-[background-color,color,box-shadow] duration-150",
                  view === "courses"
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-xs dark:bg-[var(--raised)]"
                    : "text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                All 7 courses
              </button>
            </div>
          ) : null}
        </div>

        {/* Scrollable Body */}
        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
          {view === "units" && activeCourse ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3.5">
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

              <ol className="flex flex-col gap-2">
                {activeCourse.units.map((unit) => {
                  const active = activeUnitId === unit.id;
                  const saved = lessonState?.(unit.id) ?? null;
                  const lockInfo = journeyLessonLocked(journey, unit.id);
                  return (
                    <li key={unit.id}>
                      <button
                        type="button"
                        onClick={() => onSelectUnit(activeCourse.slug, unit)}
                        title={lockInfo.locked && lockInfo.reason ? lockInfo.reason : undefined}
                        className={cn(
                          "flex w-full cursor-pointer flex-col rounded-[14px] border p-3 text-left transition-[background-color,border-color,opacity] duration-150 motion-reduce:transition-none",
                          active
                            ? "border-[var(--blue)]/55 bg-[var(--blue-wash)]/85"
                            : lockInfo.locked
                              ? "border-[var(--rule)] bg-[var(--paper)]/75 opacity-75 hover:opacity-100"
                              : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--line-strong)] hover:bg-[var(--pane)]",
                        )}
                      >
                        <span className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                          <span className="font-medium">Lesson {unit.order}</span>
                          <span className="inline-flex items-center gap-1.5">
                            <span>{unit.duration}</span>
                            {lockInfo.locked ? (
                              <Lock className="h-3 w-3 text-[var(--faint)]" aria-label="Locked" />
                            ) : null}
                          </span>
                        </span>
                        <span className="mt-1 text-[13.5px] font-semibold leading-snug text-[var(--ink)]">
                          {unit.title}
                        </span>
                        <span className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[var(--muted)]">
                          {unit.summary}
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-2">
                          {lockInfo.locked ? (
                            <span className="text-[11.5px] text-[var(--muted)]">Locked</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--blue)]">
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
                              "flex w-full cursor-pointer flex-col gap-1.5 rounded-[14px] border px-3.5 py-2.5 text-left transition-[background-color,border-color,opacity] duration-150 motion-reduce:transition-none",
                              selected
                                ? "border-[var(--blue)]/55 bg-[var(--blue-wash)]/85"
                                : locked
                                  ? "border-[var(--rule)] bg-[var(--paper)]/75 opacity-75 hover:opacity-100"
                                  : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--line-strong)] hover:bg-[var(--pane)]",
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
                              className="mt-0.5 h-[3px] w-full overflow-hidden rounded-full bg-[var(--track)]"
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
      </aside>
    </>
  );
}
