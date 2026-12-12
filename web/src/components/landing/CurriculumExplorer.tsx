"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  Clock,
  Cloud,
  Compass,
  Layers,
  Lock,
  LockOpen,
  RotateCcw,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { StudioPillLink, VisionPill } from "@/components/brand/BrandMark";
import { cn } from "@/components/workspace/cn";
import type { WidgetName } from "@/lib/a2ui/schemas";
import { courseEntryHref, lessonHref } from "@/lib/course/routes";
import {
  COURSE_MODULES,
  COURSE_TRACKS,
  getCourseBySlug,
  getTotalEstimatedHours,
  getTotalUnitCount,
  getTrackById,
  type CourseLevel,
  type CourseModule,
  type LessonUnit,
  type TrackId,
} from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";

type TrackFilter = "all" | TrackId;
type DifficultyFilter = "all" | "Introductory" | "Core" | "Advanced";
type ActivityKind = "Visual Guide" | "Interactive Model" | "Practice Check" | "Lesson Exam";
type LessonProgressStatus = "mastered" | "in_progress" | "open" | "locked";

const DIFFICULTY_OPTIONS: readonly Exclude<DifficultyFilter, "all">[] = [
  "Introductory",
  "Core",
  "Advanced",
];

const SUGGESTED_QUERIES = [
  "Balance sheet",
  "Cash flow",
  "Compounding",
  "Valuation",
  "Risk",
] as const;

const TRACK_DOT: Record<TrackId, string> = {
  foundations: "bg-fin-equity",
  "corporate-finance": "bg-fin-debt",
  "valuation-investing": "bg-fin-growth",
};

const LEVEL_BADGE_STYLE: Partial<Record<CourseLevel, string>> = {
  Introductory: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
  Core: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  Advanced: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
};

const INTERACTIVE_MODEL_KINDS = new Set<WidgetName>([
  "ValuationCalculator",
  "CompoundGrowthVisualizer",
  "CashFlowTimelineChart",
  "DistributionChart",
  "CapitalStructureCurveChart",
  "SensitivityMatrix",
]);

function getStepActivityLabel(visualType: WidgetName): ActivityKind {
  if (visualType === "ConceptQuizCard") return "Practice Check";
  if (visualType === "LessonAssessmentCard") return "Lesson Exam";
  if (INTERACTIVE_MODEL_KINDS.has(visualType)) return "Interactive Model";
  return "Visual Guide";
}

function buildCourseHaystack(course: CourseModule): string {
  const track = getTrackById(course.trackId);
  return [
    course.title,
    course.shortTitle,
    course.tagline,
    course.outcome,
    course.level,
    track.label,
  ]
    .join(" ")
    .toLowerCase();
}

function buildLessonHaystack(course: CourseModule, unit: LessonUnit): string {
  const stepText = unit.steps
    .map((step) => `${step.title} ${getStepActivityLabel(step.widget)}`)
    .join(" ");

  return [
    course.title,
    course.shortTitle,
    unit.title,
    unit.summary,
    unit.level,
    stepText,
  ]
    .join(" ")
    .toLowerCase();
}

function formatCourseNum(order: number): string {
  return String(order).padStart(2, "0");
}

function LessonSyllabusRow({
  course,
  unit,
  isExpanded,
  courseExpanded,
  status,
  bestScore,
  prerequisiteLabel,
  unlockPending,
  unlockError,
  onToggle,
  onUnlockAndStart,
}: {
  course: CourseModule;
  unit: LessonUnit;
  isExpanded: boolean;
  courseExpanded: boolean;
  status: LessonProgressStatus;
  bestScore: number | null;
  prerequisiteLabel: string | null;
  unlockPending: boolean;
  unlockError: boolean;
  onToggle: () => void;
  onUnlockAndStart: (href: string) => void;
}) {
  const stepsPanelId = useId();
  const href = lessonHref(course.slug, unit.id);
  const tabIndex = courseExpanded ? undefined : -1;

  const distinctActivities = useMemo(
    () => Array.from(new Set(unit.steps.map((step) => getStepActivityLabel(step.widget)))),
    [unit.steps],
  );

  const hasInteractiveModel = distinctActivities.includes("Interactive Model");
  const hasPracticeCheck = distinctActivities.includes("Practice Check");
  const formatSummary = hasInteractiveModel
    ? "Interactive model"
    : hasPracticeCheck
      ? "Practice check"
      : "Visual guide";

  return (
    <li
      data-testid={`syllabus-lesson-${unit.id}`}
      className="px-5 py-4 transition-colors duration-150 [@media(hover:hover)]:hover:bg-[var(--fill-soft)]/50 motion-reduce:transition-none sm:px-6"
    >
      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          {/* Quiet monochrome lesson metadata line — zero badge spam */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[var(--muted)]">
            <span className="font-semibold tabular-nums text-[var(--ink-2)]">
              Lesson {unit.order}
            </span>
            <span aria-hidden="true" className="text-[var(--faint)]">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums">
              <Clock aria-hidden="true" className="size-3 opacity-80" />
              {unit.duration}
            </span>
            <span aria-hidden="true" className="text-[var(--faint)]">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums">
              <Layers aria-hidden="true" className="size-3 opacity-80" />
              {unit.steps.length} {unit.steps.length === 1 ? "topic" : "topics"}
            </span>
            <span aria-hidden="true" className="text-[var(--faint)]">
              ·
            </span>
            <span>{formatSummary}</span>
            {status === "mastered" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-fin-cash-border bg-fin-cash-bg px-2 py-px text-[11px] font-semibold text-fin-cash-ink">
                <Check aria-hidden="true" className="size-3" strokeWidth={2.4} />
                {bestScore !== null ? `Mastered ${bestScore}%` : "Mastered"}
              </span>
            ) : status === "in_progress" ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-fin-equity-border bg-fin-equity-bg px-2 py-px text-[11px] font-semibold text-fin-equity-ink">
                In progress
              </span>
            ) : null}
          </div>

          {/* Lesson title & summary */}
          <h4 className="mt-1.5 font-display text-[18px] font-semibold leading-[1.24] tracking-[-0.02em] text-[var(--ink)]">
            {unit.title}
          </h4>
          <p className="mt-1 max-w-[74ch] text-[13.5px] leading-[1.56] text-[var(--muted)]">
            {unit.summary}
          </p>
        </div>

        {/* Progress-aware lesson action controls */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end">
          {status === "locked" ? (
            <button
              type="button"
              tabIndex={tabIndex}
              onClick={onToggle}
              aria-expanded={isExpanded}
              aria-controls={stepsPanelId}
              className="lg-btn-glass h-auto min-h-[44px] gap-1.5 px-3.5 py-2 text-[12.5px] font-medium md:h-[34px] md:min-h-0 md:py-0"
            >
              <Lock aria-hidden="true" className="size-3 text-[var(--faint)]" />
              <span>{isExpanded ? "Hide preview" : "Preview"}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                  isExpanded && "rotate-180",
                )}
              />
            </button>
          ) : (
            <>
              <Link
                href={href}
                tabIndex={tabIndex}
                className={cn(
                  "h-auto min-h-[44px] gap-1.5 px-3.5 py-2 text-[13px] font-medium md:h-[34px] md:min-h-0 md:py-0",
                  status === "in_progress" ? "lg-btn-primary" : "lg-btn-glass",
                )}
              >
                <span>
                  {status === "mastered"
                    ? "Review lesson"
                    : status === "in_progress"
                      ? "Resume lesson"
                      : "Start lesson"}
                </span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>

              <button
                type="button"
                tabIndex={tabIndex}
                onClick={onToggle}
                aria-expanded={isExpanded}
                aria-controls={stepsPanelId}
                className="lg-btn-ghost h-auto min-h-[44px] gap-1.5 px-3 py-2 text-[12px] font-medium md:h-[30px] md:min-h-0 md:px-2.5 md:py-0"
              >
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "size-3.5 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                    isExpanded && "rotate-180",
                  )}
                />
                <span>
                  {isExpanded
                    ? `Hide ${unit.steps.length} topics`
                    : `Preview ${unit.steps.length} topics`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable lesson topics breakdown */}
      <div id={stepsPanelId} hidden={!isExpanded} className="mt-3.5">
        {isExpanded ? (
          <div className="lg-glass-tile animate-order-filed rounded-[14px] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-[var(--muted)]">Inside this lesson</p>
              {status === "locked" && prerequisiteLabel ? (
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--muted)]">
                  <Lock aria-hidden="true" className="size-3 text-[var(--faint)]" />
                  <span>Unlocks after {prerequisiteLabel}</span>
                </span>
              ) : null}
            </div>

            <ol aria-label={`${unit.title} topics`} className="mt-2.5 flex flex-col gap-1.5">
              {unit.steps.map((step) => {
                const activityLabel = getStepActivityLabel(step.widget);
                return (
                  <li
                    key={step.id}
                    className="lg-glass-tile flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--glass-tile-border)] bg-[var(--glass-segment-bg)] font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-2)]">
                        {step.order}
                      </span>
                      <p className="min-w-0 text-[13.5px] font-medium leading-snug text-[var(--ink)]">
                        {step.title}
                      </p>
                    </div>

                    <span className="shrink-0 font-mono text-[11px] text-[var(--muted)]">
                      {activityLabel}
                    </span>
                  </li>
                );
              })}

              {/* Lesson Mastery Check capstone step — single calm badge, no duplicate pill */}
              <li className="lg-glass-tile flex flex-col gap-2 rounded-[10px] border-dashed px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--blue-wash)] text-[var(--blue)]">
                    <Award aria-hidden="true" className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-semibold leading-snug text-[var(--ink)]">
                        Lesson Mastery Check
                      </p>
                      <span className="inline-flex items-center rounded-full border border-fin-cash-border bg-fin-cash-bg px-2 py-0.5 text-[11px] font-medium text-fin-cash-ink">
                        75%+ unlocks next lesson
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] leading-[1.45] text-[var(--muted)]">
                      {unit.postclassSessions.length > 0
                        ? "Real post-class questions from Prof. Damodaran's NYU Stern exams, with clear explanations and quick review links."
                        : "Capstone review connecting this business stage across Accounting, Corporate Finance, Valuation, and Investing."}
                    </p>
                  </div>
                </div>
              </li>
            </ol>

            {/* Inviting inline action bar for guided-order locked lessons (no bait-and-switch redirect) */}
            {status === "locked" ? (
              <div className="lg-glass-divider mt-3.5 flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12.5px] leading-snug text-[var(--ink-2)]">
                  Locked in guided order. Jump straight in or continue your path.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    tabIndex={tabIndex}
                    disabled={unlockPending}
                    onClick={() => onUnlockAndStart(href)}
                    className="lg-btn-primary h-auto min-h-[44px] gap-1.5 px-3.5 py-2 text-[12.5px] font-medium md:h-8 md:min-h-0 md:py-0"
                  >
                    <LockOpen aria-hidden="true" className="size-3.5" />
                    <span>{unlockPending ? "Unlocking…" : "Unlock all & start"}</span>
                  </button>
                  <Link
                    href="/learn"
                    tabIndex={tabIndex}
                    className="lg-btn-glass h-auto min-h-[44px] px-3 py-2 text-[12.5px] font-medium md:h-8 md:min-h-0 md:py-0"
                  >
                    Continue guided path
                  </Link>
                </div>
                {unlockError ? (
                  <p role="alert" className="w-full text-[12px] text-fin-risk-ink">
                    Couldn&apos;t unlock right now. You can unlock anytime from{" "}
                    <Link href="/learn" tabIndex={tabIndex} className="underline underline-offset-2">
                      your course journey
                    </Link>
                    .
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Interactive 7-Course, 45-Lesson Syllabus Explorer for /curriculum.
 * Plain-English labels throughout — zero course codes, zero engineering jargon.
 */
export function CurriculumExplorer() {
  const railHeadingId = useId();
  const explorerHeadingId = useId();
  const policyHeadingId = useId();

  // Read-only progress snapshot (no background server fetch on /curriculum).
  const { isCompleted, lessonState, unlockAllMode, journey, setUnlockAllMode } =
    useCourseProgress();

  const [selectedTrack, setSelectedTrack] = useState<TrackFilter>("all");
  const [selectedLevel, setSelectedLevel] = useState<DifficultyFilter>("all");
  const [query, setQuery] = useState("");
  const [focusedCourseSlug, setFocusedCourseSlug] = useState<string | null>(null);
  const [scrollActiveSlug, setScrollActiveSlug] = useState<string | null>(
    COURSE_MODULES[0]?.slug ?? null,
  );
  const [expandedCourseSlugs, setExpandedCourseSlugs] = useState<ReadonlySet<string>>(
    () => new Set<string>(COURSE_MODULES[0] ? [COURSE_MODULES[0].slug] : []),
  );
  const [expandedLessonIds, setExpandedLessonIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [unlockPending, setUnlockPending] = useState(false);
  const [unlockError, setUnlockError] = useState(false);

  const courseRefs = useRef<Record<string, HTMLElement | null>>({});
  const pendingScrollSlugRef = useRef<string | null>(null);
  const railClickLockUntilRef = useRef(0);

  const metrics = useMemo(() => {
    const totalCourses = COURSE_MODULES.length;
    const totalLessons = getTotalUnitCount();
    const totalHours = getTotalEstimatedHours();
    return { totalCourses, totalLessons, totalHours };
  }, []);

  // Build read-only progress and guided-order lock lookup across all 7 courses.
  const progressMap = useMemo(() => {
    const journeyCourseBySlug = new Map(
      (journey?.courses ?? []).map((course) => [course.slug, course]),
    );
    const journeyLessonById = new Map(
      (journey?.courses ?? []).flatMap((course) =>
        course.lessons.map((lesson) => [lesson.lesson_id, lesson] as const),
      ),
    );

    const effectiveUnlockAll = journey?.unlock_all_mode ?? unlockAllMode;

    const lessonMastered = new Map<string, boolean>();
    const lessonInProgress = new Map<string, boolean>();
    const lessonBestScore = new Map<string, number | null>();

    for (const course of COURSE_MODULES) {
      for (const unit of course.units) {
        const jLesson = journeyLessonById.get(unit.id);
        const saved = lessonState(unit.id);
        const mastered = jLesson ? jLesson.mastered : isCompleted(unit.id) || Boolean(saved?.mastered);
        const status = jLesson?.status ?? saved?.status ?? "not_started";
        const inProg = !mastered && status !== "not_started";
        const score =
          saved && (saved.mastered || saved.attempts > 0) && saved.best_score > 0
            ? Math.round(saved.best_score * 100)
            : null;
        lessonMastered.set(unit.id, mastered);
        lessonInProgress.set(unit.id, inProg);
        lessonBestScore.set(unit.id, score);
      }
    }

    const courseUnlocked = new Map<string, boolean>();
    const courseMasteredCount = new Map<string, number>();
    const courseCompleted = new Map<string, boolean>();
    const courseHasActivity = new Map<string, boolean>();
    const lessonStatus = new Map<string, LessonProgressStatus>();

    for (let idx = 0; idx < COURSE_MODULES.length; idx += 1) {
      const course = COURSE_MODULES[idx];
      const prevCourse = idx > 0 ? COURSE_MODULES[idx - 1] : null;
      const jCourse = journeyCourseBySlug.get(course.slug);

      const masteredCount = course.units.filter((u) => lessonMastered.get(u.id)).length;
      const completed = course.units.length > 0 && masteredCount === course.units.length;
      const anyActivity =
        masteredCount > 0 || course.units.some((u) => lessonInProgress.get(u.id));
      const prevCompleted = prevCourse
        ? prevCourse.units.every((u) => lessonMastered.get(u.id))
        : true;
      const unlocked = jCourse
        ? jCourse.unlocked
        : effectiveUnlockAll || course.order === 1 || prevCompleted || anyActivity;

      courseMasteredCount.set(course.slug, masteredCount);
      courseCompleted.set(course.slug, completed);
      courseHasActivity.set(course.slug, anyActivity);
      courseUnlocked.set(course.slug, unlocked);

      for (let uIdx = 0; uIdx < course.units.length; uIdx += 1) {
        const unit = course.units[uIdx];
        const jLesson = journeyLessonById.get(unit.id);
        const mastered = lessonMastered.get(unit.id) ?? false;
        const inProg = lessonInProgress.get(unit.id) ?? false;
        const prevUnitMastered =
          uIdx === 0 ? true : (lessonMastered.get(course.units[uIdx - 1].id) ?? false);
        const unitUnlocked = jLesson
          ? jLesson.unlocked
          : effectiveUnlockAll || (unlocked && (uIdx === 0 || prevUnitMastered || mastered || inProg));

        let st: LessonProgressStatus;
        if (!unitUnlocked) st = "locked";
        else if (mastered) st = "mastered";
        else if (inProg) st = "in_progress";
        else st = "open";
        lessonStatus.set(unit.id, st);
      }
    }

    const anyProgress = Array.from(courseHasActivity.values()).some(Boolean);

    return {
      effectiveUnlockAll,
      anyProgress,
      lessonMastered,
      lessonBestScore,
      lessonStatus,
      courseUnlocked,
      courseMasteredCount,
      courseCompleted,
      courseHasActivity,
    };
  }, [isCompleted, journey, lessonState, unlockAllMode]);

  const searchIndex = useMemo(
    () =>
      COURSE_MODULES.map((course) => ({
        course,
        courseHaystack: buildCourseHaystack(course),
        indexedUnits: course.units.map((unit) => ({
          unit,
          haystack: buildLessonHaystack(course, unit),
        })),
      })),
    [],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const queryTokens = useMemo(
    () => (normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : []),
    [normalizedQuery],
  );

  const filteredCourses = useMemo(() => {
    const results: Array<{ course: CourseModule; units: readonly LessonUnit[] }> = [];

    for (const entry of searchIndex) {
      const { course, courseHaystack, indexedUnits } = entry;
      if (selectedTrack !== "all" && course.trackId !== selectedTrack) {
        continue;
      }

      const courseMatchesQuery =
        queryTokens.length === 0 ||
        queryTokens.every((token) => courseHaystack.includes(token));

      const matchingUnits = indexedUnits
        .filter(({ unit, haystack }) => {
          if (selectedLevel !== "all" && unit.level !== selectedLevel) {
            return false;
          }
          if (queryTokens.length === 0 || courseMatchesQuery) {
            return true;
          }
          return queryTokens.every((token) => haystack.includes(token));
        })
        .map(({ unit }) => unit);

      if (matchingUnits.length > 0) {
        results.push({ course, units: matchingUnits });
      }
    }

    return results;
  }, [searchIndex, selectedTrack, selectedLevel, queryTokens]);

  const visibleCourseSlugs = useMemo(
    () => new Set(filteredCourses.map((item) => item.course.slug)),
    [filteredCourses],
  );

  const matchedLessonCount = useMemo(
    () => filteredCourses.reduce((sum, item) => sum + item.units.length, 0),
    [filteredCourses],
  );
  const matchedCourseCount = filteredCourses.length;
  const hasActiveFilters =
    selectedTrack !== "all" || selectedLevel !== "all" || normalizedQuery !== "";

  // IntersectionObserver scroll-spy for the 7-item Liquid Glass sequence stepper.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = filteredCourses
      .map(({ course }) => ({ slug: course.slug, el: courseRefs.current[course.slug] }))
      .filter((entry): entry is { slug: string; el: HTMLElement } => Boolean(entry.el));
    if (elements.length === 0) return;

    const visibleRatios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const slug = entry.target.getAttribute("data-course-slug");
          if (!slug) continue;
          if (entry.isIntersecting) {
            visibleRatios.set(slug, entry.intersectionRatio);
          } else {
            visibleRatios.delete(slug);
          }
        }
        if (Date.now() < railClickLockUntilRef.current) return;
        let topSlug: string | null = null;
        for (const { slug } of elements) {
          if (visibleRatios.has(slug)) {
            topSlug = slug;
            break;
          }
        }
        if (topSlug) {
          setScrollActiveSlug(topSlug);
          setFocusedCourseSlug((current) => (current && current !== topSlug ? null : current));
        }
      },
      { rootMargin: "-140px 0px -55% 0px", threshold: [0, 0.15, 0.4] },
    );

    for (const { el } of elements) observer.observe(el);
    return () => observer.disconnect();
  }, [filteredCourses]);

  const scrollToCourse = useCallback((slug: string) => {
    const target = courseRefs.current[slug];
    if (!target || typeof target.scrollIntoView !== "function") return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }, []);

  useEffect(() => {
    const slug = pendingScrollSlugRef.current;
    if (!slug) return;
    if (!visibleCourseSlugs.has(slug)) return;
    pendingScrollSlugRef.current = null;
    scrollToCourse(slug);
  }, [visibleCourseSlugs, scrollToCourse]);

  const handleSelectCourseFromRail = useCallback(
    (slug: string) => {
      railClickLockUntilRef.current = Date.now() + 650;
      setFocusedCourseSlug(slug);
      setScrollActiveSlug(slug);
      setExpandedCourseSlugs((prev) => {
        if (prev.has(slug)) return prev;
        const next = new Set(prev);
        next.add(slug);
        return next;
      });
      if (visibleCourseSlugs.has(slug)) {
        scrollToCourse(slug);
      } else {
        pendingScrollSlugRef.current = slug;
        setSelectedTrack("all");
        setSelectedLevel("all");
        setQuery("");
      }
    },
    [visibleCourseSlugs, scrollToCourse],
  );

  const clearFilters = useCallback(() => {
    setSelectedTrack("all");
    setSelectedLevel("all");
    setQuery("");
    setFocusedCourseSlug(null);
  }, []);

  const toggleCourse = useCallback((slug: string) => {
    setExpandedCourseSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }, []);

  const toggleLesson = useCallback((lessonId: string) => {
    setExpandedLessonIds((prev) => {
      const next = new Set(prev);
      if (next.has(lessonId)) next.delete(lessonId);
      else next.add(lessonId);
      return next;
    });
  }, []);

  const allVisibleExpanded =
    hasActiveFilters ||
    (filteredCourses.length > 0 &&
      filteredCourses.every(({ course }) => expandedCourseSlugs.has(course.slug)));

  const handleToggleAllCourses = useCallback(() => {
    if (allVisibleExpanded) {
      setExpandedCourseSlugs(new Set<string>());
    } else {
      setExpandedCourseSlugs(new Set(filteredCourses.map(({ course }) => course.slug)));
    }
  }, [allVisibleExpanded, filteredCourses]);

  const handleUnlockAndStart = useCallback(
    (targetHref: string) => {
      if (unlockPending) return;
      setUnlockPending(true);
      setUnlockError(false);
      setUnlockAllMode(true)
        .then(() => {
          if (typeof window !== "undefined") {
            window.location.assign(targetHref);
          }
        })
        .catch(() => {
          setUnlockError(true);
        })
        .finally(() => {
          setUnlockPending(false);
        });
    },
    [setUnlockAllMode, unlockPending],
  );

  const activeRailSlug = focusedCourseSlug ?? scrollActiveSlug;

  return (
    <>
      {/* ── SECTION 1: RESPONSIVE 7-ITEM LIQUID GLASS SEQUENCE STEPPER ───── */}
      <section
        aria-labelledby={railHeadingId}
        className="rex-pane px-[var(--pane-inset)] py-8 lg:py-10"
      >
        <div className="mx-auto w-full max-w-[1240px]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[12px] font-semibold text-[var(--muted)]">
                Courses 1 to {metrics.totalCourses} · Recommended Order
              </p>
              <h2
                id={railHeadingId}
                className="mt-1.5 font-display text-[clamp(24px,3vw,34px)] font-semibold leading-[1.12] tracking-[-0.028em] text-[var(--ink)]"
              >
                One clear path, with every course building on the last.
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {COURSE_TRACKS.map((track) => (
                <span
                  key={track.id}
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-2)]"
                >
                  <span
                    aria-hidden="true"
                    className={cn("h-2 w-2 shrink-0 rounded-full", TRACK_DOT[track.id])}
                  />
                  <span>{track.label}</span>
                </span>
              ))}
            </div>
          </div>

          {/* 7-column responsive Liquid Glass stepper — fits 1240px desktop with zero horizontal clipping */}
          <ol
            aria-label="Course sequence from Course 1 to Course 7"
            className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7"
          >
            {COURSE_MODULES.map((course, index) => {
              const isActive = activeRailSlug === course.slug;
              const isVisible = visibleCourseSlugs.has(course.slug);
              const mastered = progressMap.courseMasteredCount.get(course.slug) ?? 0;
              const completed = progressMap.courseCompleted.get(course.slug) ?? false;
              const isLast = index === COURSE_MODULES.length - 1;

              return (
                <li
                  key={course.slug}
                  className={cn("flex min-w-0", isLast && "col-span-2 sm:col-span-1")}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectCourseFromRail(course.slug)}
                    aria-pressed={isActive}
                    title={
                      isVisible
                        ? `Jump to Course ${course.order}: ${course.title}`
                        : `Clear filters and jump to Course ${course.order}: ${course.title}`
                    }
                    className={cn(
                      "lg-glass-tile flex min-h-[44px] w-full cursor-pointer flex-col justify-between rounded-[14px] px-3 py-3 text-left transition-[background-color,border-color,box-shadow,transform] duration-180 motion-reduce:transition-none",
                      isActive
                        ? "lg-glass-tile-active"
                        : !isVisible && "border-dashed opacity-70 [@media(hover:hover)]:hover:opacity-100",
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold tabular-nums text-[var(--muted)]">
                          <span
                            aria-hidden="true"
                            className={cn("h-2 w-2 shrink-0 rounded-full", TRACK_DOT[course.trackId])}
                          />
                          <span>Course {course.order}</span>
                        </span>
                        {completed ? (
                          <Check
                            aria-label="Complete"
                            className="size-3.5 shrink-0 text-fin-cash-ink"
                            strokeWidth={2.5}
                          />
                        ) : null}
                      </div>
                      <p className="mt-1.5 font-display text-[14px] font-semibold leading-[1.22] tracking-[-0.015em] text-[var(--ink)]">
                        {course.title}
                      </p>
                    </div>

                    <p className="mt-2.5 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      {mastered > 0
                        ? `${mastered}/${course.units.length} mastered`
                        : `${course.units.length} lessons · ~${course.estimatedHours}`}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ── SECTION 2 & 3: STICKY LIQUID GLASS COMMAND BAR + COLLAPSIBLE SYLLABUS ─ */}
      <section
        aria-labelledby={explorerHeadingId}
        className="rex-pane !overflow-visible px-[var(--pane-inset)] py-10 lg:py-12"
      >
        <div className="mx-auto w-full max-w-[1240px]">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <h2
                id={explorerHeadingId}
                className="font-display text-[clamp(26px,3.2vw,38px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)]"
              >
                Explore the complete syllabus.
              </h2>
              <p className="mt-2 max-w-[62ch] text-[15.5px] leading-[1.55] text-[var(--muted)]">
                Filter by track or level, search any everyday finance topic, and expand any course
                or lesson to preview what you&apos;ll learn.
              </p>
            </div>
          </div>

          {/* Sticky Liquid Glass Command Bar (disables stickiness on compact landscape <=500px tall) */}
          <div className="lg-glass z-20 mt-6 rounded-[20px] p-3.5 sm:p-4 md:[@media(min-height:501px)]:sticky md:[@media(min-height:501px)]:top-[calc(64px+var(--safe-top))]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Recessed Optical Glass Search Capsule */}
              <div className="lg-glass-input relative flex min-h-[44px] flex-1 items-center rounded-full px-3.5 md:h-[40px] md:min-h-0 lg:max-w-[420px]">
                <Search
                  aria-hidden="true"
                  className="mr-2 size-4 shrink-0 text-[var(--muted)]"
                />
                <input
                  type="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search courses and lesson topics"
                  placeholder="Search balance sheet, cash flow, valuation, risk..."
                  className="h-full w-full min-w-0 bg-transparent text-[16px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none [@media(hover:hover)_and_(pointer:fine)]:text-[14px] [&::-webkit-search-cancel-button]:hidden"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="ml-1 -mr-1.5 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] transition-colors [@media(hover:hover)]:hover:bg-[var(--fill-soft-hover)] [@media(hover:hover)]:hover:text-[var(--ink)] md:mr-0 md:h-6 md:w-6"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
              </div>

              {/* Track Segmented Control (horizontal scroll pill strip on narrow touch viewports) */}
              <div
                role="group"
                aria-label="Filter by curriculum track"
                className="lg-glass-segment no-scrollbar flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-full p-[3px]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedTrack("all")}
                  aria-pressed={selectedTrack === "all"}
                  className={cn(
                    "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none md:h-8 md:min-h-0 md:px-3",
                    selectedTrack === "all"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--ink-2)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                  )}
                >
                  All {metrics.totalCourses} Courses
                </button>
                {COURSE_TRACKS.map((track) => {
                  const active = selectedTrack === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => setSelectedTrack(track.id)}
                      aria-pressed={active}
                      className={cn(
                        "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none md:h-8 md:min-h-0 md:px-3",
                        active
                          ? "lg-glass-segment-active text-[var(--ink)]"
                          : "border border-transparent text-[var(--ink-2)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", TRACK_DOT[track.id])}
                      />
                      <span>{track.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Level segmented strip + live count + expand/clear utilities */}
            <div className="lg-glass-divider mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t pt-3">
              <div
                role="group"
                aria-label="Filter by difficulty level"
                className="lg-glass-segment no-scrollbar flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-full p-[3px]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedLevel("all")}
                  aria-pressed={selectedLevel === "all"}
                  className={cn(
                    "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none md:h-7 md:min-h-0 md:px-2.5",
                    selectedLevel === "all"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--ink-2)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                  )}
                >
                  All Levels
                </button>
                {DIFFICULTY_OPTIONS.map((level) => {
                  const active = selectedLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setSelectedLevel(level)}
                      aria-pressed={active}
                      className={cn(
                        "inline-flex min-h-[44px] shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none md:h-7 md:min-h-0 md:px-2.5",
                        active
                          ? "lg-glass-segment-active text-[var(--ink)]"
                          : "border border-transparent text-[var(--ink-2)] [@media(hover:hover)]:hover:text-[var(--ink)]",
                      )}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <p
                  role="status"
                  aria-live="polite"
                  className="text-[12.5px] tabular-nums text-[var(--muted)]"
                >
                  Showing {matchedLessonCount} of {metrics.totalLessons} lessons across{" "}
                  {matchedCourseCount} {matchedCourseCount === 1 ? "course" : "courses"}
                </p>

                {!hasActiveFilters && filteredCourses.length > 1 ? (
                  <button
                    type="button"
                    onClick={handleToggleAllCourses}
                    className="lg-btn-ghost min-h-[44px] px-3 text-[12px] font-medium md:h-7 md:min-h-0 md:px-2.5"
                  >
                    {allVisibleExpanded ? "Collapse all" : "Expand all"}
                  </button>
                ) : null}

                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="lg-btn-glass min-h-[44px] gap-1.5 px-3.5 text-[12px] font-medium md:h-7 md:min-h-0 md:px-3"
                  >
                    <RotateCcw aria-hidden="true" className="size-3" />
                    <span>Clear filters</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Empty state OR Collapsible Liquid Glass Course Cards */}
          {filteredCourses.length === 0 ? (
            <div
              role="region"
              aria-label="No matching syllabus results"
              className="lg-glass-card mt-7 flex flex-col items-center rounded-[20px] px-6 py-12 text-center"
            >
              <p className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                No lessons match your current filters.
              </p>
              <p className="mt-2 max-w-[48ch] text-[14.5px] leading-[1.55] text-[var(--muted)]">
                Try searching for an everyday finance topic below, or clear your filters to browse
                all {metrics.totalLessons} lessons.
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUERIES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setSelectedTrack("all");
                      setSelectedLevel("all");
                      setQuery(term);
                    }}
                    className="lg-btn-glass min-h-[44px] px-4 text-[13px] font-medium md:h-8 md:min-h-0 md:px-3.5"
                  >
                    {term}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={clearFilters}
                className="lg-btn-primary mt-6 min-h-[44px] gap-2 px-5 text-[13.5px] font-medium md:h-9 md:min-h-0 md:px-4"
              >
                <RotateCcw aria-hidden="true" className="size-3.5" />
                <span>Clear filters</span>
              </button>
            </div>
          ) : (
            <div className="mt-7 flex flex-col gap-4">
              {filteredCourses.map(({ course, units }) => {
                const track = getTrackById(course.trackId);
                const prerequisite = getCourseBySlug(course.prerequisiteSlug);
                const isFocused = focusedCourseSlug === course.slug;
                const isCourseExpanded =
                  hasActiveFilters || expandedCourseSlugs.has(course.slug);
                const coursePanelId = `syllabus-panel-${course.slug}`;

                const unlocked = progressMap.courseUnlocked.get(course.slug) ?? course.order === 1;
                const masteredCount = progressMap.courseMasteredCount.get(course.slug) ?? 0;
                const completed = progressMap.courseCompleted.get(course.slug) ?? false;
                const hasActivity = progressMap.courseHasActivity.get(course.slug) ?? false;
                const entryHref = courseEntryHref(
                  course,
                  (id) => progressMap.lessonMastered.get(id) ?? false,
                );
                const levelBadgeClass = LEVEL_BADGE_STYLE[course.level];

                return (
                  <article
                    key={course.slug}
                    ref={(el) => {
                      courseRefs.current[course.slug] = el;
                    }}
                    data-course-slug={course.slug}
                    data-testid={`syllabus-course-${course.slug}`}
                    data-focused={isFocused ? "true" : undefined}
                    className={cn(
                      "lg-glass-card scroll-mt-[calc(70px+var(--safe-top))] overflow-hidden rounded-[20px] transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none md:[@media(min-height:501px)]:scroll-mt-[calc(180px+var(--safe-top))]",
                      isFocused &&
                        "ring-1 ring-[var(--blue)]/45 shadow-[0_0_0_1px_color-mix(in_srgb,var(--blue)_35%,transparent),var(--glass-shadow-md)]",
                    )}
                  >
                    {/* Clean Course Header — no duplicated "Course N · Title" eyebrow */}
                    <div className="flex flex-col gap-4 px-5 py-5 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 items-start gap-4">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "lg-glass-tile inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] font-display text-[20px] font-semibold leading-none tracking-[-0.03em] tabular-nums",
                            completed
                              ? "text-fin-cash-ink"
                              : unlocked
                                ? "text-[var(--ink)]"
                                : "text-[var(--muted)]",
                          )}
                        >
                          {formatCourseNum(course.order)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[var(--muted)]">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-2)]">
                              <span
                                aria-hidden="true"
                                className={cn("h-2 w-2 shrink-0 rounded-full", TRACK_DOT[course.trackId])}
                              />
                              <span>{track.label}</span>
                            </span>
                            {levelBadgeClass ? (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none",
                                  levelBadgeClass,
                                )}
                              >
                                {course.level}
                              </span>
                            ) : null}
                            <span className="font-mono text-[11.5px] tabular-nums">
                              {units.length === course.units.length
                                ? `${course.units.length} lessons`
                                : `${units.length} of ${course.units.length} lessons`}{" "}
                              · ~{course.estimatedHours}
                            </span>
                            {masteredCount > 0 ? (
                              <span className="font-medium tabular-nums text-fin-cash-ink">
                                · {masteredCount}/{course.units.length} mastered
                              </span>
                            ) : prerequisite ? (
                              <span>· Unlocks after {prerequisite.title}</span>
                            ) : (
                              <span>· Start here</span>
                            )}
                          </div>

                          <h3 className="mt-1.5 font-display text-[clamp(21px,2.3vw,26px)] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)]">
                            {course.title}
                          </h3>
                          <p className="mt-1.5 max-w-[70ch] text-[14.5px] leading-[1.52] text-[var(--ink-2)]">
                            {course.tagline}
                          </p>
                          <p className="mt-1.5 max-w-[70ch] text-[13px] leading-[1.5] text-[var(--muted)]">
                            <span className="font-medium text-[var(--ink-2)]">
                              What you&apos;ll learn:{" "}
                            </span>
                            {course.outcome}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end lg:pt-0.5">
                        {unlocked ? (
                          <>
                            <Link
                              href={entryHref}
                              className={cn(
                                "h-auto min-h-[44px] gap-1.5 px-4 py-2 text-[13.5px] font-medium md:h-9 md:min-h-0 md:py-0",
                                completed ? "lg-btn-glass" : "lg-btn-primary",
                              )}
                            >
                              <span>
                                {completed
                                  ? "Review course"
                                  : hasActivity
                                    ? "Resume course"
                                    : "Start course"}
                              </span>
                              <ArrowRight aria-hidden="true" className="size-3.5" />
                            </Link>

                            {!hasActiveFilters ? (
                              <button
                                type="button"
                                onClick={() => toggleCourse(course.slug)}
                                aria-expanded={isCourseExpanded}
                                aria-controls={coursePanelId}
                                className="lg-btn-ghost h-auto min-h-[44px] gap-1.5 px-3 py-2 text-[12.5px] font-medium md:h-8 md:min-h-0 md:py-0"
                              >
                                <span>
                                  {isCourseExpanded
                                    ? "Hide lessons"
                                    : `Show ${units.length} ${units.length === 1 ? "lesson" : "lessons"}`}
                                </span>
                                <ChevronDown
                                  aria-hidden="true"
                                  className={cn(
                                    "size-3.5 transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                                    isCourseExpanded && "rotate-180",
                                  )}
                                />
                              </button>
                            ) : null}
                          </>
                        ) : !hasActiveFilters ? (
                          <button
                            type="button"
                            onClick={() => toggleCourse(course.slug)}
                            aria-expanded={isCourseExpanded}
                            aria-controls={coursePanelId}
                            className="lg-btn-glass h-auto min-h-[44px] gap-1.5 px-4 py-2 text-[13.5px] font-medium md:h-9 md:min-h-0 md:py-0"
                          >
                            <Lock aria-hidden="true" className="size-3.5 text-[var(--faint)]" />
                            <span>
                              {isCourseExpanded
                                ? "Hide lessons"
                                : `Preview ${units.length} ${units.length === 1 ? "lesson" : "lessons"}`}
                            </span>
                            <ChevronDown
                              aria-hidden="true"
                              className={cn(
                                "size-3.5 text-[var(--muted)] transition-transform duration-200 ease-[var(--ease-spring)] motion-reduce:transition-none",
                                isCourseExpanded && "rotate-180",
                              )}
                            />
                          </button>
                        ) : (
                          <span className="lg-glass-pill inline-flex h-8 items-center gap-1.5 px-3 text-[12px] font-medium text-[var(--muted)]">
                            <Lock aria-hidden="true" className="size-3 text-[var(--faint)]" />
                            <span>Guided order</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Smoothly Collapsible Matching Lesson List */}
                    <div
                      id={coursePanelId}
                      inert={!isCourseExpanded}
                      className={cn(
                        "grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none",
                        isCourseExpanded
                          ? "grid-rows-[1fr] opacity-100"
                          : "pointer-events-none grid-rows-[0fr] opacity-0",
                      )}
                    >
                      <div className="min-h-0 overflow-hidden">
                        <ol
                          aria-label={`${course.title} lessons`}
                          className="lg-glass-divider divide-y divide-[var(--glass-divider-color)] border-t"
                        >
                          {units.map((unit) => {
                            const status = progressMap.lessonStatus.get(unit.id) ?? "open";
                            const bestScore = progressMap.lessonBestScore.get(unit.id) ?? null;
                            const unitIndex = course.units.findIndex((u) => u.id === unit.id);
                            const prereqLabel =
                              unitIndex > 0
                                ? `Lesson ${course.units[unitIndex - 1].order}`
                                : prerequisite?.title ?? null;

                            return (
                              <LessonSyllabusRow
                                key={unit.id}
                                course={course}
                                unit={unit}
                                isExpanded={expandedLessonIds.has(unit.id)}
                                courseExpanded={isCourseExpanded}
                                status={status}
                                bestScore={bestScore}
                                prerequisiteLabel={prereqLabel}
                                unlockPending={unlockPending}
                                unlockError={unlockError}
                                onToggle={() => toggleLesson(unit.id)}
                                onUnlockAndStart={handleUnlockAndStart}
                              />
                            );
                          })}
                        </ol>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── SECTION 4: DARK LIQUID GLASS PROGRESSION GUIDE ────────────────── */}
      <section
        aria-labelledby={policyHeadingId}
        className="rex-pane scoped-dark relative overflow-hidden px-[var(--pane-inset)] py-12 lg:py-16"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 left-1/3 h-72 w-96 rounded-full opacity-40 blur-3xl max-md:blur-none"
          style={{
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--blue) 32%, transparent) 0%, color-mix(in srgb, var(--fin-growth) 18%, transparent) 55%, transparent 78%)",
          }}
        />

        <div className="relative mx-auto w-full max-w-[1240px]">
          <div className="max-w-[46rem]">
            <VisionPill href="/learn">How Progress Works</VisionPill>
            <h2
              id={policyHeadingId}
              className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
            >
              Start gently from Course 1 — or jump ahead anytime.
            </h2>
            <p className="mt-3 text-[16px] leading-[1.58] text-[var(--ink-2)]">
              Diversified organizes Prof. Aswath Damodaran&apos;s NYU Stern finance curriculum into{" "}
              {metrics.totalCourses} calm, self-paced courses (~{metrics.totalHours} hours total)
              with interactive visuals and real exam checks — built for lasting clarity, never stock
              tips.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--positive)]">
                  <Target aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Beginner-friendly order by default
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                Begin with{" "}
                <strong className="font-medium text-[var(--ink)]">Course 1 · Accounting</strong>{" "}
                with zero prerequisites. Each lesson builds through 3 to 4 bite-sized topics into a
                short exam check — pass with 75% or higher to unlock the next lesson.
              </p>
            </div>

            <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--blue)]">
                  <Compass aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Review only what you missed
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                Miss a question on a lesson check and Diversified takes you straight back to that
                exact topic. Whenever an idea feels heavy, tap{" "}
                <strong className="font-medium text-[var(--ink)]">
                  &ldquo;I don&apos;t understand&rdquo;
                </strong>{" "}
                for a clearer everyday explanation.
              </p>
            </div>

            <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--ink)]">
                  <LockOpen aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Jump ahead whenever you want
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                Already comfortable with accounting or financial basics? Turn on{" "}
                <strong className="font-medium text-[var(--ink)]">Unlock all lessons</strong> inside{" "}
                <Link
                  href="/learn"
                  className="underline underline-offset-4 hover:text-[var(--ink)]"
                >
                  your course journey
                </Link>{" "}
                anytime to open all {metrics.totalLessons} lessons and jump straight into Valuation
                or The Corporate Life Cycle.
              </p>
            </div>

            <div className="lg-glass-card rounded-[18px] p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="lg-glass-pill inline-flex h-9 w-9 shrink-0 items-center justify-center text-[var(--positive)]">
                  <Cloud aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Progress saved automatically
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.6] text-[var(--ink-2)]">
                Sign in free with email, Apple, or Google — no password or credit card needed — and
                your completed lessons and exam scores stay automatically synced across all your
                devices.
              </p>
            </div>
          </div>

          <div className="lg-glass-divider mt-8 flex flex-wrap items-center justify-between gap-4 border-t pt-7">
            <div className="rex-cta-group">
              {progressMap.anyProgress ? (
                <StudioPillLink href="/learn" variant="primary" showBars>
                  Continue your journey
                </StudioPillLink>
              ) : (
                <StudioPillLink href="/learn/accounting" variant="primary" showBars>
                  Start Course 1: Accounting
                </StudioPillLink>
              )}
              <StudioPillLink href="/learn" variant="secondary">
                {progressMap.anyProgress ? "View all lessons" : "Open Course Journey"}
              </StudioPillLink>
              {progressMap.effectiveUnlockAll ? (
                <span className="lg-glass-pill lg-glass-tint inline-flex h-9 items-center gap-1.5 px-3.5 text-[12.5px] font-medium">
                  <Sparkles aria-hidden="true" className="size-3.5" />
                  <span>All {metrics.totalLessons} lessons open</span>
                </span>
              ) : null}
            </div>

            <Link
              href="/how-it-works"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-[13.5px] font-medium text-[var(--ink-2)] transition-colors [@media(hover:hover)]:hover:text-[var(--ink)] sm:min-h-0"
            >
              <span>See how a 25-minute lesson works</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
