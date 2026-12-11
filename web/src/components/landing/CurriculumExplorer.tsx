"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  ChevronDown,
  Clock,
  Cloud,
  Compass,
  Layers,
  LockOpen,
  RotateCcw,
  Search,
  Target,
  X,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { StudioPillLink, VisionPill, swissButtonClass } from "@/components/brand/BrandMark";
import { courseNumber } from "@/components/studio/CourseJourneyList";
import { WIDGET_GUIDES } from "@/components/widgets/guides";
import type { FinAccent } from "@/components/widgets/shared";
import { cn } from "@/components/workspace/cn";
import { WIDGET_NAMES, type WidgetName } from "@/lib/a2ui/schemas";
import {
  COURSE_MODULES,
  COURSE_TRACKS,
  getCourseBySlug,
  getTotalUnitCount,
  getTrackById,
  type CourseLevel,
  type CourseModule,
  type LessonUnit,
  type TrackId,
} from "@/lib/curriculum/curriculum";
import { courseEntryHref, lessonHref } from "./CurriculumBoard";

type TrackFilter = "all" | TrackId;
type DifficultyFilter = "all" | "Introductory" | "Core" | "Advanced";

const DIFFICULTY_OPTIONS: readonly Exclude<DifficultyFilter, "all">[] = [
  "Introductory",
  "Core",
  "Advanced",
];

const SUGGESTED_QUERIES = [
  "WACC",
  "Beta",
  "Balance Sheet",
  "DCF",
  "Life Cycle",
  "ConceptBreakdownMap",
] as const;

const TRACK_STYLE: Record<
  TrackId,
  { dot: string; badge: string }
> = {
  foundations: {
    dot: "bg-fin-equity",
    badge: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  },
  "corporate-finance": {
    dot: "bg-fin-debt",
    badge: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
  },
  "valuation-investing": {
    dot: "bg-fin-growth",
    badge: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
  },
};

const LEVEL_BADGE_STYLE: Record<CourseLevel, string> = {
  Introductory: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
  Core: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  Advanced: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
  Seminar: "border-fin-structure-border bg-fin-structure-bg text-fin-structure-ink",
};

const FIN_PILL_STYLE: Record<FinAccent, string> = {
  cash: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
  equity: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  debt: "border-fin-debt-border bg-fin-debt-bg text-fin-debt-ink",
  growth: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
  risk: "border-fin-risk-border bg-fin-risk-bg text-fin-risk-ink",
  structure: "border-fin-structure-border bg-fin-structure-bg text-fin-structure-ink",
};

const WIDGET_FALLBACK_DESCRIPTIONS: Partial<Record<WidgetName, string>> = {
  SourceCitationCard:
    "Trace every explanation claim directly back to its retrieved Damodaran lecture chunk.",
  SlideDeckViewer:
    "Step through cited Damodaran course slides synchronized with the active lesson concept.",
  LectureVideoCard:
    "Jump to the timestamped Damodaran lecture segment that teaches this exact concept.",
};

function getWidgetMeta(widget: WidgetName): {
  accent: FinAccent;
  categoryLabel: string;
  description: string;
} {
  if (widget === "ValuationCalculator") {
    return {
      accent: "equity",
      categoryLabel: "Interactive calculator",
      description:
        "Adjust live sliders to compute WACC, CAPM Beta, DCF Terminal Value, NPV/IRR, Bond Pricing, and FCFF scenarios.",
    };
  }
  const guide = WIDGET_GUIDES[widget];
  return {
    accent: guide.accent,
    categoryLabel: guide.categoryLabel,
    description:
      guide.howToRead ||
      WIDGET_FALLBACK_DESCRIPTIONS[widget] ||
      "Interactive A2UI financial laboratory mounted beside the tutor.",
  };
}

function parseEstimatedHours(raw: string): number {
  const match = raw.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function buildCourseHaystack(course: CourseModule): string {
  const track = getTrackById(course.trackId);
  return [
    course.code,
    course.title,
    course.shortTitle,
    course.tagline,
    course.outcome,
    course.level,
    track.label,
    track.code,
    ...course.defaultWidgets,
  ]
    .join(" ")
    .toLowerCase();
}

function buildLessonHaystack(course: CourseModule, unit: LessonUnit): string {
  const stepText = unit.steps
    .map((step) => {
      const meta = getWidgetMeta(step.widget);
      return `${step.title} ${step.widget} ${meta.categoryLabel}`;
    })
    .join(" ");

  return [
    course.code,
    course.title,
    course.shortTitle,
    unit.title,
    unit.summary,
    unit.prompt,
    unit.kind,
    unit.level,
    ...unit.expectedWidgets,
    stepText,
  ]
    .join(" ")
    .toLowerCase();
}

function LessonSyllabusRow({
  course,
  unit,
  isExpanded,
  onToggle,
}: {
  course: CourseModule;
  unit: LessonUnit;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const stepsPanelId = useId();
  const distinctWidgets = useMemo(
    () => Array.from(new Set(unit.steps.map((step) => step.widget))),
    [unit.steps],
  );
  const assessmentMeta = getWidgetMeta("LessonAssessmentCard");

  return (
    <li
      data-testid={`syllabus-lesson-${unit.id}`}
      className="px-5 py-5 transition-colors duration-150 hover:bg-[var(--fill-soft)]/50 motion-reduce:transition-none sm:px-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          {/* Lesson meta row */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px] font-semibold tabular-nums text-[var(--muted)]">
              L{String(unit.order).padStart(2, "0")}
            </span>
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium leading-none",
                LEVEL_BADGE_STYLE[unit.level],
              )}
            >
              {unit.level}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[var(--muted)] tabular-nums">
              <Clock aria-hidden="true" className="size-3" />
              {unit.duration}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[var(--muted)] tabular-nums">
              <Layers aria-hidden="true" className="size-3" />
              {unit.steps.length} {unit.steps.length === 1 ? "step" : "steps"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-2)]">
              <Award aria-hidden="true" className="size-3 text-[var(--positive)]" />
              Mastery Test
            </span>
          </div>

          {/* Lesson title & summary */}
          <h4 className="mt-2 font-display text-[19px] font-semibold leading-[1.24] tracking-[-0.02em] text-[var(--ink)]">
            {unit.title}
          </h4>
          <p className="mt-1.5 max-w-[74ch] text-[14px] leading-[1.55] text-[var(--muted)]">
            {unit.summary}
          </p>

          {/* Distinct A2UI widgets used in this lesson */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {distinctWidgets.map((widget) => {
              const meta = getWidgetMeta(widget);
              return (
                <span
                  key={widget}
                  title={widget}
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium leading-[1.3]",
                    FIN_PILL_STYLE[meta.accent],
                  )}
                >
                  {meta.categoryLabel}
                </span>
              );
            })}
          </div>
        </div>

        {/* Lesson action controls */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end">
          <Link
            href={lessonHref(course.slug, unit.id)}
            className={swissButtonClass("quiet-sm")}
          >
            <span>Launch lesson</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>

          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isExpanded}
            aria-controls={stepsPanelId}
            className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 font-mono text-[12px] font-medium text-[var(--ink-2)] transition-[border-color,background-color,color] duration-150 hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] motion-reduce:transition-none"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
                isExpanded && "rotate-180",
              )}
            />
            <span>
              {isExpanded
                ? `Hide ${unit.steps.length} steps`
                : `Inspect ${unit.steps.length} steps`}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable step breakdown drawer */}
      <div id={stepsPanelId} hidden={!isExpanded} className="mt-4">
        {isExpanded ? (
          <div className="animate-order-filed rounded-[12px] border border-[var(--rule)] bg-[var(--wash)] p-3.5 sm:p-4">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
              Guided concept steps &amp; assigned A2UI widgets
            </p>
            <ol
              aria-label={`${unit.title} concept steps`}
              className="mt-3 flex flex-col gap-2"
            >
              {unit.steps.map((step) => {
                const meta = getWidgetMeta(step.widget);
                return (
                  <li
                    key={step.id}
                    className="flex flex-col gap-2.5 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--pane)] font-mono text-[11px] font-semibold tabular-nums text-[var(--ink-2)]">
                        {step.order}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium leading-[1.35] text-[var(--ink)]">
                          {step.title}
                        </p>
                        <p className="mt-0.5 text-[12.5px] leading-[1.45] text-[var(--muted)]">
                          {meta.description}
                        </p>
                      </div>
                    </div>

                    <Link
                      href="/widgets"
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium leading-none transition-opacity hover:opacity-85",
                        FIN_PILL_STYLE[meta.accent],
                      )}
                    >
                      <span>{step.widget}</span>
                      <ArrowUpRight aria-hidden="true" className="size-3" />
                    </Link>
                  </li>
                );
              })}

              {/* Mastery Test capstone step */}
              <li className="flex flex-col gap-2.5 rounded-[10px] border border-dashed border-[var(--line)] bg-[var(--pane)] px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--fill)] text-[var(--on-fill)]">
                    <Award aria-hidden="true" className="size-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-semibold leading-[1.35] text-[var(--ink)]">
                        Mastery Test (&gt;= 75%)
                      </p>
                      <span className="inline-flex items-center rounded-full border border-fin-cash-border bg-fin-cash-bg px-2 py-0.5 font-mono text-[10.5px] font-medium text-fin-cash-ink">
                        Unlocks next lesson
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] leading-[1.45] text-[var(--muted)]">
                      {unit.postclassSessions.length > 0
                        ? `Graded from Damodaran post-class exam sessions (${unit.postclassSessions.join(", ")}). Any missed question links straight back to the exact concept step for targeted remediation.`
                        : "Capstone synthesis check tying this life-cycle stage back across Accounting, Corporate Finance, Valuation, and Investing."}
                    </p>
                  </div>
                </div>

                <Link
                  href="/widgets"
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 self-start rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium leading-none transition-opacity hover:opacity-85",
                    FIN_PILL_STYLE[assessmentMeta.accent],
                  )}
                >
                  <span>LessonAssessmentCard</span>
                  <ArrowUpRight aria-hidden="true" className="size-3" />
                </Link>
              </li>
            </ol>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Interactive 7-Class, 45-Lesson Syllabus Explorer for /curriculum.
 * Derives every course, track, lesson, concept step, and widget directly from COURSE_MODULES & COURSE_TRACKS.
 */
export function CurriculumExplorer() {
  const railHeadingId = useId();
  const explorerHeadingId = useId();
  const policyHeadingId = useId();

  const [selectedTrack, setSelectedTrack] = useState<TrackFilter>("all");
  const [selectedLevel, setSelectedLevel] = useState<DifficultyFilter>("all");
  const [query, setQuery] = useState("");
  const [focusedCourseSlug, setFocusedCourseSlug] = useState<string | null>(null);
  const [expandedLessonIds, setExpandedLessonIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );

  const courseRefs = useRef<Record<string, HTMLElement | null>>({});
  const pendingScrollSlugRef = useRef<string | null>(null);

  const metrics = useMemo(() => {
    const totalCourses = COURSE_MODULES.length;
    const totalLessons = getTotalUnitCount();
    const totalSteps = COURSE_MODULES.reduce(
      (sum, course) =>
        sum + course.units.reduce((unitSum, unit) => unitSum + unit.steps.length, 0),
      0,
    );
    const totalHours = COURSE_MODULES.reduce(
      (sum, course) => sum + parseEstimatedHours(course.estimatedHours),
      0,
    );
    return {
      totalCourses,
      totalLessons,
      totalSteps,
      totalHours,
      totalMasteryTests: totalLessons,
    };
  }, []);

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
      setFocusedCourseSlug(slug);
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

  const toggleLesson = useCallback((lessonId: string) => {
    setExpandedLessonIds((prev) => {
      const next = new Set(prev);
      if (next.has(lessonId)) {
        next.delete(lessonId);
      } else {
        next.add(lessonId);
      }
      return next;
    });
  }, []);

  return (
    <>
      {/* ── SECTION 1: 01 -> 07 INTERACTIVE DEPENDENCY RAIL ──────────────── */}
      <section
        aria-labelledby={railHeadingId}
        className="rex-pane px-[var(--pane-inset)] py-8 lg:py-10"
      >
        <div className="mx-auto w-full max-w-[1240px]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="font-mono text-[11.5px] font-medium uppercase tracking-[0.1em] text-[var(--muted)]">
                01 &rarr; 07 Prerequisite Sequence
              </p>
              <h2
                id={railHeadingId}
                className="mt-1.5 font-display text-[clamp(24px,3vw,34px)] font-semibold leading-[1.12] tracking-[-0.028em] text-[var(--ink)]"
              >
                One dependency chain, zero gaps.
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {COURSE_TRACKS.map((track) => (
                <span
                  key={track.id}
                  className="inline-flex items-center gap-2 font-mono text-[11.5px] text-[var(--ink-2)]"
                >
                  <span
                    aria-hidden="true"
                    className={cn("h-2 w-2 shrink-0 rounded-full", TRACK_STYLE[track.id].dot)}
                  />
                  <span>{track.label}</span>
                </span>
              ))}
            </div>
          </div>

          <ol
            aria-label="Course dependency sequence from 01 to 07"
            className="studio-scroll mt-6 flex items-stretch gap-2 overflow-x-auto pb-2"
          >
            {COURSE_MODULES.map((course, index) => {
              const isFocused = focusedCourseSlug === course.slug;
              const isVisible = visibleCourseSlugs.has(course.slug);
              return (
                <li key={course.slug} className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectCourseFromRail(course.slug)}
                    aria-pressed={isFocused}
                    title={
                      isVisible
                        ? `Jump to ${course.code} ${course.title}`
                        : `Clear filters and jump to ${course.code} ${course.title}`
                    }
                    className={cn(
                      "group flex w-[178px] flex-col justify-between rounded-[12px] border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 motion-reduce:transition-none",
                      isFocused
                        ? "border-[var(--ink)] bg-[var(--paper)] shadow-sm ring-1 ring-[var(--ink)]"
                        : isVisible
                          ? "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)]"
                          : "border-dashed border-[var(--rule)] bg-[var(--pane)] hover:border-solid hover:border-[var(--line)] hover:bg-[var(--paper)]",
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-semibold text-[var(--ink-2)] tabular-nums">
                          <span
                            aria-hidden="true"
                            className={cn(
                              "h-2 w-2 shrink-0 rounded-full",
                              TRACK_STYLE[course.trackId].dot,
                            )}
                          />
                          <span>{courseNumber(course.order)}</span>
                          <span className="text-[var(--muted)]">{course.code}</span>
                        </span>
                      </div>
                      <p className="mt-2 font-display text-[15px] font-semibold leading-[1.22] tracking-[-0.015em] text-[var(--ink)]">
                        {course.title}
                      </p>
                    </div>
                    <p className="mt-2.5 font-mono text-[11px] text-[var(--muted)] tabular-nums">
                      {course.units.length} lessons · {course.estimatedHours}
                    </p>
                  </button>

                  {index < COURSE_MODULES.length - 1 ? (
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-[var(--muted)]"
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>

          <p className="mt-4 font-mono text-[12px] text-[var(--muted)] tabular-nums">
            {metrics.totalCourses} classes · {metrics.totalLessons} lessons ·{" "}
            {metrics.totalSteps} concept steps · ~{metrics.totalHours} hrs ·{" "}
            {metrics.totalMasteryTests} Mastery Tests · {WIDGET_NAMES.length} A2UI widgets
          </p>
        </div>
      </section>

      {/* ── SECTION 2 & 3: FILTER TOOLBAR + EXPANDABLE SYLLABUS CARDS ────── */}
      <section
        aria-labelledby={explorerHeadingId}
        className="rex-pane px-[var(--pane-inset)] py-10 lg:py-12"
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
              <p className="mt-2 max-w-[62ch] text-[15.5px] leading-[1.52] text-[var(--muted)]">
                Filter by track or difficulty, search any finance concept or A2UI widget, and
                expand any lesson to inspect its guided concept steps before opening the Studio.
              </p>
            </div>
          </div>

          {/* Filter & Search Toolbar */}
          <div className="mt-6 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4 sm:p-5">
            {/* Search row */}
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search lessons, topics, or widgets"
                placeholder="Search WACC, Beta, Balance Sheet, DCF, Life Cycle..."
                className="h-[44px] w-full rounded-[10px] border border-[var(--line)] bg-[var(--pane)] pr-10 pl-10 text-[14.5px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--ink)] focus:bg-[var(--paper)] [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              ) : null}
            </div>

            {/* Track & Difficulty pill groups */}
            <div className="mt-4 flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
              {/* Track pills */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by curriculum track">
                <span className="mr-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Track
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTrack("all")}
                  aria-pressed={selectedTrack === "all"}
                  className={cn(
                    "inline-flex h-[32px] items-center rounded-full border px-3 text-[13px] font-medium transition-[background-color,border-color,color] duration-150 motion-reduce:transition-none",
                    selectedTrack === "all"
                      ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                      : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                  )}
                >
                  All {metrics.totalCourses} Classes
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
                        "inline-flex h-[32px] items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-[background-color,border-color,color] duration-150 motion-reduce:transition-none",
                        active
                          ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                          : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-2 w-2 shrink-0 rounded-full",
                          active ? "bg-[var(--on-fill)]" : TRACK_STYLE[track.id].dot,
                        )}
                      />
                      <span>{track.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Difficulty pills */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by difficulty level">
                <span className="mr-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Level
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedLevel("all")}
                  aria-pressed={selectedLevel === "all"}
                  className={cn(
                    "inline-flex h-[32px] items-center rounded-full border px-3 text-[13px] font-medium transition-[background-color,border-color,color] duration-150 motion-reduce:transition-none",
                    selectedLevel === "all"
                      ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                      : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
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
                        "inline-flex h-[32px] items-center rounded-full border px-3 text-[13px] font-medium transition-[background-color,border-color,color] duration-150 motion-reduce:transition-none",
                        active
                          ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                          : "border-[var(--rule)] bg-[var(--pane)] text-[var(--ink-2)] hover:border-[var(--line)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
                      )}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live summary & clear filters */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-3.5">
              <p
                role="status"
                aria-live="polite"
                className="font-mono text-[12.5px] text-[var(--ink-2)] tabular-nums"
              >
                Showing {matchedLessonCount} of {metrics.totalLessons} lessons across{" "}
                {matchedCourseCount} {matchedCourseCount === 1 ? "class" : "classes"}
              </p>

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--pane)] px-3 font-mono text-[12px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--fill-soft-hover)]"
                >
                  <RotateCcw aria-hidden="true" className="size-3" />
                  <span>Clear filters</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Empty state OR Matching Course Cards */}
          {filteredCourses.length === 0 ? (
            <div
              role="region"
              aria-label="No matching syllabus results"
              className="mt-8 flex flex-col items-center rounded-[14px] border border-dashed border-[var(--line)] bg-[var(--paper)] px-6 py-12 text-center"
            >
              <p className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                No lessons match your current filters.
              </p>
              <p className="mt-2 max-w-[48ch] text-[14.5px] leading-[1.5] text-[var(--muted)]">
                Try a different topic or A2UI widget name, or clear your active track and
                difficulty filters to view all {metrics.totalLessons} lessons.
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
                    className="inline-flex h-[32px] items-center rounded-full border border-[var(--rule)] bg-[var(--pane)] px-3 font-mono text-[12px] text-[var(--ink-2)] transition-colors hover:border-[var(--line)] hover:text-[var(--ink)]"
                  >
                    {term}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={clearFilters}
                className={swissButtonClass("primary-sm", "mt-6")}
              >
                <RotateCcw aria-hidden="true" className="size-3.5" />
                <span>Clear filters</span>
              </button>
            </div>
          ) : (
            <div className="mt-8 flex flex-col gap-6">
              {filteredCourses.map(({ course, units }) => {
                const track = getTrackById(course.trackId);
                const prerequisite = getCourseBySlug(course.prerequisiteSlug);
                const isFocused = focusedCourseSlug === course.slug;

                return (
                  <article
                    key={course.slug}
                    ref={(el) => {
                      courseRefs.current[course.slug] = el;
                    }}
                    data-testid={`syllabus-course-${course.slug}`}
                    data-focused={isFocused ? "true" : undefined}
                    className={cn(
                      "scroll-mt-[84px] overflow-hidden rounded-[14px] border bg-[var(--paper)] transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none",
                      isFocused
                        ? "border-[var(--ink)] shadow-sm ring-1 ring-[var(--ink)]"
                        : "border-[var(--rule)]",
                    )}
                  >
                    {/* Course Header */}
                    <div className="flex flex-col gap-5 px-5 py-6 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 items-start gap-4">
                        <span
                          aria-hidden="true"
                          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] font-display text-[22px] font-semibold leading-none tracking-[-0.03em] text-[var(--ink)] tabular-nums"
                        >
                          {courseNumber(course.order)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
                              {course.code}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium leading-none",
                                TRACK_STYLE[course.trackId].badge,
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "h-1.5 w-1.5 shrink-0 rounded-full",
                                  TRACK_STYLE[course.trackId].dot,
                                )}
                              />
                              {track.label}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium leading-none",
                                LEVEL_BADGE_STYLE[course.level],
                              )}
                            >
                              {course.level}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[var(--muted)] tabular-nums">
                              <Clock aria-hidden="true" className="size-3" />
                              {course.estimatedHours}
                            </span>
                            <span className="font-mono text-[11.5px] text-[var(--muted)] tabular-nums">
                              {units.length === course.units.length
                                ? `${course.units.length} lessons`
                                : `${units.length} of ${course.units.length} lessons`}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--muted)]">
                              {prerequisite
                                ? `Prereq: ${courseNumber(prerequisite.order)} ${prerequisite.code}`
                                : "Zero prerequisites"}
                            </span>
                          </div>

                          <h3 className="mt-2 font-display text-[clamp(22px,2.4vw,28px)] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)]">
                            {course.title}
                          </h3>
                          <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.52] text-[var(--ink-2)]">
                            {course.tagline}
                          </p>
                          <p className="mt-2 max-w-[70ch] text-[13.5px] leading-[1.5] text-[var(--muted)]">
                            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--ink-2)]">
                              Outcome:{" "}
                            </span>
                            {course.outcome}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center lg:pt-1">
                        <Link
                          href={courseEntryHref(course, () => false)}
                          className={swissButtonClass("primary-sm")}
                        >
                          <span>Start course</span>
                          <ArrowRight aria-hidden="true" className="size-3.5" />
                        </Link>
                      </div>
                    </div>

                    {/* Matching Lesson List */}
                    <ol
                      aria-label={`${course.title} lessons`}
                      className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]"
                    >
                      {units.map((unit) => (
                        <LessonSyllabusRow
                          key={unit.id}
                          course={course}
                          unit={unit}
                          isExpanded={expandedLessonIds.has(unit.id)}
                          onToggle={() => toggleLesson(unit.id)}
                        />
                      ))}
                    </ol>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── SECTION 4: PROGRESSION & MASTERY POLICY BAND (SCOPED DARK) ──── */}
      <section
        aria-labelledby={policyHeadingId}
        className="rex-pane scoped-dark px-[var(--pane-inset)] py-12 lg:py-16"
      >
        <div className="mx-auto w-full max-w-[1240px]">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-[46rem]">
              <VisionPill href="/learn">Progression &amp; Mastery Policy</VisionPill>
              <h2
                id={policyHeadingId}
                className="mt-4 font-display text-[clamp(28px,3.6vw,44px)] font-semibold leading-[1.06] tracking-[-0.032em] text-[var(--ink)]"
              >
                Patient sequence for beginners. Instant freedom for pros.
              </h2>
              <p className="mt-3 text-[16px] leading-[1.55] text-[var(--ink-2)]">
                Diversified is a structured {metrics.totalCourses}-class interactive finance course
                grounded in Professor Aswath Damodaran&apos;s archive (10,503 grounded chunks,
                2,772 manifest slide PNGs, and 559 real post-class exam items) — never a
                hallucinating generic chatbot, stock-tip engine, or passive video dump.
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--positive)]">
                  <Target aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Sequential beginner-first default
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.58] text-[var(--ink-2)]">
                Start with <strong className="font-medium text-[var(--ink)]">01 ACC-101 Accounting</strong>{" "}
                with zero prerequisites. Each lesson builds through 3 to 4 live widgets into a
                graded <strong className="font-medium text-[var(--ink)]">Mastery Test (&gt;= 75%)</strong>{" "}
                that opens the next lesson, and finishing a class opens the next class.
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--blue)]">
                  <Compass aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Targeted step remediation
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.58] text-[var(--ink-2)]">
                Miss a question on a Mastery Test and the Studio links you directly back to the
                exact concept step you missed. If a dense chart or formula still feels opaque,
                asking for a simpler view swaps in a beginner-friendly{" "}
                <span className="font-mono text-[12.5px] text-[var(--ink)]">
                  ConceptBreakdownMap
                </span>
                .
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--ink)]">
                  <LockOpen aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Unlock All / Jump Ahead anytime
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.58] text-[var(--ink-2)]">
                Experienced finance learner? Flip{" "}
                <strong className="font-medium text-[var(--ink)]">Unlock All / Jump Ahead</strong>{" "}
                inside <Link href="/learn" className="underline underline-offset-4 hover:text-[var(--ink)]">/learn</Link>{" "}
                at any time to open all {metrics.totalLessons} lessons and jump straight into{" "}
                <span className="font-mono text-[12.5px] text-[var(--ink)]">VAL-301</span> or{" "}
                <span className="font-mono text-[12.5px] text-[var(--ink)]">CLC-501</span>.
              </p>
            </div>

            <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fill-soft)] text-[var(--positive)]">
                  <Cloud aria-hidden="true" className="size-4" />
                </span>
                <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  Cloud-synced via WorkOS AuthKit + Neon Postgres
                </h3>
              </div>
              <p className="mt-3 text-[14px] leading-[1.58] text-[var(--ink-2)]">
                Mastered lessons, Mastery Test scores, and Unlock All preferences sync securely via{" "}
                <strong className="font-medium text-[var(--ink)]">WorkOS AuthKit + Neon Postgres</strong>{" "}
                (with local SQLite persistence in offline development mode), so your progress stays
                intact across sessions.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-7">
            <div className="rex-cta-group">
              <StudioPillLink href="/learn" variant="primary" showBars>
                Open 7-Class Journey Map
              </StudioPillLink>
              <StudioPillLink href="/learn/accounting" variant="secondary">
                Start Course 1: Accounting
              </StudioPillLink>
            </div>

            <Link
              href="/how-it-works"
              className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-[var(--ink-2)] transition-colors hover:text-[var(--ink)]"
            >
              <span>See how the grounded tutor works</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
