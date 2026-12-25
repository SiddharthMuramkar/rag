"use client";

import { Check, GraduationCap, Lock, Play, X } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { classDescription } from "@/copy/glass/lessons";
import type {
  CurriculumOverviewResponse,
  SessionOverview,
  TrackOverview,
} from "@/generated/api";
import type { StepNumber } from "@/generated/lesson-steps";
import { bffGet } from "@/lib/bff";
import { cn } from "@/lib/cn";
import type { Place } from "@/lib/lessonMemory";
import { lessonHref, plainTitle } from "@/lib/links";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DEFAULT_COURSE_COUNT = 7;
const DEFAULT_LESSON_TOTAL = 163;

interface CourseGroup {
  id: string;
  label: string;
  numbers: readonly number[];
}

const COURSE_GROUPS: readonly CourseGroup[] = [
  { id: "foundations", label: "Foundations", numbers: [1, 2, 3] },
  { id: "corporate", label: "Corporate Finance", numbers: [4] },
  { id: "valuation", label: "Valuation & Investing", numbers: [5, 6, 7] },
];

export type SyllabusStepStatus = "done" | "current" | "available" | "future";

export interface SyllabusStep {
  place: Place;
  /** Display title for the step (falls back to stripping "Go to step N: " from `label`). */
  title?: string;
  /** Accessible or fallback label (e.g. "Go to step 1: Where revenue comes from"). */
  label?: string;
  /** Whether this step is already completed. */
  done?: boolean;
  /** Optional explicit lock flag when a step is not open yet. */
  disabled?: boolean;
}

export interface SyllabusDrawerProps {
  open: boolean;
  /** Active lesson identifier (e.g. `"session.1_00_preview"`). */
  activeSessionId?: string;
  /** Alias for `activeSessionId`. */
  currentSessionId?: string;
  /** Optional active course identifier (e.g. `"track.1_accounting"`). */
  activeTrackId?: string | null;
  /** Optional inline 3-step list for the active lesson. */
  activeSteps?: ReadonlyArray<SyllabusStep>;
  /** Current place within the active lesson (steps 1–3, or 4 for wrap-up). */
  currentPlace?: Place | null;
  /** Furthest step reached in the active lesson (1–3). */
  furthestStep?: StepNumber | null;
  /** Whether the active lesson has been completed. */
  lessonFinished?: boolean;
  /** Whether the active lesson has a 5-question short test (defaults to the curriculum entry). */
  hasTest?: boolean;
  /** Disables step/test actions while a transition is in progress. */
  busy?: boolean;
  /** Called when the learner jumps to a step inside the active lesson. */
  onSelectStep?: (place: Place) => void;
  /** Called when the learner launches the active lesson's short test. */
  onStartTest?: () => void;
  /** Optional id of the trigger button to restore focus to on close. */
  triggerId?: string;
  /** Optional ref of the trigger element to restore focus to on close. */
  returnFocusTo?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

function courseNumber(order: number): string {
  return String(order).padStart(2, "0");
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: unknown }).name === "AbortError"
  );
}

function parseBeatStep(beatId: string | null | undefined): StepNumber | null {
  if (!beatId) return null;
  const match = beatId.match(/\.rung_([123])$/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return parsed === 1 || parsed === 2 || parsed === 3 ? parsed : null;
}

function flattenSessions(track: TrackOverview): SessionOverview[] {
  return [...track.modules]
    .sort((a, b) => a.module.order - b.module.order)
    .flatMap((mod) =>
      [...mod.sessions].sort((a, b) => a.session.order - b.session.order),
    );
}

function sessionDisplayTitle(item: SessionOverview): string {
  const named = item.session.name.trim();
  if (named) return named;
  const cleaned = plainTitle(item.session.title).trim();
  return cleaned || item.session.title;
}

function isTrackLocked(track: TrackOverview, unlockAll: boolean): boolean {
  if (unlockAll) return false;
  if (!track.unlocked) return true;
  const sessions = flattenSessions(track);
  return sessions.length > 0 && sessions.every((item) => !item.unlocked);
}

/** Computes a step's visual and interactive state directly for the 3-step lesson model. */
export function computeStepStatus(
  step: SyllabusStep,
  currentPlace: Place | null = null,
  furthestStep: StepNumber | null = null,
  lessonFinished = false,
): SyllabusStepStatus {
  if (currentPlace !== null && step.place === currentPlace) return "current";
  if (step.done === true || lessonFinished) return "done";
  if (currentPlace === 4 && step.place <= 3) return "done";
  if (furthestStep !== null && step.place <= 3 && furthestStep > step.place) return "done";
  if (step.disabled === true) return "future";
  return "available";
}

/** Clean learner-facing step title without leading "Go to step N: " prefixes. */
export function syllabusStepTitle(step: SyllabusStep): string {
  const explicit = step.title?.trim();
  if (explicit) return explicit;
  const raw = step.label?.trim() ?? "";
  const stripped = raw.replace(/^Go to step \d+:\s*/i, "").trim();
  return stripped || `Step ${step.place}`;
}

interface CurriculumLoadState {
  data: CurriculumOverviewResponse | null;
  failed: boolean;
}

/**
 * Left floating Liquid Glass course syllabus drawer.
 * Lazily fetches `/api/curriculum` when opened (and refreshes on preference changes),
 * lists all 7 courses with expandable lesson views and completion checks, highlights
 * the active lesson with optional inline 3-step navigation, and links to every unlocked lesson.
 */
export function SyllabusDrawer({
  open,
  activeSessionId,
  currentSessionId,
  activeTrackId = null,
  activeSteps,
  currentPlace = null,
  furthestStep = null,
  lessonFinished = false,
  hasTest,
  busy = false,
  onSelectStep,
  onStartTest,
  triggerId = "lesson-breadcrumb-trigger",
  returnFocusTo,
  onClose,
}: SyllabusDrawerProps) {
  const resolvedSessionId = activeSessionId ?? currentSessionId ?? "";

  const [selectedTrack, setSelectedTrack] = useState<{
    forSession: string;
    trackId: string;
  } | null>(null);
  const [view, setView] = useState<"course" | "all">("course");
  const [loadState, setLoadState] = useState<CurriculumLoadState>({
    data: null,
    failed: false,
  });
  const [refreshTick, setRefreshTick] = useState(0);

  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Listen to global unlock_all / preference changes so the syllabus updates live.
  useEffect(() => {
    return onPreferencesChanged(() => {
      setRefreshTick((tick) => tick + 1);
    });
  }, []);

  // Lazily fetch `/api/curriculum` only when opened or refreshed.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    bffGet<CurriculumOverviewResponse>("/api/curriculum", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setLoadState({ data, failed: false });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setLoadState((prev) => ({ data: prev.data, failed: true }));
      });
    return () => {
      controller.abort();
    };
  }, [open, refreshTick]);

  const restoreTriggerFocus = useCallback(() => {
    if (returnFocusTo?.current?.isConnected) {
      returnFocusTo.current.focus();
    } else {
      const trigger = triggerId ? document.getElementById(triggerId) : null;
      if (trigger instanceof HTMLElement) {
        trigger.focus();
      } else if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    }
    previousFocusRef.current = null;
  }, [returnFocusTo, triggerId]);

  const dismissWithFocusRestore = useCallback(() => {
    onCloseRef.current();
    restoreTriggerFocus();
  }, [restoreTriggerFocus]);

  const dismissRef = useRef(dismissWithFocusRestore);
  useEffect(() => {
    dismissRef.current = dismissWithFocusRestore;
  }, [dismissWithFocusRestore]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        dismissRef.current();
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
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const curriculum = loadState.data;
  const loadFailed = loadState.failed;
  const isLoading = open && !curriculum && !loadFailed;

  const orderedTracks = useMemo<TrackOverview[]>(() => {
    if (!curriculum) return [];
    return [...curriculum.tracks].sort((a, b) => a.track.number - b.track.number);
  }, [curriculum]);

  const sessionsByTrack = useMemo(() => {
    const map = new Map<string, SessionOverview[]>();
    for (const track of orderedTracks) {
      map.set(track.track.track_id, flattenSessions(track));
    }
    return map;
  }, [orderedTracks]);

  const defaultTrack = useMemo<TrackOverview | null>(() => {
    if (orderedTracks.length === 0) return null;
    if (activeTrackId) {
      const byTrack = orderedTracks.find((item) => item.track.track_id === activeTrackId);
      if (byTrack) return byTrack;
    }
    if (resolvedSessionId) {
      const bySession = orderedTracks.find((item) =>
        (sessionsByTrack.get(item.track.track_id) ?? []).some(
          (entry) => entry.session.session_id === resolvedSessionId,
        ),
      );
      if (bySession) return bySession;
    }
    const resumeId = curriculum?.resume_session_id;
    if (resumeId) {
      const byResume = orderedTracks.find((item) =>
        (sessionsByTrack.get(item.track.track_id) ?? []).some(
          (entry) => entry.session.session_id === resumeId,
        ),
      );
      if (byResume) return byResume;
    }
    return orderedTracks[0] ?? null;
  }, [activeTrackId, curriculum?.resume_session_id, orderedTracks, resolvedSessionId, sessionsByTrack]);

  const selectedTrackId =
    selectedTrack && selectedTrack.forSession === resolvedSessionId
      ? selectedTrack.trackId
      : null;

  const activeTrack = useMemo<TrackOverview | null>(() => {
    if (!selectedTrackId) return defaultTrack;
    return (
      orderedTracks.find((item) => item.track.track_id === selectedTrackId) ?? defaultTrack
    );
  }, [defaultTrack, orderedTracks, selectedTrackId]);

  const groupedTracks = useMemo(() => {
    if (orderedTracks.length === 0) return [];
    const matched = new Set<string>();
    const groups = COURSE_GROUPS.map((group) => {
      const tracks = orderedTracks.filter((item) =>
        group.numbers.includes(item.track.number),
      );
      for (const track of tracks) matched.add(track.track.track_id);
      return { id: group.id, label: group.label, tracks };
    }).filter((group) => group.tracks.length > 0);

    const remaining = orderedTracks.filter((item) => !matched.has(item.track.track_id));
    if (remaining.length > 0) {
      groups.push({ id: "other", label: "More courses", tracks: remaining });
    }
    return groups;
  }, [orderedTracks]);

  const { overallCompleted, overallTotal, overallPercent } = useMemo(() => {
    if (!curriculum) {
      return { overallCompleted: 0, overallTotal: DEFAULT_LESSON_TOTAL, overallPercent: 0 };
    }
    const completed = curriculum.tracks.reduce((acc, item) => acc + item.completed_count, 0);
    const total = curriculum.tracks.reduce((acc, item) => acc + item.total_count, 0);
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
    return { overallCompleted: completed, overallTotal: total, overallPercent: pct };
  }, [curriculum]);

  function handleRetry() {
    setLoadState((prev) => ({ data: prev.data, failed: false }));
    setRefreshTick((tick) => tick + 1);
  }

  if (!open) return null;

  const courseCount = orderedTracks.length || DEFAULT_COURSE_COUNT;
  const activeSessions = activeTrack
    ? (sessionsByTrack.get(activeTrack.track.track_id) ?? [])
    : [];
  const activeDescription = activeTrack
    ? (classDescription(activeTrack.track.track_id) ?? activeTrack.track.purpose.trim())
    : "";

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="syllabus-backdrop"
        onClick={dismissWithFocusRestore}
        className="fixed inset-0 z-40 bg-black/22 backdrop-blur-[4px] transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none dark:bg-black/38"
      />

      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Course syllabus"
        data-testid="syllabus-drawer"
        className="lg-glass-sheet fixed inset-y-2 left-2 z-50 flex w-[336px] max-w-[calc(100vw-16px)] shrink-0 flex-col overflow-hidden rounded-[20px] text-[var(--ink)] forced-colors:border forced-colors:border-[CanvasText] starting:-translate-x-4 starting:opacity-0"
      >
        {/* Top bar */}
        <div className="lg-glass-divider flex h-[50px] shrink-0 items-center justify-between border-b px-4 forced-colors:border-[CanvasText]">
          <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Syllabus
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close syllabus"
            onClick={dismissWithFocusRestore}
            className="lg-btn-icon h-8 w-8 forced-colors:border forced-colors:border-[ButtonText]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Overall Progress + View Switch */}
        <div className="lg-glass-divider shrink-0 border-b px-4 py-3 forced-colors:border-[CanvasText]">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[var(--muted)]">Overall progress</span>
            <span className="tabular-nums font-medium text-[var(--ink)]">
              {overallCompleted} / {overallTotal} lessons
            </span>
          </div>
          <div aria-hidden="true" className="lg-glass-progress-track mt-2 h-[5px] w-full">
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
              All {courseCount} courses
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="studio-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
          {loadFailed && curriculum ? (
            <div
              role="status"
              className="mb-3 flex items-center justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--raised)] px-3 py-2 text-[12px] text-[var(--muted)]"
            >
              <span>Couldn&apos;t refresh progress.</span>
              <button
                type="button"
                onClick={handleRetry}
                className="shrink-0 cursor-pointer font-medium text-[var(--blue)] hover:underline"
              >
                Try again
              </button>
            </div>
          ) : null}

          {isLoading ? (
            <div
              role="status"
              aria-live="polite"
              className="lg-glass-tile flex flex-col gap-2.5 rounded-[14px] p-4"
            >
              <p className="text-[13px] font-medium text-[var(--muted)]">
                Loading your courses…
              </p>
              <div className="h-3 w-3/4 rounded-full bg-[var(--fill-soft)]" aria-hidden="true" />
              <div className="h-3 w-1/2 rounded-full bg-[var(--fill-soft)]" aria-hidden="true" />
            </div>
          ) : loadFailed && !curriculum ? (
            <div
              role="alert"
              className="lg-glass-tile flex flex-col items-start gap-3 rounded-[14px] p-4"
            >
              <p className="text-[13px] leading-relaxed text-[var(--muted)]">
                We couldn&apos;t load the course list. Try again.
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="lg-btn-glass cursor-pointer rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink)]"
              >
                Try again
              </button>
            </div>
          ) : view === "course" && activeTrack ? (
            <div className="flex flex-col gap-3">
              <div className="lg-glass-tile rounded-[14px] p-3.5">
                <div className="flex items-center justify-between text-[12px] text-[var(--muted)]">
                  <span>Course {courseNumber(activeTrack.track.number)}</span>
                  <span className="tabular-nums">
                    {activeTrack.completed_count} of {activeTrack.total_count} done
                  </span>
                </div>
                <h3
                  data-course-content=""
                  className="mt-1 font-display text-[17px] font-semibold leading-snug text-[var(--ink)]"
                >
                  {activeTrack.track.title}
                </h3>
                {activeDescription ? (
                  <p
                    data-course-content=""
                    className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]"
                  >
                    {activeDescription}
                  </p>
                ) : null}
              </div>

              <ol className="flex flex-col gap-1.5" aria-label="Course lessons">
                {activeSessions.map((item, idx) => {
                  const sessionId = item.session.session_id;
                  const title = sessionDisplayTitle(item);
                  const isCurrentLesson =
                    resolvedSessionId !== "" && sessionId === resolvedSessionId;
                  const unlocked = Boolean(
                    curriculum?.unlock_all || item.unlocked || isCurrentLesson,
                  );
                  const done = item.completed || (isCurrentLesson && lessonFinished);
                  const started = item.started;
                  const stepHint = parseBeatStep(item.current_beat_id);

                  if (isCurrentLesson) {
                    const steps = activeSteps ?? [];
                    const showShortTest =
                      Boolean(onStartTest) && (hasTest ?? item.session.has_test ?? true);
                    const hasInlineControls = steps.length > 0 || showShortTest;

                    if (!hasInlineControls) {
                      return (
                        <li key={sessionId}>
                          <Link
                            href={lessonHref(sessionId)}
                            aria-current="page"
                            data-active-lesson="true"
                            onClick={onClose}
                            className="lg-glass-tile lg-glass-tile-active flex flex-col gap-1 rounded-[14px] p-3 text-left transition-colors duration-150 motion-reduce:transition-none"
                          >
                            <span className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                              <span className="font-medium text-[var(--blue)]">
                                Lesson {idx + 1}
                              </span>
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--blue)]">
                                <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                <span>
                                  {done
                                    ? "Reviewing"
                                    : stepHint
                                      ? `Step ${stepHint} of 3`
                                      : "In progress"}
                                </span>
                              </span>
                            </span>
                            <span
                              data-course-content=""
                              className="mt-0.5 text-[13.5px] font-semibold leading-snug text-[var(--ink)]"
                            >
                              {title}
                            </span>
                          </Link>
                        </li>
                      );
                    }

                    return (
                      <li key={sessionId}>
                        <div
                          data-active-lesson="true"
                          className="lg-glass-tile lg-glass-tile-active overflow-hidden rounded-[14px]"
                        >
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
                              {title}
                            </span>
                          </div>

                          <div className="lg-glass-divider border-t px-2 py-2">
                            <ol
                              className="flex flex-col gap-0.5"
                              aria-label="Active lesson steps"
                            >
                              {steps.map((step, stepIdx) => {
                                const status = computeStepStatus(
                                  step,
                                  currentPlace,
                                  furthestStep,
                                  done,
                                );
                                const isCurrent = status === "current";
                                const isCurrentDone =
                                  isCurrent &&
                                  (step.done === true ||
                                    done ||
                                    currentPlace === 4 ||
                                    (furthestStep !== null &&
                                      step.place <= 3 &&
                                      furthestStep > step.place));
                                const isDisabled =
                                  status === "future" || busy || !onSelectStep;

                                return (
                                  <li key={step.place}>
                                    <button
                                      type="button"
                                      data-step-place={step.place}
                                      data-step-status={status}
                                      aria-current={isCurrent ? "step" : undefined}
                                      disabled={isDisabled}
                                      onClick={() => {
                                        if (!isCurrent) onSelectStep?.(step.place);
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
                                        index={stepIdx}
                                        status={status}
                                        isCompleted={isCurrentDone}
                                      />
                                      <span
                                        data-course-content=""
                                        className="min-w-0 flex-1 pt-0.5 text-[12.5px] font-medium leading-snug text-[var(--ink)]"
                                      >
                                        {syllabusStepTitle(step)}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}

                              {showShortTest ? (
                                <li
                                  className={cn(
                                    steps.length > 0 &&
                                      "mt-1 border-t border-[var(--glass-divider-color)] pt-1",
                                  )}
                                >
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      onStartTest?.();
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
                        </div>
                      </li>
                    );
                  }

                  if (!unlocked) {
                    return (
                      <li key={sessionId}>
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
                            {title}
                          </span>
                        </div>
                      </li>
                    );
                  }

                  return (
                    <li key={sessionId}>
                      <Link
                        href={lessonHref(sessionId)}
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
                            <span className="font-medium text-[var(--blue)]">
                              {stepHint ? `Resume · Step ${stepHint} of 3` : "Resume"}
                            </span>
                          ) : null}
                        </span>
                        <span
                          data-course-content=""
                          className="text-[13.5px] font-medium leading-snug text-[var(--ink)]"
                        >
                          {title}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {groupedTracks.map((group) => (
                <section key={group.id}>
                  <p className="mb-2 text-[12px] font-semibold text-[var(--muted)]">
                    {group.label}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {group.tracks.map((track) => {
                      const trackId = track.track.track_id;
                      const selected = activeTrack?.track.track_id === trackId;
                      const courseDone =
                        track.total_count > 0 &&
                        track.completed_count >= track.total_count;
                      const pct =
                        track.total_count > 0
                          ? Math.min(
                              100,
                              Math.round((track.completed_count / track.total_count) * 100),
                            )
                          : 0;
                      const locked = isTrackLocked(track, Boolean(curriculum?.unlock_all));

                      return (
                        <li key={trackId}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTrack({
                                forSession: resolvedSessionId,
                                trackId,
                              });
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
                                  {courseNumber(track.track.number)}
                                </span>
                                {locked ? (
                                  <Lock
                                    className="h-3 w-3 text-[var(--faint)]"
                                    aria-label="Locked"
                                  />
                                ) : courseDone ? (
                                  <Check
                                    className="h-3 w-3 text-[var(--fin-cash-ink)]"
                                    strokeWidth={2.5}
                                    aria-label="Done"
                                  />
                                ) : null}
                              </span>
                              <span className="tabular-nums">
                                {track.completed_count} of {track.total_count}
                              </span>
                            </div>
                            <span
                              data-course-content=""
                              className="text-[13.5px] font-semibold text-[var(--ink)]"
                            >
                              {track.track.title}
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
              ))}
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
  status: SyllabusStepStatus;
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

export default SyllabusDrawer;
