"use client";

import { Award, Check, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/components/workspace/cn";
import type { LessonProgress } from "@/lib/a2ui/schemas";
import type { ImportResult } from "@/lib/curriculum/useCourseProgress";
import { ProgressExportControls } from "./ProgressExportControls";
import {
  getTracksWithCourses,
  type CourseModule,
  type LessonKind,
  type LessonUnit,
} from "@/lib/curriculum/curriculum";

const KIND_BADGE: Record<LessonKind, string> = {
  concept: "Concept",
  calculator: "Calculator",
  case: "Case Study",
  quiz: "Quiz",
};

type Props = {
  open: boolean;
  activeCourse: CourseModule | null;
  activeUnitId: string | null;
  isCompleted: (unitId: string) => boolean;
  onToggleComplete: (unitId: string) => void;
  courseProgress: (slug: string) => { completed: number; total: number; percent: number };
  overallProgress: { completed: number; total: number; percent: number };
  onSelectUnit: (courseSlug: string, unit: LessonUnit) => void;
  onSelectCourse: (slug: string) => void;
  onClose: () => void;
  /** The saved course state of a lesson, for its mastery badge and resume label. */
  lessonState?: (lessonId: string) => LessonProgress | null;
  exportProgressJson?: () => string;
  importProgressJson?: (raw: string) => ImportResult;
};

/** What a lesson card's call to action says, from its saved state. */
export function lessonActionLabel(state: LessonProgress | null): string {
  if (!state || state.status === "not_started") return "Start lesson";
  if (state.mastered) return "Review lesson";
  return "Resume lesson";
}

/**
 * Collapsible left-edge Course Syllabus drawer.
 * Displays sequential lesson units for the active course (with checkboxes & 1-click launch)
 * plus a full 3-track / 13-course directory.
 */
export function SyllabusDrawer({
  open,
  activeCourse,
  activeUnitId,
  isCompleted,
  onToggleComplete,
  courseProgress,
  overallProgress,
  onSelectUnit,
  onSelectCourse,
  onClose,
  lessonState,
  exportProgressJson,
  importProgressJson,
}: Props) {
  const activeSlug = activeCourse?.slug ?? null;
  const [viewChoice, setViewChoice] = useState<{
    courseSlug: string | null;
    view: "units" | "courses";
  } | null>(null);
  const defaultView = activeCourse ? "units" : "courses";
  const view =
    viewChoice !== null && viewChoice.courseSlug === activeSlug ? viewChoice.view : defaultView;
  const setView = (nextView: "units" | "courses") =>
    setViewChoice({ courseSlug: activeSlug, view: nextView });

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const tracks = getTracksWithCourses();
  const activeProg = activeCourse ? courseProgress(activeCourse.slug) : null;

  return (
    <>
      {/* Overlay backdrop on narrower screens */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/25 xl:hidden"
      />

      <aside
        aria-label="Course syllabus"
        className="fixed inset-y-0 left-0 z-50 flex w-[310px] max-w-[88vw] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--paper)] xl:static xl:z-auto xl:h-full xl:border-r xl:border-[var(--rule)]"
      >
        {/* Top bar */}
        <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-[var(--rule)] px-3.5">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--ink)]">
              Course Syllabus
            </p>
          </div>
          <button
            type="button"
            aria-label="Close syllabus"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--muted)] transition-colors hover:bg-[var(--wash)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Overall Curriculum Progress */}
        <div className="shrink-0 border-b border-[var(--rule)] bg-[var(--wash)] px-3.5 py-3">
          <div className="flex items-center justify-between font-mono text-[11px]">
            <span className="uppercase tracking-[0.06em] text-[var(--muted)]">
              Overall Progress
            </span>
            <span className="tabular-nums text-[var(--ink)]">
              {overallProgress.completed} / {overallProgress.total} lessons ({overallProgress.percent}
              %)
            </span>
          </div>
          <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[var(--track)]">
            <div
              className="h-full rounded-full bg-[var(--blue)] transition-[width] duration-200"
              style={{ width: `${overallProgress.percent}%` }}
            />
          </div>

          {exportProgressJson && importProgressJson ? (
            <ProgressExportControls
              className="mt-2.5"
              exportProgressJson={exportProgressJson}
              importProgressJson={importProgressJson}
            />
          ) : null}

          {activeCourse ? (
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-[7px] bg-[var(--track)] p-0.5">
              <button
                type="button"
                onClick={() => setView("units")}
                className={cn(
                  "h-7 rounded-[5px] text-[12px] font-medium transition-colors",
                  view === "units"
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-[0_0_0_1px_var(--line)]"
                    : "text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                Course Units
              </button>
              <button
                type="button"
                onClick={() => setView("courses")}
                className={cn(
                  "h-7 rounded-[5px] text-[12px] font-medium transition-colors",
                  view === "courses"
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-[0_0_0_1px_var(--line)]"
                    : "text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                All 13 Courses
              </button>
            </div>
          ) : null}
        </div>

        {/* Scrollable Body */}
        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto p-3">
          {view === "units" && activeCourse ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] p-3">
                <div className="flex items-center justify-between font-mono text-[11px] text-[var(--muted)]">
                  <span>{activeCourse.code}</span>
                  <span>
                    {activeProg?.completed ?? 0}/{activeProg?.total ?? activeCourse.units.length}{" "}
                    done
                  </span>
                </div>
                <h2 className="mt-1 font-display text-[17px] font-semibold leading-snug text-[var(--ink)]">
                  {activeCourse.title}
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
                  {activeCourse.tagline}
                </p>
              </div>

              <ol className="flex flex-col gap-2">
                {activeCourse.units.map((unit) => {
                  const done = isCompleted(unit.id);
                  const active = activeUnitId === unit.id;
                  const saved = lessonState?.(unit.id) ?? null;
                  return (
                    <li
                      key={unit.id}
                      className={cn(
                        "rounded-[8px] border p-2.5 transition-colors duration-[140ms]",
                        active
                          ? "border-[var(--blue)] bg-[var(--blue-wash)]"
                          : "border-[var(--line)] bg-[var(--paper)] hover:border-[var(--ink)]",
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          aria-label={
                            done
                              ? `Mark ${unit.title} incomplete`
                              : `Mark ${unit.title} complete`
                          }
                          aria-pressed={done}
                          onClick={() => onToggleComplete(unit.id)}
                          className={cn(
                            "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
                            done
                              ? "border-[var(--positive)] bg-[var(--positive)] text-white"
                              : "border-[var(--line)] bg-[var(--paper)] text-transparent hover:border-[var(--ink)]",
                          )}
                        >
                          <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectUnit(activeCourse.slug, unit)}
                          className="flex min-w-0 flex-1 flex-col text-left"
                        >
                          <span className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
                            <span>
                              0{unit.order} · {KIND_BADGE[unit.kind]}
                            </span>
                            <span>{unit.duration}</span>
                          </span>
                          <span className="mt-1 text-[13.5px] font-semibold leading-snug text-[var(--ink)]">
                            {unit.title}
                          </span>
                          <span className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">
                            {unit.summary}
                          </span>
                          <span className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--blue)]">
                              <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                              <span>{lessonActionLabel(saved)}</span>
                            </span>
                            {saved?.mastered ? (
                              <span
                                data-mastered="true"
                                className="inline-flex items-center gap-1 rounded-full border border-fin-cash-border bg-fin-cash-bg px-1.5 py-px font-mono text-[10.5px] font-semibold text-fin-cash-ink"
                              >
                                <Award className="h-3 w-3" aria-hidden="true" />
                                Mastered {Math.round(saved.best_score * 100)}%
                              </span>
                            ) : saved && saved.attempts > 0 ? (
                              <span className="rounded-full border border-fin-debt-border bg-fin-debt-bg px-1.5 py-px font-mono text-[10.5px] font-semibold text-fin-debt-ink">
                                Best {Math.round(saved.best_score * 100)}%
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {tracks.map(({ track, courses }) => (
                <section key={track.id}>
                  <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
                    {track.code} · {track.label}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {courses.map((course) => {
                      const prog = courseProgress(course.slug);
                      const selected = activeCourse?.slug === course.slug;
                      return (
                        <li key={course.slug}>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectCourse(course.slug);
                              setView("units");
                            }}
                            className={cn(
                              "flex w-full flex-col gap-1 rounded-[8px] border px-3 py-2 text-left transition-colors duration-[140ms]",
                              selected
                                ? "border-[var(--ink)] bg-[var(--chosen)]"
                                : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--ink)]",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-[var(--muted)]">
                              <span>{course.code}</span>
                              <span className="tabular-nums">
                                {prog.completed}/{prog.total}
                              </span>
                            </div>
                            <span className="text-[13px] font-semibold text-[var(--ink)]">
                              {course.title}
                            </span>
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
