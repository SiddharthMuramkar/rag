"use client";

import Link from "next/link";
import { Check, GraduationCap, Lock, Play, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import {
  activeRungNumber,
  isRungCompleted,
  isV2Ladder,
  sortedRungs,
} from "@/components/lesson/ladderControls";
import { stepStatus, type StepStatus } from "@/components/lesson/StepPopover";
import type { CurriculumOverviewResponse, LessonState, SessionOverview } from "@/generated/api";
import type { RungNumber } from "@/generated/domain";
import { bffGet } from "@/lib/bff";
import { cn } from "@/lib/cn";
import {
  COURSE_CATALOG,
  COURSE_STATS,
  COURSE_TRACK_GROUPS,
  lessonHref,
  type CourseCatalogEntry,
} from "@/lib/curriculum/courseCatalog";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function courseNumber(order: number): string {
  return String(order).padStart(2, "0");
}

export interface SyllabusDrawerProps {
  open: boolean;
  activeSessionId: string;
  activeTrackId?: string | null;
  activeLessonState?: LessonState | null;
  visitedBeatIds?: readonly string[];
  busy?: boolean;
  onSelectStep?: (beatId: string) => void;
  onSelectRung?: (rung: RungNumber) => void;
  onStartTest?: () => void;
  onClose: () => void;
}

/**
 * Left floating Liquid Glass Course Syllabus drawer.
 * Lazy-loads `/api/curriculum` when opened (and refreshes on preference changes),
 * expands the active lesson's steps inline, and links to every unlocked lesson across all 7 courses.
 */
export function SyllabusDrawer({
  open,
  activeSessionId,
  activeTrackId = null,
  activeLessonState = null,
  visitedBeatIds = [],
  busy = false,
  onSelectStep,
  onSelectRung,
  onStartTest,
  onClose,
}: SyllabusDrawerProps) {
  const defaultCourse = useMemo<CourseCatalogEntry>(() => {
    if (activeTrackId) {
      const byTrack = COURSE_CATALOG.find((c) => c.trackId === activeTrackId);
      if (byTrack) return byTrack;
    }
    const byLesson = COURSE_CATALOG.find((c) =>
      c.lessons.some((lesson) => lesson.id === activeSessionId),
    );
    return byLesson ?? COURSE_CATALOG[0]!;
  }, [activeSessionId, activeTrackId]);

  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [view, setView] = useState<"course" | "all">("course");
  const [curriculum, setCurriculum] = useState<CurriculumOverviewResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const activeCourse = useMemo<CourseCatalogEntry>(() => {
    if (!selectedSlug) return defaultCourse;
    return COURSE_CATALOG.find((c) => c.slug === selectedSlug) ?? defaultCourse;
  }, [defaultCourse, selectedSlug]);

  // Listen to global unlock_all / preference changes so the syllabus updates live.
  useEffect(() => {
    return onPreferencesChanged(() => {
      setRefreshTick((tick) => tick + 1);
    });
  }, []);

  // Lazy-load `/api/curriculum` when opened or after a preference refresh.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    bffGet<CurriculumOverviewResponse>("/api/curriculum")
      .then((data) => {
        if (cancelled) return;
        setCurriculum(data);
        setLoadFailed(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, refreshTick]);

  const restoreTriggerFocus = useCallback(() => {
    const breadcrumb = document.getElementById("lesson-breadcrumb-trigger");
    if (breadcrumb instanceof HTMLElement) {
      breadcrumb.focus();
    } else if (previousFocusRef.current?.isConnected) {
      previousFocusRef.current.focus();
    }
    previousFocusRef.current = null;
  }, []);

  const dismissWithFocusRestore = useCallback(() => {
    onClose();
    restoreTriggerFocus();
  }, [onClose, restoreTriggerFocus]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        dismissWithFocusRestore();
        return;
      }
      if (event.key !== "Tab") return;
      const root = drawerRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = root.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dismissWithFocusRestore]);

  // Index server curriculum status by session_id and track_id when loaded.
  const { sessionMap, trackProgressMap, overallCompleted, overallTotal } = useMemo(() => {
    const sMap = new Map<string, SessionOverview>();
    const tMap = new Map<string, { completed: number; total: number; unlocked: boolean }>();
    let completedSum = 0;
    let totalSum = 0;

    if (curriculum) {
      for (const track of curriculum.tracks) {
        tMap.set(track.track.track_id, {
          completed: track.completed_count,
          total: track.total_count,
          unlocked: track.unlocked,
        });
        completedSum += track.completed_count;
        totalSum += track.total_count;
        for (const mod of track.modules) {
          for (const item of mod.sessions) {
            sMap.set(item.session.session_id, item);
          }
        }
      }
    }

    return {
      sessionMap: sMap,
      trackProgressMap: tMap,
      overallCompleted: completedSum,
      overallTotal: totalSum > 0 ? totalSum : COURSE_STATS.lessons,
    };
  }, [curriculum]);

  const overallPercent =
    overallTotal > 0 ? Math.min(100, Math.round((overallCompleted / overallTotal) * 100)) : 0;

  if (!open) return null;

  const activeTrackProg = trackProgressMap.get(activeCourse.trackId) ?? {
    completed: 0,
    total: activeCourse.lessonCount,
    unlocked: true,
  };

  const v2Ladder = activeLessonState ? isV2Ladder(activeLessonState) : false;
  const orderedRungs =
    activeLessonState && v2Ladder ? sortedRungs(activeLessonState.lesson.rungs) : [];
  const activeRung =
    activeLessonState && v2Ladder ? activeRungNumber(activeLessonState) : 1;
  const orderedBeats = activeLessonState
    ? [...activeLessonState.lesson.beats].sort((a, b) => a.order - b.order)
    : [];
  const completedBeats = new Set(activeLessonState?.progress.completed_beat_ids ?? []);
  const visitedBeats = new Set(visitedBeatIds);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={dismissWithFocusRestore}
        className="fixed inset-0 z-40 bg-black/22 backdrop-blur-[4px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none dark:bg-black/38"
      />

      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Course syllabus"
        className="lg-glass-sheet fixed inset-y-2 left-2 z-50 flex w-[336px] max-w-[calc(100vw-16px)] shrink-0 flex-col overflow-hidden rounded-[20px] text-[var(--ink)] starting:-translate-x-4 starting:opacity-0"
      >
        {/* Top bar */}
        <div className="lg-glass-divider flex h-[50px] shrink-0 items-center justify-between border-b px-4">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Syllabus
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close syllabus"
            onClick={dismissWithFocusRestore}
            className="lg-btn-icon h-8 w-8"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Overall Progress + View Switch */}
        <div className="lg-glass-divider shrink-0 border-b px-4 py-3">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[var(--muted)]">Overall progress</span>
            <span className="tabular-nums font-medium text-[var(--ink)]">
              {overallCompleted} / {overallTotal} lessons
            </span>
          </div>
          <div className="lg-glass-progress-track mt-2 h-[5px] w-full">
            <div
              className="lg-glass-progress-fill motion-reduce:transition-none"
              style={{ width: `${overallPercent}%` }}
            />
          </div>

          <div
            role="group"
            aria-label="Course view"
            className="lg-glass-segment mt-3 grid grid-cols-2 gap-0.5 rounded-full p-[3px]"
          >
            <button
              type="button"
              aria-pressed={view === "course"}
              onClick={() => setView("course")}
              className={cn(
                "h-7 cursor-pointer rounded-full text-[12px] font-medium transition-[background-color,border-color,color,box-shadow] duration-150 motion-reduce:transition-none",
                view === "course"
                  ? "lg-glass-segment-active text-[var(--ink)]"
                  : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
              )}
            >
              This course
            </button>
            <button
              type="button"
              aria-pressed={view === "all"}
              onClick={() => setView("all")}
              className={cn(
                "h-7 cursor-pointer rounded-full text-[12px] font-medium transition-[background-color,border-color,color,box-shadow] duration-150 motion-reduce:transition-none",
                view === "all"
                  ? "lg-glass-segment-active text-[var(--ink)]"
                  : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
              )}
            >
              All 7 courses
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
          {loadFailed && !curriculum ? (
            <p className="mb-3 rounded-[12px] border border-[var(--rule)] bg-[var(--raised)] px-3 py-2 text-[12px] text-[var(--muted)]">
              Showing course outline. Live progress will sync when connected.
            </p>
          ) : null}

          {view === "course" ? (
            <div className="flex flex-col gap-3">
              <div className="lg-glass-tile rounded-[14px] p-3.5">
                <div className="flex items-center justify-between text-[12px] text-[var(--muted)]">
                  <span>Course {courseNumber(activeCourse.order)}</span>
                  <span className="tabular-nums">
                    {activeTrackProg.completed} of {activeTrackProg.total} done
                  </span>
                </div>
                <h3
                  data-course-content=""
                  className="mt-1 font-display text-[17px] font-semibold leading-snug text-[var(--ink)]"
                >
                  {activeCourse.title}
                </h3>
                <p
                  data-course-content=""
                  className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]"
                >
                  {activeCourse.tagline}
                </p>
              </div>

              <ol className="flex flex-col gap-1.5">
                {activeCourse.lessons.map((lesson, idx) => {
                  const isCurrentLesson = lesson.id === activeSessionId;
                  const overview = sessionMap.get(lesson.id);
                  const unlocked = overview
                    ? overview.unlocked
                    : curriculum?.unlock_all || isCurrentLesson || idx === 0;
                  const done = overview?.completed ?? false;
                  const started = overview?.started ?? false;

                  if (isCurrentLesson && activeLessonState) {
                    const testReady =
                      activeLessonState.has_test &&
                      (activeLessonState.ready_for_assessment || v2Ladder);
                    const hasSteps = v2Ladder
                      ? orderedRungs.length > 0
                      : orderedBeats.length > 0;
                    return (
                      <li key={lesson.id}>
                        <div className="lg-glass-tile lg-glass-tile-active overflow-hidden rounded-[14px]">
                          <div className="flex flex-col p-3">
                            <span className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                              <span className="font-medium text-[var(--blue)]">
                                Lesson {idx + 1}
                              </span>
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--blue)]">
                                <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                <span>{done ? "Reviewing" : "In progress"}</span>
                              </span>
                            </span>
                            <span
                              data-course-content=""
                              className="mt-0.5 text-[13.5px] font-semibold leading-snug text-[var(--ink)]"
                            >
                              {lesson.title}
                            </span>
                          </div>

                          {hasSteps ? (
                            <div className="lg-glass-divider border-t px-2 py-2">
                              <ol className="flex flex-col gap-0.5" aria-label="Active lesson steps">
                                {v2Ladder
                                  ? orderedRungs.map((item, rungIdx) => {
                                      const isCurrent = item.rung === activeRung;
                                      const isDone =
                                        activeLessonState.session_completed ||
                                        item.rung < activeRung ||
                                        isRungCompleted(item.rung, completedBeats);
                                      const status: StepStatus = isCurrent
                                        ? "current"
                                        : isDone
                                          ? "done"
                                          : "available";
                                      const isDisabled = busy || !onSelectRung;

                                      return (
                                        <li key={item.rung}>
                                          <button
                                            type="button"
                                            data-step-status={status}
                                            aria-current={isCurrent ? "step" : undefined}
                                            disabled={isDisabled}
                                            onClick={() => {
                                              if (!isCurrent) onSelectRung?.(item.rung);
                                              onClose();
                                            }}
                                            className={cn(
                                              "flex w-full items-start gap-2 rounded-[10px] px-2 py-1.5 text-left transition-colors duration-150 motion-reduce:transition-none",
                                              isCurrent
                                                ? "bg-[var(--blue-wash)] text-[var(--ink)]"
                                                : "enabled:cursor-pointer enabled:hover:bg-[var(--glass-tile-hover)]",
                                              isDisabled && "cursor-not-allowed opacity-55",
                                            )}
                                          >
                                            <SyllabusStepBadge
                                              index={rungIdx}
                                              status={status}
                                              isCompleted={isCurrent && isDone}
                                            />
                                            <span
                                              data-course-content=""
                                              className="min-w-0 flex-1 pt-0.5 text-[12.5px] font-medium leading-snug text-[var(--ink)]"
                                            >
                                              {item.title}
                                            </span>
                                          </button>
                                        </li>
                                      );
                                    })
                                  : orderedBeats.map((beat, beatIdx) => {
                                      const status = stepStatus(
                                        beat.beat_id,
                                        activeLessonState.progress.current_beat_id,
                                        completedBeats,
                                        visitedBeats,
                                        orderedBeats,
                                        Boolean(activeLessonState.active_remediation),
                                      );
                                      const isCurrent = status === "current";
                                      const isCurrentDone =
                                        isCurrent && completedBeats.has(beat.beat_id);
                                      const isDisabled =
                                        status === "future" || busy || !onSelectStep;

                                      return (
                                        <li key={beat.beat_id}>
                                          <button
                                            type="button"
                                            data-step-status={status}
                                            aria-current={isCurrent ? "step" : undefined}
                                            disabled={isDisabled}
                                            onClick={() => {
                                              if (!isCurrent) onSelectStep?.(beat.beat_id);
                                              onClose();
                                            }}
                                            className={cn(
                                              "flex w-full items-start gap-2 rounded-[10px] px-2 py-1.5 text-left transition-colors duration-150 motion-reduce:transition-none",
                                              isCurrent
                                                ? "bg-[var(--blue-wash)] text-[var(--ink)]"
                                                : "enabled:cursor-pointer enabled:hover:bg-[var(--glass-tile-hover)]",
                                              isDisabled && "cursor-not-allowed opacity-55",
                                            )}
                                          >
                                            <SyllabusStepBadge
                                              index={beatIdx}
                                              status={status}
                                              isCompleted={isCurrentDone}
                                            />
                                            <span
                                              data-course-content=""
                                              className="min-w-0 flex-1 pt-0.5 text-[12.5px] font-medium leading-snug text-[var(--ink)]"
                                            >
                                              {beat.title}
                                            </span>
                                          </button>
                                        </li>
                                      );
                                    })}

                                {testReady && onStartTest ? (
                                  <li className="mt-1 border-t border-[var(--glass-divider-color)] pt-1">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        onStartTest();
                                        onClose();
                                      }}
                                      className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-2 py-1.5 text-left transition-colors duration-150 hover:bg-[var(--glass-tile-hover)] disabled:cursor-not-allowed disabled:opacity-55 motion-reduce:transition-none"
                                    >
                                      <span
                                        aria-hidden="true"
                                        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--fin-growth-bg)] text-[var(--fin-growth-ink)]"
                                      >
                                        <GraduationCap className="size-3" />
                                      </span>
                                      <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug text-[var(--ink)]">
                                        Short test
                                      </span>
                                      <span className="shrink-0 text-[11px] font-medium text-[var(--blue)]">
                                        Open
                                      </span>
                                    </button>
                                  </li>
                                ) : null}
                              </ol>
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  }

                  if (!unlocked) {
                    return (
                      <li key={lesson.id}>
                        <div className="lg-glass-tile flex flex-col gap-1 rounded-[14px] px-3 py-2.5 opacity-60">
                          <span className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                            <span>Lesson {idx + 1}</span>
                            <span className="inline-flex items-center gap-1">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              <span>Locked</span>
                            </span>
                          </span>
                          <span
                            data-course-content=""
                            className="text-[13px] font-medium leading-snug text-[var(--ink-2)]"
                          >
                            {lesson.title}
                          </span>
                        </div>
                      </li>
                    );
                  }

                  return (
                    <li key={lesson.id}>
                      <Link
                        href={lessonHref(lesson.id)}
                        onClick={onClose}
                        className="lg-glass-tile flex flex-col gap-1 rounded-[14px] px-3 py-2.5 text-left transition-colors duration-150 motion-reduce:transition-none"
                      >
                        <span className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                          <span>Lesson {idx + 1}</span>
                          {done ? (
                            <span className="inline-flex items-center gap-1 font-medium text-[var(--fin-cash-ink)]">
                              <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                              <span>Done</span>
                            </span>
                          ) : started ? (
                            <span className="font-medium text-[var(--blue)]">Resume</span>
                          ) : null}
                        </span>
                        <span
                          data-course-content=""
                          className="text-[13.5px] font-medium leading-snug text-[var(--ink)]"
                        >
                          {lesson.title}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {COURSE_TRACK_GROUPS.map((group) => {
                const courses = COURSE_CATALOG.filter((c) => c.trackGroupId === group.id);
                return (
                  <section key={group.id}>
                    <p className="mb-2 text-[12px] font-semibold text-[var(--muted)]">
                      {group.label}
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {courses.map((course) => {
                        const prog = trackProgressMap.get(course.trackId) ?? {
                          completed: 0,
                          total: course.lessonCount,
                          unlocked: course.order === 1,
                        };
                        const selected = activeCourse.slug === course.slug;
                        const courseDone = prog.total > 0 && prog.completed === prog.total;
                        const pct =
                          prog.total > 0
                            ? Math.min(100, Math.round((prog.completed / prog.total) * 100))
                            : 0;
                        const locked = curriculum ? !prog.unlocked : false;

                        return (
                          <li key={course.slug}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSlug(course.slug);
                                setView("course");
                              }}
                              className={cn(
                                "lg-glass-tile flex w-full cursor-pointer flex-col gap-1.5 rounded-[14px] px-3.5 py-2.5 text-left transition-[background-color,border-color,box-shadow,opacity] duration-150 motion-reduce:transition-none",
                                selected
                                  ? "lg-glass-tile-active"
                                  : locked
                                    ? "opacity-75 hover:opacity-100"
                                    : null,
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
                                  {prog.completed} of {prog.total}
                                </span>
                              </div>
                              <span
                                data-course-content=""
                                className="text-[13.5px] font-semibold text-[var(--ink)]"
                              >
                                {course.title}
                              </span>
                              <div
                                aria-hidden="true"
                                className="lg-glass-progress-track mt-0.5 h-[3px] w-full"
                              >
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-[width] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
                                    courseDone ? "bg-[var(--fin-cash)]" : "bg-[var(--blue)]",
                                  )}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

function SyllabusStepBadge({
  index,
  status,
  isCompleted = false,
}: {
  index: number;
  status: StepStatus;
  isCompleted?: boolean;
}) {
  if (status === "done" || isCompleted) {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
      >
        <Check className="size-3" strokeWidth={2.5} />
      </span>
    );
  }
  if (status === "current") {
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--blue-wash)] ring-1 ring-[var(--blue)]/35"
      >
        <span className="size-1.5 rounded-full bg-[var(--blue)]" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--fill-soft)] font-mono text-[10.5px] font-medium tabular-nums text-[var(--muted)]"
    >
      {index + 1}
    </span>
  );
}
