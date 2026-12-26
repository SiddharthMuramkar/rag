"use client";

import Link from "next/link";
import { ArrowRight, Check, ChevronDown, FileCheck2, RotateCcw, Search, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import type { CurriculumOverviewResponse } from "@/generated/api";
import type { CourseOutlineLesson } from "@/generated/courseOutline";
import { bffGet } from "@/lib/bff";
import { cn } from "@/lib/cn";
import {
  COURSE_CATALOG,
  COURSE_STATS,
  COURSE_TRACK_GROUPS,
  lessonHref,
  trackDotColor,
  trackGroupOf,
  type CourseCatalogEntry,
  type CourseLevel,
  type TrackGroupId,
} from "@/lib/curriculum/courseCatalog";

type TrackFilter = "all" | TrackGroupId;
type DifficultyFilter = "all" | CourseLevel;

const DIFFICULTY_OPTIONS: readonly CourseLevel[] = ["Introductory", "Core", "Advanced"];

const SUGGESTED_QUERIES = [
  "Balance sheet",
  "Cash flow",
  "Risk",
  "Valuation",
  "Life cycle",
] as const;

const LEVEL_BADGE_STYLE: Record<CourseLevel, string> = {
  Introductory: "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink",
  Core: "border-fin-equity-border bg-fin-equity-bg text-fin-equity-ink",
  Advanced: "border-fin-growth-border bg-fin-growth-bg text-fin-growth-ink",
};

function buildCourseHaystack(course: CourseCatalogEntry): string {
  const track = trackGroupOf(course.trackGroupId);
  return [
    course.title,
    course.shortTitle,
    course.purpose,
    course.description,
    course.tagline,
    course.outcome,
    course.level,
    track.label,
    ...course.keyTopics,
    ...course.interactiveTools,
  ]
    .join(" ")
    .toLowerCase();
}

function buildLessonHaystack(course: CourseCatalogEntry, lesson: CourseOutlineLesson): string {
  return [
    course.title,
    course.shortTitle,
    lesson.name,
    lesson.title,
    "short test",
  ]
    .join(" ")
    .toLowerCase();
}

function formatCourseNum(order: number): string {
  return String(order).padStart(2, "0");
}

function formatLessonNum(index: number): string {
  return String(index + 1).padStart(2, "0");
}

interface IndexedLesson {
  lesson: CourseOutlineLesson;
  index: number;
  haystack: string;
}

/**
 * Interactive 7-Course, 163-Lesson Syllabus Explorer for /curriculum.
 * Zero network calls when signed out; optionally hydrates completion state when signed in.
 */
export function CurriculumExplorer() {
  const railHeadingId = useId();
  const explorerHeadingId = useId();
  const { user } = useDiversifiedAuth();

  const [overviewState, setOverviewState] = useState<{
    userId: string;
    data: CurriculumOverviewResponse;
  } | null>(null);
  const [selectedTrack, setSelectedTrack] = useState<TrackFilter>("all");
  const [selectedLevel, setSelectedLevel] = useState<DifficultyFilter>("all");
  const [query, setQuery] = useState("");
  const [focusedCourseSlug, setFocusedCourseSlug] = useState<string | null>(null);
  const [scrollActiveSlug, setScrollActiveSlug] = useState<string | null>(
    COURSE_CATALOG[0]?.slug ?? null,
  );
  const [expandedCourseSlugs, setExpandedCourseSlugs] = useState<ReadonlySet<string>>(
    () => new Set<string>(COURSE_CATALOG[0] ? [COURSE_CATALOG[0].slug] : []),
  );

  const courseRefs = useRef<Record<string, HTMLElement | null>>({});
  const pendingScrollSlugRef = useRef<string | null>(null);
  const railClickLockUntilRef = useRef(0);

  // Hydrate completion progress only when signed in; fail silently so public explorer never breaks.
  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    const controller = new AbortController();
    bffGet<CurriculumOverviewResponse>("/api/curriculum", { signal: controller.signal })
      .then((data) => {
        setOverviewState({ userId, data });
      })
      .catch(() => {
        // Silent fallback when offline or unavailable.
      });
    return () => controller.abort();
  }, [user]);

  const activeOverview =
    user && overviewState?.userId === user.id ? overviewState.data : null;

  const progress = useMemo(() => {
    const completedLessonIds = new Set<string>();
    const startedLessonIds = new Set<string>();
    const courseCompletedCounts = new Map<string, number>();

    if (activeOverview) {
      for (const track of activeOverview.tracks) {
        let completedInTrack = 0;
        for (const mod of track.modules) {
          for (const item of mod.sessions) {
            if (item.completed) {
              completedLessonIds.add(item.session.session_id);
              completedInTrack += 1;
            } else if (item.started) {
              startedLessonIds.add(item.session.session_id);
            }
          }
        }
        courseCompletedCounts.set(
          track.track.track_id,
          Math.max(track.completed_count, completedInTrack),
        );
      }
    }

    return { completedLessonIds, startedLessonIds, courseCompletedCounts };
  }, [activeOverview]);

  const searchIndex = useMemo(
    () =>
      COURSE_CATALOG.map((course) => ({
        course,
        courseHaystack: buildCourseHaystack(course),
        indexedLessons: course.lessons.map<IndexedLesson>((lesson, index) => ({
          lesson,
          index,
          haystack: buildLessonHaystack(course, lesson),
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
    const results: Array<{ course: CourseCatalogEntry; lessons: readonly IndexedLesson[] }> = [];

    for (const entry of searchIndex) {
      const { course, courseHaystack, indexedLessons } = entry;
      if (selectedTrack !== "all" && course.trackGroupId !== selectedTrack) {
        continue;
      }
      if (selectedLevel !== "all" && course.level !== selectedLevel) {
        continue;
      }

      const courseMatchesQuery =
        queryTokens.length === 0 ||
        queryTokens.every((token) => courseHaystack.includes(token));

      const matchingLessons =
        queryTokens.length === 0 || courseMatchesQuery
          ? indexedLessons
          : indexedLessons.filter(({ haystack }) =>
              queryTokens.every((token) => haystack.includes(token)),
            );

      if (matchingLessons.length > 0) {
        results.push({ course, lessons: matchingLessons });
      }
    }

    return results;
  }, [searchIndex, selectedTrack, selectedLevel, queryTokens]);

  const visibleCourseSlugs = useMemo(
    () => new Set(filteredCourses.map((item) => item.course.slug)),
    [filteredCourses],
  );

  const matchedLessonCount = useMemo(
    () => filteredCourses.reduce((sum, item) => sum + item.lessons.length, 0),
    [filteredCourses],
  );
  const matchedCourseCount = filteredCourses.length;
  const hasActiveFilters =
    selectedTrack !== "all" || selectedLevel !== "all" || normalizedQuery !== "";

  // IntersectionObserver scroll-spy for the 7-column Liquid Glass sequence stepper.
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
                Courses 1 to {COURSE_STATS.courses} · Recommended Order
              </p>
              <h2
                id={railHeadingId}
                className="mt-1.5 font-display text-[clamp(24px,3vw,34px)] font-semibold leading-[1.12] tracking-[-0.028em] text-[var(--ink)]"
              >
                One clear path, with every course building on the last.
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {COURSE_TRACK_GROUPS.map((track) => (
                <span
                  key={track.id}
                  className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-2)]"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: track.dotColor }}
                  />
                  <span>{track.label}</span>
                </span>
              ))}
            </div>
          </div>

          {/* 7-column responsive Liquid Glass stepper */}
          <ol
            aria-label="Course sequence from Course 1 to Course 7"
            className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7"
          >
            {COURSE_CATALOG.map((course) => {
              const isActive = activeRailSlug === course.slug;
              const isVisible = visibleCourseSlugs.has(course.slug);
              const completedCount = progress.courseCompletedCounts.get(course.trackId) ?? 0;
              const completed = course.lessonCount > 0 && completedCount >= course.lessonCount;

              return (
                <li key={course.slug} className="flex min-w-0">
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
                      "lg-glass-tile flex w-full cursor-pointer flex-col justify-between rounded-[14px] px-3 py-3 text-left transition-[background-color,border-color,box-shadow,transform] duration-180 motion-reduce:transition-none",
                      isActive
                        ? "lg-glass-tile-active"
                        : !isVisible && "border-dashed opacity-70 hover:opacity-100",
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold tabular-nums text-[var(--muted)]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: trackDotColor(course.trackGroupId) }}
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
                      <p
                        data-course-content=""
                        className="mt-1.5 font-display text-[14px] font-semibold leading-[1.22] tracking-[-0.015em] text-[var(--ink)]"
                      >
                        {course.title}
                      </p>
                    </div>

                    <p className="mt-2.5 font-mono text-[11px] tabular-nums text-[var(--muted)]">
                      {completedCount > 0
                        ? `${completedCount} of ${course.lessonCount} done`
                        : `${course.lessonCount} lessons · ${course.testCount} tests`}
                    </p>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* ── SECTION 2: STICKY LIQUID GLASS COMMAND BAR + COLLAPSIBLE SYLLABUS ─ */}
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
                to preview all {COURSE_STATS.lessons} lessons.
              </p>
            </div>
          </div>

          {/* Sticky Liquid Glass Command Bar */}
          <div className="lg-glass z-20 mt-6 rounded-[20px] p-3.5 sm:p-4 md:sticky md:top-[64px]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Recessed Optical Glass Search Capsule */}
              <label className="lg-glass-input relative flex min-h-[44px] flex-1 cursor-text items-center rounded-full px-3.5 lg:max-w-[420px]">
                <Search aria-hidden="true" className="mr-2 size-4 shrink-0 text-[var(--muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label="Search courses and lesson topics"
                  placeholder="Search balance sheet, cash flow, valuation, risk..."
                  className="h-full w-full min-w-0 bg-transparent text-[14px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] [&::-webkit-search-cancel-button]:hidden"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="relative ml-1 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] after:content-[''] after:absolute after:-inset-2.5"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
              </label>

              {/* Track Segmented Control */}
              <div
                role="group"
                aria-label="Filter by curriculum track"
                className="lg-glass-segment inline-flex flex-wrap items-center gap-0.5 rounded-[14px] p-[3px] sm:rounded-full"
              >
                <button
                  type="button"
                  onClick={() => setSelectedTrack("all")}
                  aria-pressed={selectedTrack === "all"}
                  className={cn(
                    "relative inline-flex min-h-[44px] md:min-h-0 md:h-8 cursor-pointer items-center rounded-full px-3 text-[12.5px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none after:content-[''] after:absolute after:-inset-y-2 after:inset-x-0",
                    selectedTrack === "all"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  All {COURSE_STATS.courses} Courses
                </button>
                {COURSE_TRACK_GROUPS.map((track) => {
                  const active = selectedTrack === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => setSelectedTrack(track.id)}
                      aria-pressed={active}
                      className={cn(
                        "relative inline-flex min-h-[44px] md:min-h-0 md:h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none after:content-[''] after:absolute after:-inset-y-2 after:inset-x-0",
                        active
                          ? "lg-glass-segment-active text-[var(--ink)]"
                          : "border border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: track.dotColor }}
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
                className="lg-glass-segment inline-flex flex-wrap items-center gap-0.5 rounded-full p-[3px]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedLevel("all")}
                  aria-pressed={selectedLevel === "all"}
                  className={cn(
                    "relative inline-flex min-h-[44px] md:min-h-0 md:h-7 cursor-pointer items-center rounded-full px-2.5 text-[12px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0",
                    selectedLevel === "all"
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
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
                        "relative inline-flex min-h-[44px] md:min-h-0 md:h-7 cursor-pointer items-center rounded-full px-2.5 text-[12px] font-medium transition-[background,border-color,color,box-shadow] duration-150 motion-reduce:transition-none after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0",
                        active
                          ? "lg-glass-segment-active text-[var(--ink)]"
                          : "border border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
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
                  Showing {matchedLessonCount} of {COURSE_STATS.lessons} lessons across{" "}
                  {matchedCourseCount} {matchedCourseCount === 1 ? "course" : "courses"}
                </p>

                {!hasActiveFilters && filteredCourses.length > 1 ? (
                  <button
                    type="button"
                    onClick={handleToggleAllCourses}
                    className="lg-btn-ghost relative min-h-[44px] md:min-h-0 md:h-7 px-2.5 text-[12px] font-medium after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0"
                  >
                    {allVisibleExpanded ? "Collapse all" : "Expand all"}
                  </button>
                ) : null}

                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="lg-btn-glass relative min-h-[44px] md:min-h-0 md:h-7 gap-1.5 px-3 text-[12px] font-medium after:content-[''] after:absolute after:-inset-y-2.5 after:inset-x-0"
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
                all {COURSE_STATS.lessons} lessons.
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
                    className="lg-btn-glass relative min-h-[44px] md:min-h-0 md:h-8 px-3.5 text-[13px] font-medium after:content-[''] after:absolute after:-inset-y-2 after:inset-x-0"
                  >
                    {term}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={clearFilters}
                className="lg-btn-primary relative mt-6 min-h-[44px] md:min-h-0 md:h-9 gap-2 px-4 text-[13.5px] font-medium after:content-[''] after:absolute after:-inset-y-1.5 after:inset-x-0"
              >
                <RotateCcw aria-hidden="true" className="size-3.5" />
                <span>Clear filters</span>
              </button>
            </div>
          ) : (
            <div className="mt-7 flex flex-col gap-4">
              {filteredCourses.map(({ course, lessons }) => {
                const track = trackGroupOf(course.trackGroupId);
                const isFocused = focusedCourseSlug === course.slug;
                const isCourseExpanded =
                  hasActiveFilters || expandedCourseSlugs.has(course.slug);
                const coursePanelId = `syllabus-panel-${course.slug}`;

                const completedCount = progress.courseCompletedCounts.get(course.trackId) ?? 0;
                const completed = course.lessonCount > 0 && completedCount >= course.lessonCount;
                const hasActivity =
                  completedCount > 0 ||
                  course.lessons.some((item) => progress.startedLessonIds.has(item.id));
                const nextLesson =
                  course.lessons.find((item) => !progress.completedLessonIds.has(item.id)) ??
                  course.lessons[0];
                const entryHref = lessonHref(nextLesson?.id ?? course.firstSessionId);
                const levelBadgeClass = LEVEL_BADGE_STYLE[course.level];

                return (
                  <article
                    key={course.slug}
                    id={course.slug}
                    ref={(el) => {
                      courseRefs.current[course.slug] = el;
                    }}
                    data-course-slug={course.slug}
                    data-testid={`syllabus-course-${course.slug}`}
                    data-focused={isFocused ? "true" : undefined}
                    className={cn(
                      "lg-glass-card scroll-mt-[180px] overflow-hidden rounded-[20px] transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none",
                      isFocused &&
                        "ring-1 ring-[var(--blue)]/45 shadow-[0_0_0_1px_color-mix(in_srgb,var(--blue)_35%,transparent),var(--glass-shadow-md)]",
                    )}
                  >
                    {/* Course Header */}
                    <div className="flex flex-col gap-4 px-5 py-5 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 items-start gap-4">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "lg-glass-tile inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] font-display text-[20px] font-semibold leading-none tracking-[-0.03em] tabular-nums",
                            completed ? "text-fin-cash-ink" : "text-[var(--ink)]",
                          )}
                        >
                          {formatCourseNum(course.order)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[var(--muted)]">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-2)]">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: trackDotColor(course.trackGroupId) }}
                              />
                              <span>{track.label}</span>
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none",
                                levelBadgeClass,
                              )}
                            >
                              {course.level}
                            </span>
                            <span className="font-mono text-[11.5px] tabular-nums">
                              {lessons.length === course.lessonCount
                                ? `${course.lessonCount} lessons`
                                : `${lessons.length} of ${course.lessonCount} lessons`}
                              {` · ${course.testCount} short tests`}
                            </span>
                            {completedCount > 0 ? (
                              <span className="font-medium tabular-nums text-fin-cash-ink">
                                · {completedCount} of {course.lessonCount} completed
                              </span>
                            ) : course.prerequisiteTitle ? (
                              <span>
                                · Builds on{" "}
                                <span data-course-content="">{course.prerequisiteTitle}</span>
                              </span>
                            ) : (
                              <span>· Start here</span>
                            )}
                          </div>

                          <h3
                            data-course-content=""
                            className="mt-1.5 font-display text-[clamp(21px,2.3vw,26px)] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)]"
                          >
                            {course.title}
                          </h3>
                          <p
                            data-course-content=""
                            className="mt-1.5 max-w-[70ch] text-[14.5px] leading-[1.52] text-[var(--ink-2)]"
                          >
                            {course.tagline}
                          </p>
                          <p className="mt-1.5 max-w-[70ch] text-[13px] leading-[1.5] text-[var(--muted)]">
                            <span className="font-medium text-[var(--ink-2)]">
                              What you&apos;ll learn:{" "}
                            </span>
                            <span data-course-content="">{course.outcome}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end lg:gap-3 lg:pt-0.5">
                        <Link
                          href={entryHref}
                          className={cn(
                            "relative min-h-[44px] md:min-h-0 md:h-9 gap-1.5 px-4 text-[13.5px] font-medium after:content-[''] after:absolute after:-inset-y-[5px] after:inset-x-0",
                            completed || course.order > 1 ? "lg-btn-glass" : "lg-btn-primary",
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
                            className="lg-btn-ghost relative min-h-[44px] md:min-h-0 md:h-8 gap-1.5 px-3 text-[12.5px] font-medium after:content-[''] after:absolute after:-inset-y-[7px] after:inset-x-0"
                          >
                            <span>
                              {isCourseExpanded
                                ? "Hide lessons"
                                : `Show ${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}`}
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
                      </div>
                    </div>

                    {/* Smoothly Collapsible Matching Lesson List */}
                    <div
                      id={coursePanelId}
                      aria-hidden={!isCourseExpanded}
                      inert={!isCourseExpanded ? true : undefined}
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
                          {lessons.map(({ lesson, index }) => {
                            const isDone = progress.completedLessonIds.has(lesson.id);
                            const isStarted = !isDone && progress.startedLessonIds.has(lesson.id);

                            return (
                              <li
                                key={lesson.id}
                                data-testid={`syllabus-lesson-${lesson.id}`}
                                className="px-5 py-3.5 transition-colors duration-150 hover:bg-[var(--fill-soft)]/50 motion-reduce:transition-none sm:px-6"
                              >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                  <div className="flex min-w-0 flex-1 items-start gap-3">
                                    <span
                                      aria-hidden="true"
                                      className={cn(
                                        "mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-semibold tabular-nums",
                                        isDone
                                          ? "border-fin-cash-border bg-fin-cash-bg text-fin-cash-ink"
                                          : "border-[var(--glass-tile-border)] bg-[var(--glass-segment-bg)] text-[var(--ink-2)]",
                                      )}
                                    >
                                      {isDone ? (
                                        <Check className="size-3.5" strokeWidth={2.5} />
                                      ) : (
                                        formatLessonNum(index)
                                      )}
                                    </span>

                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                        <h4
                                          data-course-content=""
                                          className="font-display text-[15.5px] font-semibold leading-[1.3] tracking-[-0.015em] text-[var(--ink)]"
                                        >
                                          {lesson.name}
                                        </h4>
                                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--glass-tile-border)] bg-[var(--glass-segment-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                                          <FileCheck2
                                            aria-hidden="true"
                                            className="size-3 opacity-80"
                                          />
                                          <span>Short test</span>
                                        </span>
                                        {isDone ? (
                                          <span className="inline-flex items-center gap-1 rounded-full border border-fin-cash-border bg-fin-cash-bg px-2 py-0.5 text-[11px] font-semibold text-fin-cash-ink">
                                            <Check
                                              aria-hidden="true"
                                              className="size-3"
                                              strokeWidth={2.4}
                                            />
                                            <span>Completed</span>
                                          </span>
                                        ) : isStarted ? (
                                          <span className="inline-flex items-center rounded-full border border-fin-equity-border bg-fin-equity-bg px-2 py-0.5 text-[11px] font-semibold text-fin-equity-ink">
                                            In progress
                                          </span>
                                        ) : null}
                                      </div>
                                      {lesson.title && lesson.title !== lesson.name ? (
                                        <p
                                          data-course-content=""
                                          className="mt-0.5 text-[13px] leading-[1.45] text-[var(--muted)]"
                                        >
                                          {lesson.title}
                                        </p>
                                      ) : null}
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center">
                                    <Link
                                      href={lessonHref(lesson.id)}
                                      tabIndex={isCourseExpanded ? undefined : -1}
                                      className={cn(
                                        "relative min-h-[44px] md:min-h-0 md:h-[34px] gap-1.5 px-3.5 text-[13px] font-medium after:content-[''] after:absolute after:-inset-y-2 after:inset-x-0",
                                        isStarted ? "lg-btn-primary" : "lg-btn-glass",
                                      )}
                                    >
                                      <span>
                                        {isDone
                                          ? "Review lesson"
                                          : isStarted
                                            ? "Resume lesson"
                                            : "Start lesson"}
                                      </span>
                                      <ArrowRight aria-hidden="true" className="size-3.5" />
                                    </Link>
                                  </div>
                                </div>
                              </li>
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
    </>
  );
}
