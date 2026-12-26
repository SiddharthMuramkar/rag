"use client";

// The 7-course journey list: grouped under 3 track dividers, translucent Liquid Glass cards
// with sculpted SVG progress rings around 01–07 numerals, controlled grid-row accordions,
// module subheadings when a course has multiple modules, 3-step & short-test indicators,
// inline optional practice labs, and expandable locked previews.

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Check, ChevronDown, FileCheck2, FlaskConical, Lock, LockOpen } from "lucide-react";
import { LESSON_STATUS_LABELS } from "@/copy/glass/labels";
import {
  classDescription,
  JOURNEY_COPY,
  LESSON_ROW,
  lessonsDone,
  opensAfter,
} from "@/copy/glass/lessons";
import { stepOf } from "@/copy/glass/strings";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import type { CurriculumOverviewResponse, SessionOverview } from "@/generated/api";
import type { CourseOutlineLesson } from "@/generated/courseOutline";
import type { StepNumber } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import {
  COURSE_CATALOG,
  courseByTrackId,
  lessonHref,
  testHref,
  trackDotColor,
  trackGroupOf,
  type TrackGroupId,
} from "@/lib/curriculum/courseCatalog";
import { labHref, PRACTICE_LABS, practiceLab } from "@/lib/curriculum/practiceLabs";
import {
  labTitleFor,
  sessionProgressSummary,
  STEPS_PER_LESSON,
  toOptionalLabPresentation,
} from "@/lib/glassAdapters";
import { readWork, storedText, type Work } from "@/lib/lessonMemory";
import { plainTitle } from "@/lib/links";
import { isOpen, type Progress } from "@/lib/progress";
import { LessonLink, useOpening } from "@/components/lessons/LessonLink";

export interface JourneyLessonRow {
  sessionId: string;
  displayIndex: number;
  /** Plain learner-facing title (`lesson.name`). */
  title: string;
  /** Cleaned lecture title when it adds context beyond `title`. */
  lectureTitle: string | null;
  summary: string;
  href: string;
  locked: boolean;
  completed: boolean;
  started: boolean;
  hasTest: boolean;
  /** Step count per lesson (always 3). Preserved alongside `stepCount` for caller compatibility. */
  beatCount: number;
  stepCount: number;
  /** Current 1-based step (1..3) while in progress; null when completed or not started. */
  step: StepNumber | null;
  /** Completed steps in 0..3. */
  completedSteps: number;
  assessmentPassed: boolean | null;
  inProgressAssessmentId: string | null;
  lockedReason: string | null;
  previousTitle: string | null;
  previousHref: string | null;
}

export interface JourneyModuleGroup {
  moduleId: string;
  title: string;
  lessons: readonly JourneyLessonRow[];
}

export interface JourneyLabRow {
  labId: string;
  title: string;
  summary: string;
  href: string;
  afterSessionId: string;
  isOptional: true;
  /** Practice labs are always optional and never block any lesson or course. */
  isClassGate: false;
  enabled: boolean;
  unlocked: boolean;
  completed: boolean;
  minutes: number | null;
  lockedReason: string | null;
  afterLessonTitle: string | null;
}

export interface JourneyCourseRow {
  trackId: string;
  slug: string;
  order: number;
  title: string;
  shortTitle: string;
  tagline: string;
  trackGroupId: TrackGroupId;
  prerequisiteTitle: string | null;
  locked: boolean;
  completed: boolean;
  completedCount: number;
  totalCount: number;
  testCount: number;
  modules: readonly JourneyModuleGroup[];
  lessons: readonly JourneyLessonRow[];
  labs: readonly JourneyLabRow[];
}

export interface BuildJourneyCoursesOptions {
  /** Optional per-lesson current steps from `Progress.steps`. */
  progressSteps?: Readonly<Record<string, StepNumber>>;
  /** When true (backend unreachable), no lesson or lab is held back. */
  offline?: boolean;
}

const TRACK_DOT: Record<TrackGroupId, string> = {
  foundations: "bg-fin-equity",
  "corporate-finance": "bg-fin-debt",
  "valuation-investing": "bg-fin-growth",
};

const LESSON_ROW_CLASS =
  "flex min-h-[44px] w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] px-3 py-2 text-left text-[14px] leading-snug sm:flex-nowrap";

const CATALOG_LESSON_BY_ID: ReadonlyMap<string, CourseOutlineLesson> = new Map(
  COURSE_CATALOG.flatMap((course) => course.lessons.map((lesson) => [lesson.id, lesson])),
);

const STEP_SLOTS = [1, 2, 3] as const;

function fallbackTrackGroup(trackNumber: number): TrackGroupId {
  if (trackNumber <= 3) return "foundations";
  if (trackNumber === 4) return "corporate-finance";
  return "valuation-investing";
}

function fallbackSlugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolvePlainLessonTitle(entry: SessionOverview): string {
  const explicitName = entry.session.name.trim();
  if (explicitName) return explicitName;
  const catalogName = CATALOG_LESSON_BY_ID.get(entry.session.session_id)?.name.trim();
  if (catalogName) return catalogName;
  return plainTitle(entry.session.title);
}

function resolveLectureSubtitle(plainName: string, rawTitle: string): string | null {
  const cleaned = plainTitle(rawTitle).trim();
  if (!cleaned || cleaned.toLowerCase() === plainName.toLowerCase()) return null;
  return cleaned;
}

function labSummaryFallback(labId: string, rawSummary: string): string {
  const trimmed = rawSummary.trim();
  if (trimmed) return trimmed;
  const meta = practiceLab(labId);
  return meta ? `Find out ${meta.findOut}.` : "";
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function hasLocalActivity(work: Work | null): work is Work {
  if (!work) return false;
  return (
    work.place === 4 ||
    work.furthest > 1 ||
    work.place > 1 ||
    Object.keys(work.answers).length > 0
  );
}

function useLocalLessonWork(sessionId: string, enabled: boolean): Work | null {
  const raw = useSyncExternalStore(
    subscribeNoop,
    () => (enabled ? storedText(sessionId) : null),
    () => null,
  );
  return useMemo(() => (enabled ? readWork(raw) : null), [enabled, raw]);
}

/** "01" to "07": a course's number as the journey shows it. */
export function courseNumber(order: number): string {
  return String(order).padStart(2, "0");
}

/** Build ordered 7-course journey rows from GET /api/curriculum + catalog metadata. */
export function buildJourneyCourses(
  data: CurriculumOverviewResponse,
  options: BuildJourneyCoursesOptions = {},
): JourneyCourseRow[] {
  const offline = Boolean(options.offline);
  const sortedTracks = [...data.tracks].sort((a, b) => a.track.number - b.track.number);

  // Compute previous lesson title & link across the full linear curriculum order.
  const orderedSessions: SessionOverview[] = sortedTracks.flatMap((track) =>
    [...track.modules]
      .sort((a, b) => a.module.order - b.module.order)
      .flatMap((mod) => [...mod.sessions].sort((a, b) => a.session.order - b.session.order)),
  );
  const previousById = new Map<string, { title: string; href: string | null } | null>();
  orderedSessions.forEach((item, idx) => {
    if (idx === 0) {
      previousById.set(item.session.session_id, null);
      return;
    }
    const prev = orderedSessions[idx - 1];
    const prevUnlocked = offline || data.unlock_all || prev.unlocked;
    previousById.set(item.session.session_id, {
      title: resolvePlainLessonTitle(prev),
      href: prevUnlocked ? lessonHref(prev.session.session_id) : null,
    });
  });

  return sortedTracks.map((track) => {
    const meta = courseByTrackId(track.track.track_id);
    const sortedModules = [...track.modules].sort((a, b) => a.module.order - b.module.order);

    let courseLessonIndex = 0;
    const modules: JourneyModuleGroup[] = sortedModules.map((mod) => {
      const sortedSessions = [...mod.sessions].sort((a, b) => a.session.order - b.session.order);
      const lessons: JourneyLessonRow[] = sortedSessions.map((entry) => {
        courseLessonIndex += 1;
        const sessionId = entry.session.session_id;
        const plainName = resolvePlainLessonTitle(entry);
        const summary = sessionProgressSummary(entry, options.progressSteps?.[sessionId]);
        const unlocked = offline || data.unlock_all || summary.unlocked;
        const locked = !unlocked;
        const prev = previousById.get(sessionId) ?? null;

        return {
          sessionId,
          displayIndex: courseLessonIndex,
          title: plainName,
          lectureTitle: resolveLectureSubtitle(plainName, entry.session.title),
          summary: entry.session.summary,
          href: lessonHref(sessionId),
          locked,
          completed: summary.completed,
          started: summary.inProgress,
          hasTest: summary.hasTest,
          beatCount: summary.totalSteps,
          stepCount: summary.totalSteps,
          step: summary.currentStep,
          completedSteps: summary.completedSteps,
          assessmentPassed: summary.assessmentPassed,
          inProgressAssessmentId: summary.inProgressAssessmentId,
          lockedReason: locked
            ? (entry.locked_reason ?? (prev ? opensAfter(prev.title) : null))
            : null,
          previousTitle: prev?.title ?? null,
          previousHref: prev?.href ?? null,
        };
      });
      return {
        moduleId: mod.module.module_id,
        title: mod.module.title,
        lessons,
      };
    });

    const lessons = modules.flatMap((mod) => mod.lessons);
    const lessonById = new Map(lessons.map((lesson) => [lesson.sessionId, lesson]));

    // Only show published / enabled optional practice labs (never disabled stubs or blocking gates).
    const labRowsById = new Map<string, JourneyLabRow>();
    for (const rawLab of track.labs ?? []) {
      if (!rawLab.enabled) continue;
      const presented = toOptionalLabPresentation(rawLab);
      const practiceMeta = practiceLab(presented.labId);
      const anchor = lessonById.get(presented.afterSessionId);
      const unlocked = offline || data.unlock_all || presented.unlocked;
      labRowsById.set(presented.labId, {
        labId: presented.labId,
        title: LAB_TITLES[presented.labId] ?? presented.title ?? labTitleFor(rawLab),
        summary: labSummaryFallback(presented.labId, presented.summary),
        href: labHref(presented.labId),
        afterSessionId: presented.afterSessionId,
        isOptional: true,
        isClassGate: false,
        enabled: true,
        unlocked,
        completed: presented.completed,
        minutes: practiceMeta?.minutes ?? null,
        lockedReason: unlocked
          ? null
          : (presented.lockedReason ?? (anchor ? opensAfter(anchor.title) : null)),
        afterLessonTitle: anchor?.title ?? null,
      });
    }

    // Ensure every published PRACTICE_LABS entry anchored in this track appears cleanly even when
    // a sparse response omits `track.labs`.
    for (const practiceMeta of PRACTICE_LABS) {
      if (labRowsById.has(practiceMeta.id)) continue;
      const anchor = lessonById.get(practiceMeta.after);
      if (!anchor) continue;
      const unlocked = offline || data.unlock_all || anchor.completed;
      labRowsById.set(practiceMeta.id, {
        labId: practiceMeta.id,
        title: LAB_TITLES[practiceMeta.id] ?? practiceMeta.title,
        summary: labSummaryFallback(practiceMeta.id, ""),
        href: labHref(practiceMeta.id),
        afterSessionId: practiceMeta.after,
        isOptional: true,
        isClassGate: false,
        enabled: true,
        unlocked,
        completed: false,
        minutes: practiceMeta.minutes,
        lockedReason: unlocked ? null : opensAfter(anchor.title),
        afterLessonTitle: anchor.title,
      });
    }

    const labs = Array.from(labRowsById.values());
    const totalCount = lessons.length > 0 ? lessons.length : track.total_count;
    const completedCount =
      lessons.length > 0 ? lessons.filter((lesson) => lesson.completed).length : track.completed_count;
    const testCount = lessons.filter((lesson) => lesson.hasTest).length;
    const completed = totalCount > 0 && completedCount >= totalCount;
    const locked =
      !offline &&
      !data.unlock_all &&
      (!track.unlocked || (lessons.length > 0 && lessons.every((lesson) => lesson.locked)));

    return {
      trackId: track.track.track_id,
      slug: meta?.slug ?? fallbackSlugOf(track.track.title),
      order: meta?.order ?? track.track.number,
      title: track.track.title,
      shortTitle: meta?.shortTitle ?? track.track.title,
      tagline:
        classDescription(track.track.track_id) ??
        meta?.description ??
        meta?.tagline ??
        track.track.purpose,
      trackGroupId: meta?.trackGroupId ?? fallbackTrackGroup(track.track.number),
      prerequisiteTitle: meta?.prerequisiteTitle ?? null,
      locked,
      completed,
      completedCount,
      totalCount,
      testCount,
      modules,
      lessons,
      labs,
    };
  });
}

/**
 * Build ordered 7-course journey rows directly from the static course catalog + `Progress`
 * (from `useProgress()`). Keeps CourseJourneyList usable before or without a raw curriculum payload.
 */
export function buildJourneyCoursesFromProgress(
  progress: Progress | null,
  options: { offline?: boolean } = {},
): JourneyCourseRow[] {
  const offline = Boolean(options.offline);
  const done = new Set(progress?.done ?? []);
  const labsDone = new Set(progress?.labsDone ?? []);
  const shaky = new Set(progress?.shaky ?? []);
  const firstLessonId = COURSE_CATALOG[0]?.firstSessionId ?? null;

  const isLessonUnlocked = (lessonId: string): boolean => {
    if (offline) return true;
    if (!progress) return lessonId === firstLessonId;
    return isOpen(progress, lessonId);
  };

  let previousLesson: { title: string; href: string | null } | null = null;

  return COURSE_CATALOG.map((course) => {
    const lessons: JourneyLessonRow[] = course.lessons.map((entry, idx) => {
      const completed = done.has(entry.id);
      const unlocked = isLessonUnlocked(entry.id);
      const locked = !unlocked;
      const step = completed ? null : (progress?.steps[entry.id] ?? null);
      const started = !completed && step !== null;
      const completedSteps = completed ? STEPS_PER_LESSON : step !== null ? step - 1 : 0;
      const prev = previousLesson;
      previousLesson = {
        title: entry.name,
        href: unlocked ? lessonHref(entry.id) : null,
      };

      return {
        sessionId: entry.id,
        displayIndex: idx + 1,
        title: entry.name,
        lectureTitle: resolveLectureSubtitle(entry.name, entry.title),
        summary: "",
        href: lessonHref(entry.id),
        locked,
        completed,
        started,
        hasTest: true,
        beatCount: STEPS_PER_LESSON,
        stepCount: STEPS_PER_LESSON,
        step,
        completedSteps,
        assessmentPassed: shaky.has(entry.id) ? false : null,
        inProgressAssessmentId:
          progress?.halfTest?.lesson === entry.id ? progress.halfTest.test : null,
        lockedReason: locked && prev ? opensAfter(prev.title) : null,
        previousTitle: prev?.title ?? null,
        previousHref: prev?.href ?? null,
      };
    });

    const lessonById = new Map(lessons.map((lesson) => [lesson.sessionId, lesson]));
    const labs: JourneyLabRow[] = PRACTICE_LABS.filter((lab) => lessonById.has(lab.after)).map(
      (lab) => {
        const anchor = lessonById.get(lab.after)!;
        const unlocked =
          offline ||
          (progress ? isOpen(progress, lab.id) || done.has(lab.after) : false);
        return {
          labId: lab.id,
          title: LAB_TITLES[lab.id] ?? lab.title,
          summary: labSummaryFallback(lab.id, ""),
          href: labHref(lab.id),
          afterSessionId: lab.after,
          isOptional: true,
          isClassGate: false,
          enabled: true,
          unlocked,
          completed: labsDone.has(lab.id),
          minutes: lab.minutes,
          lockedReason: unlocked ? null : opensAfter(anchor.title),
          afterLessonTitle: anchor.title,
        };
      },
    );

    const completedCount = lessons.filter((lesson) => lesson.completed).length;
    const totalCount = lessons.length;
    const completed = totalCount > 0 && completedCount >= totalCount;
    const locked = lessons.length > 0 && lessons.every((lesson) => lesson.locked);

    return {
      trackId: course.trackId,
      slug: course.slug,
      order: course.order,
      title: course.title,
      shortTitle: course.shortTitle,
      tagline: classDescription(course.trackId) ?? course.description,
      trackGroupId: course.trackGroupId,
      prerequisiteTitle: course.prerequisiteTitle,
      locked,
      completed,
      completedCount,
      totalCount,
      testCount: totalCount,
      modules: [
        {
          moduleId: course.trackId,
          title: course.title,
          lessons,
        },
      ],
      lessons,
      labs,
    };
  });
}

export function isCourseInProgress(course: JourneyCourseRow): boolean {
  if (course.completed || course.locked) return false;
  return (
    course.completedCount > 0 ||
    course.lessons.some((lesson) => lesson.started || lesson.inProgressAssessmentId !== null)
  );
}

function StepBars({
  completed,
  currentStep,
  locked,
}: {
  completed: boolean;
  currentStep: StepNumber | null;
  locked: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-steps={completed ? "3" : currentStep ? String(currentStep) : "0"}
      className="inline-flex shrink-0 items-center gap-0.5"
    >
      {STEP_SLOTS.map((slot) => {
        const state = completed
          ? "done"
          : currentStep === null
            ? "idle"
            : slot < currentStep
              ? "passed"
              : slot === currentStep
                ? "here"
                : "idle";
        return (
          <i
            key={slot}
            data-step-slot={state}
            className={cn(
              "block h-1.5 w-3 rounded-full transition-colors duration-150",
              state === "done"
                ? "bg-fin-cash"
                : state === "here"
                  ? "bg-[var(--blue)]"
                  : state === "passed"
                    ? "bg-[var(--blue)]/55"
                    : locked
                      ? "bg-[var(--rule)]"
                      : "bg-[var(--glass-progress-track-bg)]",
            )}
          />
        );
      })}
    </span>
  );
}

function OpeningText() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-[var(--blue-deep)]">
      <i
        className="lessons-wait inline-block size-1.5 shrink-0 rounded-full bg-current animate-pulse motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span>{LESSONS.opening}</span>
    </span>
  );
}

/** A quiet "Up next" cue: an accent dot and text, never a pill. */
function UpNextCue() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] font-semibold text-[var(--blue-deep)]">
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--blue)]" />
      {LESSON_STATUS_LABELS.next}
    </span>
  );
}

function OpenLessonContent({
  lesson,
  next,
  completed,
  effectiveStep,
  inProgressLabel,
}: {
  lesson: JourneyLessonRow;
  next: boolean;
  completed: boolean;
  effectiveStep: StepNumber | null;
  inProgressLabel: string | null;
}) {
  const opening = useOpening();

  return (
    <>
      <span className="w-6 shrink-0 font-mono text-[12px] tabular-nums text-[var(--muted)]">
        <span className="sr-only">Lesson</span> {lesson.displayIndex}
      </span>
      <span className="min-w-0 shrink grow basis-[calc(100%-3.25rem)] sm:basis-0">
        <span
          data-course-content=""
          className={cn(
            "block leading-snug",
            next ? "font-semibold text-[var(--ink)]" : "font-medium text-[var(--ink)]",
          )}
        >
          {lesson.title}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2.5 pl-8 sm:pl-0">
        {opening ? (
          <OpeningText />
        ) : (
          <>
            {completed || effectiveStep !== null ? (
              <StepBars completed={completed} currentStep={effectiveStep} locked={false} />
            ) : null}
            {completed ? (
              <span className="inline-flex items-center text-fin-cash-ink">
                <Check aria-hidden="true" className="size-4" strokeWidth={2.4} />
                <span className="sr-only">{LESSON_STATUS_LABELS.done}</span>
              </span>
            ) : null}
            {inProgressLabel ? <span className="sr-only">{inProgressLabel}</span> : null}
            {next && !completed ? <UpNextCue /> : null}
          </>
        )}
      </span>
    </>
  );
}


function JourneyLessonItem({
  lesson,
  next,
  courseOpen,
  progressStep,
  onUnlockAll,
  unlockPending,
}: {
  lesson: JourneyLessonRow;
  next: boolean;
  courseOpen: boolean;
  progressStep?: StepNumber;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewId = useId();

  const isLocked = lesson.locked;
  const localWork = useLocalLessonWork(lesson.sessionId, !isLocked);
  const localActive = hasLocalActivity(localWork);
  const localFinished = localActive && localWork.place === 4;
  const localStep: StepNumber | null =
    localActive && localWork.place !== 4
      ? (Math.min(Math.max(localWork.place, localWork.furthest), STEPS_PER_LESSON) as StepNumber)
      : null;

  const completed = lesson.completed || localFinished;
  const started = !completed && !isLocked && (lesson.started || progressStep !== undefined || localStep !== null);
  const effectiveStep: StepNumber | null =
    completed || !started
      ? null
      : (Math.max(lesson.step ?? 1, progressStep ?? 1, localStep ?? 1) as StepNumber);

  const tabIndex = courseOpen ? undefined : -1;
  const hasInProgressTest = !isLocked && lesson.inProgressAssessmentId !== null;

  // The current row is marked by a soft tint and the "Up next" cue, never a border or glow.
  const recommendedAccentClass = next ? "border border-transparent bg-[var(--glass-tile-active-bg)]" : "";

  const inProgressLabel = started
    ? effectiveStep !== null
      ? `In progress · ${stepOf(effectiveStep, lesson.stepCount)}`
      : "In progress"
    : null;

  const lockedReasonText =
    lesson.lockedReason ??
    (lesson.previousTitle
      ? opensAfter(lesson.previousTitle)
      : "Opens after you finish the earlier lesson.");

  return (
    <li
      data-testid={`journey-lesson-${lesson.sessionId}`}
      data-locked={String(isLocked)}
      data-completed={String(completed)}
      data-state={
        isLocked
          ? "locked"
          : completed
            ? "completed"
            : started
              ? "in_progress"
              : "open"
      }
    >
      {isLocked ? (
        <div
          className={cn(
            "rounded-[10px] border border-transparent transition-[background-color,border-color] duration-180 motion-reduce:transition-none",
            previewOpen
              ? "lg-glass-tile border-[var(--glass-tile-border)]"
              : "hover:bg-[var(--glass-tile-hover)]",
          )}
        >
          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={previewOpen}
            aria-controls={previewId}
            onClick={() => setPreviewOpen((prev) => !prev)}
            className={cn(LESSON_ROW_CLASS, "group cursor-pointer")}
          >
            <span className="w-6 shrink-0 font-mono text-[12px] tabular-nums text-[var(--muted)]">
              <span className="sr-only">Lesson</span> {lesson.displayIndex}
            </span>
            <span className="min-w-0 shrink grow basis-[calc(100%-3.25rem)] sm:basis-0">
              <span data-course-content="" className="block leading-snug text-[var(--ink-2)]">
                {lesson.title}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 pl-8 sm:pl-0">
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] text-[var(--muted)]">
                <Lock
                  aria-label={LESSONS.notOpen}
                  className="size-3.5 shrink-0 text-[var(--faint)]"
                  strokeWidth={1.9}
                />
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "size-3.5 text-[var(--faint)] transition-[transform,opacity] duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none [@media(hover:none)]:opacity-100",
                    previewOpen
                      ? "rotate-180 text-[var(--ink)]"
                      : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                  )}
                />
              </span>
            </span>
          </button>

          <div
            id={previewId}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-250 ease-[var(--ease-spring)] motion-reduce:transition-none",
              previewOpen
                ? "grid-rows-[1fr] opacity-100"
                : "pointer-events-none grid-rows-[0fr] opacity-0",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              {previewOpen ? (
                <div className="lg-glass-divider border-t px-3 pb-3 pt-2.5 sm:pl-12">
                  {lesson.summary ? (
                    <p
                      data-course-content=""
                      className="text-[13px] leading-relaxed text-[var(--ink-2)]"
                    >
                      {lesson.summary}
                    </p>
                  ) : null}

                  <p
                    data-course-content=""
                    className={cn(
                      "text-[12.5px] leading-snug text-[var(--muted)]",
                      lesson.summary && "mt-1.5",
                    )}
                  >
                    {lockedReasonText}
                  </p>

                  {lesson.previousHref || onUnlockAll ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {lesson.previousHref ? (
                        <LessonLink
                          href={lesson.previousHref}
                          tabIndex={tabIndex}
                          className="lg-btn-glass relative inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-medium after:absolute after:-inset-y-[8px] after:inset-x-0 after:content-['']"
                        >
                          <span>{LESSONS.goThere}</span>
                        </LessonLink>
                      ) : null}
                      {onUnlockAll ? (
                        <button
                          type="button"
                          tabIndex={tabIndex}
                          disabled={unlockPending}
                          onClick={onUnlockAll}
                          className="lg-btn-glass relative inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-medium after:absolute after:-inset-y-[8px] after:inset-x-0 after:content-['']"
                        >
                          <LockOpen aria-hidden="true" className="size-3" />
                          <span>{JOURNEY_COPY.unlockAllLabel}</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : hasInProgressTest ? (
        <div
          className={cn(
            "rounded-[10px] transition-[background-color] duration-150 motion-reduce:transition-none",
            next
              ? recommendedAccentClass
              : "border border-transparent hover:bg-[var(--glass-tile-hover)]",
          )}
        >
          <div className={LESSON_ROW_CLASS}>
            <LessonLink
              href={lesson.href}
              eager={next}
              tabIndex={tabIndex}
              className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] sm:flex-nowrap"
            >
              <OpenLessonContent
                lesson={lesson}
                next={next}
                completed={completed}
                effectiveStep={effectiveStep}
                inProgressLabel={inProgressLabel}
              />
            </LessonLink>
          </div>
          <div className="px-3 pb-2 pl-12">
            <Link
              href={testHref(lesson.inProgressAssessmentId!)}
              tabIndex={tabIndex}
              className="lg-btn-glass relative inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-medium text-[var(--blue)] after:absolute after:-inset-y-[8px] after:inset-x-0 after:content-['']"
            >
              <FileCheck2 aria-hidden="true" className="size-3.5" />
              <span>{LESSON_ROW.finishTest}</span>
            </Link>
          </div>
        </div>
      ) : (
        <LessonLink
          href={lesson.href}
          eager={next}
          tabIndex={tabIndex}
          className={cn(
            LESSON_ROW_CLASS,
            "transition-[background-color,color] duration-150 motion-reduce:transition-none",
            next
              ? cn(recommendedAccentClass, "hover:brightness-[0.99]")
              : "border border-transparent hover:bg-[var(--glass-tile-hover)]",
          )}
        >
          <OpenLessonContent
            lesson={lesson}
            next={next}
            completed={completed}
            effectiveStep={effectiveStep}
            inProgressLabel={inProgressLabel}
          />
        </LessonLink>
      )}
    </li>
  );
}

function OpenLabContent({ lab }: { lab: JourneyLabRow }) {
  const opening = useOpening();

  return (
    <>
      <span
        aria-hidden="true"
        className="flex w-6 shrink-0 items-center justify-center text-[var(--muted)]"
      >
        <FlaskConical className="size-4" />
      </span>
      <span className="min-w-0 shrink grow basis-[calc(100%-3.25rem)] sm:basis-0">
        <span data-course-content="" className="block font-medium leading-snug text-[var(--ink)]">
          {lab.title}
        </span>
        {lab.summary ? (
          <span
            data-course-content=""
            className="mt-0.5 block text-[12.5px] leading-snug text-[var(--muted)]"
          >
            {lab.summary}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-2 pl-8 text-[12px] text-[var(--muted)] sm:pl-0">
        {opening ? (
          <OpeningText />
        ) : (
          <>
            <span>{JOURNEY_COPY.optionalLabBadge}</span>
            {lab.completed ? (
              <span className="inline-flex items-center text-fin-cash-ink">
                <Check aria-hidden="true" className="size-4" strokeWidth={2.4} />
                <span className="sr-only">{LESSON_STATUS_LABELS.done}</span>
              </span>
            ) : null}
          </>
        )}
      </span>
    </>
  );
}

function OptionalLabRow({
  lab,
  courseOpen,
}: {
  lab: JourneyLabRow;
  courseOpen: boolean;
}) {
  const tabIndex = courseOpen ? undefined : -1;
  const canOpen = lab.enabled && lab.unlocked;

  return (
    <li
      data-testid={`journey-lab-${lab.labId}`}
      data-optional="true"
      data-gate="false"
      data-enabled={String(lab.enabled)}
      data-locked={String(!lab.unlocked)}
      data-completed={String(lab.completed)}
    >
      {canOpen ? (
        <LessonLink
          href={lab.href}
          tabIndex={tabIndex}
          className={cn(
            LESSON_ROW_CLASS,
            "border border-transparent transition-[background-color] duration-150 hover:bg-[var(--glass-tile-hover)] motion-reduce:transition-none",
          )}
        >
          <OpenLabContent lab={lab} />
        </LessonLink>
      ) : (
        <div className={LESSON_ROW_CLASS}>
          <span
            aria-hidden="true"
            className="flex w-6 shrink-0 items-center justify-center text-[var(--faint)]"
          >
            <FlaskConical className="size-4" />
          </span>
          <span className="min-w-0 shrink grow basis-[calc(100%-3.25rem)] sm:basis-0">
            <span data-course-content="" className="block font-medium leading-snug text-[var(--ink-2)]">
              {lab.title}
            </span>
            {lab.summary ? (
              <span
                data-course-content=""
                className="mt-0.5 block text-[12.5px] leading-snug text-[var(--muted)]"
              >
                {lab.summary}
              </span>
            ) : null}
            {lab.lockedReason ? (
              <span
                data-course-content=""
                className="mt-0.5 block text-[12px] leading-snug text-[var(--muted)]"
              >
                {lab.lockedReason}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 items-center gap-2 pl-8 text-[12px] text-[var(--muted)] sm:pl-0">
            <span>{JOURNEY_COPY.optionalLabBadge}</span>
            <Lock aria-hidden="true" className="size-3.5 shrink-0 text-[var(--faint)]" strokeWidth={1.9} />
            <span className="sr-only">{LESSONS.notOpen}</span>
          </span>
        </div>
      )}
    </li>
  );
}

function CourseCard({
  course,
  open,
  onToggle,
  recommendedSessionId,
  headingLevel,
  progressSteps,
  onUnlockAll,
  unlockPending,
  cardRef,
}: {
  course: JourneyCourseRow;
  open: boolean;
  onToggle: () => void;
  recommendedSessionId: string | null;
  headingLevel: 2 | 3;
  progressSteps?: Readonly<Record<string, StepNumber>>;
  onUnlockAll?: () => void;
  unlockPending?: boolean;
  cardRef?: (node: HTMLLIElement | null) => void;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const SubHeading = headingLevel === 2 ? "h3" : "h4";
  const titleId = useId();
  const panelId = useId();

  const isLocked = course.locked;
  const progressText = `${course.completedCount} of ${course.totalCount}`;
  const progressValueText = lessonsDone(course.completedCount, course.totalCount);
  const percent =
    course.totalCount > 0 ? Math.round((course.completedCount / course.totalCount) * 100) : 0;
  const showModuleSubheadings = course.modules.length > 1;

  const labsByAfterSession = useMemo(() => {
    const grouped = new Map<string, JourneyLabRow[]>();
    const sessionIds = new Set(course.lessons.map((l) => l.sessionId));
    const trailing: JourneyLabRow[] = [];
    for (const lab of course.labs) {
      if (!lab.enabled) continue;
      if (sessionIds.has(lab.afterSessionId)) {
        const list = grouped.get(lab.afterSessionId) ?? [];
        list.push(lab);
        grouped.set(lab.afterSessionId, list);
      } else {
        trailing.push(lab);
      }
    }
    return { grouped, trailing };
  }, [course.labs, course.lessons]);

  const enabledLabCount = course.labs.filter((lab) => lab.enabled).length;
  const countText = `${course.totalCount} ${course.totalCount === 1 ? "lesson" : "lessons"}${
    enabledLabCount > 0
      ? ` · ${enabledLabCount} optional ${enabledLabCount === 1 ? "lab" : "labs"}`
      : ""
  }`;

  return (
    <li
      ref={cardRef}
      data-testid={`journey-course-${course.slug}`}
      data-locked={String(course.locked)}
      data-completed={String(course.completed)}
      className="lg-glass-card scroll-mt-[68px] overflow-hidden rounded-[16px]"
    >
      {/* One header, one affordance: the toggle's hit area stretches over the whole header. */}
      <div className="relative flex items-start gap-3 px-4 py-3.5 sm:px-5">
        <span
          aria-hidden="true"
          className="mt-[3px] w-6 shrink-0 font-mono text-[13px] tabular-nums text-[var(--muted)]"
        >
          {courseNumber(course.order)}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <Heading
              id={titleId}
              data-course-content=""
              className={cn(
                "font-display text-[17px] font-semibold leading-[1.25] tracking-[-0.016em]",
                isLocked ? "text-[var(--ink-2)]" : "text-[var(--ink)]",
              )}
            >
              {course.title}
            </Heading>
            {course.completed ? (
              <span className="inline-flex items-center text-fin-cash-ink">
                <Check aria-hidden="true" className="size-4" strokeWidth={2.4} />
                <span className="sr-only">Completed</span>
              </span>
            ) : null}
            {isLocked ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
                <Lock aria-hidden="true" className="size-3 shrink-0 text-[var(--faint)]" />
                <span className="sr-only">{LESSONS.notOpen}. </span>
                {course.prerequisiteTitle ? (
                  <span>
                    Opens after <span data-course-content="">{course.prerequisiteTitle}</span>
                  </span>
                ) : (
                  <span>Opens as you go</span>
                )}
              </span>
            ) : null}
          </div>

          {course.tagline ? (
            <p
              data-course-content=""
              className="mt-0.5 text-[13px] leading-[1.45] text-[var(--muted)]"
            >
              {course.tagline}
            </p>
          ) : null}

          {course.completedCount > 0 ? (
            <div className="mt-2 flex items-center gap-3">
              <div
                role="progressbar"
                aria-labelledby={titleId}
                aria-valuemin={0}
                aria-valuemax={course.totalCount}
                aria-valuenow={course.completedCount}
                aria-valuetext={progressValueText}
                className="lg-glass-progress-track h-1 min-w-0 flex-1"
              >
                <div
                  className={cn(
                    "lg-glass-progress-fill motion-reduce:transition-none",
                    course.completed && "!bg-fin-cash",
                  )}
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="shrink-0 text-[12px] tabular-nums text-[var(--muted)]">{progressText}</p>
            </div>
          ) : (
            <p className="mt-1.5 text-[12px] tabular-nums text-[var(--muted)]">{countText}</p>
          )}
        </div>

        {/* Controlled glass accordion toggle + smooth CSS grid-row transition */}
        <button
          type="button"
          data-testid={`journey-toggle-${course.slug}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 self-center rounded-full pl-2 text-[12.5px] font-medium text-[var(--ink-2)] transition-colors duration-150 after:absolute after:inset-0 after:content-[''] hover:text-[var(--ink)] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--blue)] motion-reduce:transition-none"
        >
          <span className="sr-only" data-course-content="">
            {course.title}:
          </span>
          <span>{open ? "Hide lessons" : "Show lessons"}</span>
          {course.completedCount > 0 ? <span className="sr-only">, {countText}</span> : null}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
              open && "rotate-180 text-[var(--ink)]",
            )}
          />
        </button>
      </div>

      <div
        id={panelId}
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "lg-glass-divider grid border-t transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-2 pb-2.5 pt-1.5 sm:px-3">
            {course.modules.map((mod, modIndex) => (
              <div
                key={mod.moduleId}
                className={cn(showModuleSubheadings && modIndex > 0 && "mt-3")}
              >
                {showModuleSubheadings ? (
                  <SubHeading
                    data-course-content=""
                    className="px-3 pb-1.5 pt-1 text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--muted)]"
                  >
                    {mod.title}
                  </SubHeading>
                ) : null}

                <ol aria-labelledby={titleId} className="flex flex-col gap-0.5">
                  {mod.lessons.map((lesson) => (
                    <Fragment key={lesson.sessionId}>
                      <JourneyLessonItem
                        lesson={lesson}
                        next={lesson.sessionId === recommendedSessionId}
                        courseOpen={open}
                        progressStep={progressSteps?.[lesson.sessionId]}
                        onUnlockAll={onUnlockAll}
                        unlockPending={unlockPending}
                      />

                      {(labsByAfterSession.grouped.get(lesson.sessionId) ?? []).map((lab) => (
                        <OptionalLabRow key={lab.labId} lab={lab} courseOpen={open} />
                      ))}
                    </Fragment>
                  ))}
                </ol>
              </div>
            ))}

            {labsByAfterSession.trailing.length > 0 ? (
              <ol aria-label="Optional practice labs" className="mt-1 flex flex-col gap-0.5">
                {labsByAfterSession.trailing.map((lab) => (
                  <OptionalLabRow key={lab.labId} lab={lab} courseOpen={open} />
                ))}
              </ol>
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

export interface CourseJourneyListProps {
  courses: readonly JourneyCourseRow[];
  recommendedSessionId: string | null;
  unlockAll: boolean;
  /** Optional slug or trackId from ?course=... to expand and scroll into view on mount. */
  initialCourseSlug?: string | null;
  busy?: boolean;
  headingLevel?: 2 | 3;
  className?: string;
  /** Optional per-lesson current steps from `Progress.steps` (merged with live `lessonMemory.ts`). */
  progressSteps?: Readonly<Record<string, StepNumber>>;
  /** Optional handler to turn on Unlock all lessons inline from locked lesson previews. */
  onUnlockAll?: () => void;
  unlockPending?: boolean;
}

export function CourseJourneyList({
  courses,
  recommendedSessionId,
  unlockAll,
  initialCourseSlug = null,
  busy = false,
  headingLevel = 2,
  className,
  progressSteps,
  onUnlockAll,
  unlockPending = false,
}: CourseJourneyListProps) {
  const matchedInitialSlug = useMemo(() => {
    if (!initialCourseSlug) return null;
    const normalized = initialCourseSlug.trim().toLowerCase();
    const match = courses.find(
      (course) =>
        course.slug.toLowerCase() === normalized || course.trackId.toLowerCase() === normalized,
    );
    return match?.slug ?? null;
  }, [courses, initialCourseSlug]);

  const recommendedSlug = useMemo(() => {
    if (!recommendedSessionId) return null;
    return (
      courses.find((course) =>
        course.lessons.some((lesson) => lesson.sessionId === recommendedSessionId),
      )?.slug ?? null
    );
  }, [courses, recommendedSessionId]);

  const defaultOpenSlug = matchedInitialSlug ?? recommendedSlug ?? courses[0]?.slug ?? null;

  const [manualOpen, setManualOpen] = useState<Record<string, boolean>>({});
  const courseRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const scrolledSlugRef = useRef<string | null>(null);

  useEffect(() => {
    if (!matchedInitialSlug || scrolledSlugRef.current === matchedInitialSlug) return;
    const node = courseRefs.current[matchedInitialSlug];
    if (!node) return;
    scrolledSlugRef.current = matchedInitialSlug;
    if (typeof node.scrollIntoView === "function") {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
    }
  }, [matchedInitialSlug]);

  return (
    <ol
      aria-label="Courses in order"
      aria-busy={busy}
      data-journey="ready"
      className={cn("flex flex-col gap-3.5", className)}
    >
      {courses.map((course, index) => {
        const prevTrackGroupId = index > 0 ? courses[index - 1]?.trackGroupId : null;
        const showTrackHeader = course.trackGroupId !== prevTrackGroupId;
        const trackGroup = showTrackHeader ? trackGroupOf(course.trackGroupId) : null;
        const isOpen = manualOpen[course.slug] ?? course.slug === defaultOpenSlug;

        return (
          <Fragment key={course.trackId}>
            {trackGroup ? (
              <li
                className={cn("flex items-center gap-3 px-1", index === 0 ? "pt-0.5" : "pt-3")}
              >
                <span className="inline-flex shrink-0 items-center gap-2 text-[12px] font-semibold tracking-[-0.005em] text-[var(--muted)]">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: trackDotColor(trackGroup.id) }}
                    className={cn("size-2 rounded-full", TRACK_DOT[trackGroup.id])}
                  />
                  <span>{trackGroup.label}</span>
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
              recommendedSessionId={recommendedSessionId}
              headingLevel={headingLevel}
              progressSteps={progressSteps}
              onUnlockAll={!unlockAll ? onUnlockAll : undefined}
              unlockPending={unlockPending}
              cardRef={(node) => {
                courseRefs.current[course.slug] = node;
              }}
            />
          </Fragment>
        );
      })}
    </ol>
  );
}
