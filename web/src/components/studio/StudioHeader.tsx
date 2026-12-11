"use client";

import Link from "next/link";
import { useId } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Map as MapIcon,
  PanelLeft,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
import { AuthNavControl } from "@/components/auth/AuthNavControl";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/components/workspace/cn";
import {
  getTracksWithCourses,
  type CourseModule,
  type LessonUnit,
} from "@/lib/curriculum/curriculum";
import type { PaneMaximize } from "./ResizableSplitPane";

const SPLIT_PRESETS = [
  { label: "40/60", value: 40 },
  { label: "50/50", value: 50 },
  { label: "60/40", value: 60 },
] as const;

type Props = {
  activeCourse: CourseModule | null;
  activeUnit: LessonUnit | null;
  activeUnitCompleted: boolean;
  onToggleActiveUnitComplete?: () => void;
  onNextUnit?: () => void;
  hasNextUnit: boolean;
  onSelectCourse: (slug: string | null) => void;
  syllabusOpen: boolean;
  onToggleSyllabus: () => void;
  filtersOpen: boolean;
  activeFilterCount: number;
  onToggleFilters: () => void;
  splitRatio: number;
  maximize: PaneMaximize;
  onSelectSplitPreset: (ratio: number) => void;
  onReset: () => void;
};

/**
 * Slim 54px frosted-glass top bar for Diversified's 2-pane Lesson Studio.
 * Houses brand return link, syllabus drawer toggle, course switcher, active unit pill,
 * split-ratio presets (40/60, 50/50, 60/40), filters toggle, New Session, and theme switch.
 */
export function StudioHeader({
  activeCourse,
  activeUnit,
  activeUnitCompleted,
  onToggleActiveUnitComplete,
  onNextUnit,
  hasNextUnit,
  onSelectCourse,
  syllabusOpen,
  onToggleSyllabus,
  filtersOpen,
  activeFilterCount,
  onToggleFilters,
  splitRatio,
  maximize,
  onSelectSplitPreset,
  onReset,
}: Props) {
  const tracks = getTracksWithCourses();
  const courseSwitcherId = useId();
  const filterCountId = useId();

  return (
    <header className="rex-glass-nav z-30 flex min-h-[54px] shrink-0 flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-[var(--rule)] px-3 py-1.5 shadow-[0_1px_0_rgba(24,29,22,0.03)] dark:shadow-[0_1px_0_rgba(255,255,255,0.04)] lg:px-4">
      {/* Left: Brand + Syllabus + Course Switcher */}
      <div className="flex min-w-0 max-w-full items-center gap-2">
        <Link
          href="/"
          aria-label="Back to Diversified home"
          className="inline-flex shrink-0 items-center rounded-full px-1 py-0.5 transition-opacity duration-[220ms] ease-[var(--ease-spring)] hover:opacity-85 motion-reduce:transition-none"
        >
          <DiversifiedLogo compact />
        </Link>

        <span className="hidden h-4 w-px bg-[var(--rule)] sm:inline-block" aria-hidden="true" />

        {/* The way back to the 7-class journey map (v2 SPEC 9.1): the studio is one lesson of that path. */}
        <Link
          href="/learn"
          aria-label="Your course journey"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-transparent bg-[var(--fill-soft)] px-0 text-[13px] font-medium text-[var(--ink-2)] transition-[background-color,border-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-8 sm:w-auto sm:px-3"
        >
          <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Journey</span>
        </Link>

        <button
          type="button"
          aria-label="Course syllabus"
          aria-expanded={syllabusOpen}
          onClick={onToggleSyllabus}
          className={cn(
            "inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-0 text-[13px] font-medium transition-[background-color,border-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-8 sm:w-auto sm:px-3",
            syllabusOpen
              ? "border-transparent bg-[var(--fill)] text-[var(--on-fill)] hover:bg-[var(--fill-hover)]"
              : "border-transparent bg-[var(--fill-soft)] text-[var(--ink-2)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
          )}
        >
          <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Syllabus</span>
        </button>

        <label htmlFor={courseSwitcherId} className="sr-only">
          Active course
        </label>
        <div className="relative inline-flex min-w-0 flex-1 items-center sm:flex-initial">
          <select
            id={courseSwitcherId}
            aria-label="Active course"
            value={activeCourse?.slug ?? ""}
            onChange={(event) => onSelectCourse(event.target.value || null)}
            className="h-9 w-full min-w-0 max-w-[184px] cursor-pointer appearance-none truncate rounded-full border border-transparent bg-[var(--fill-soft)] pl-3 pr-7 text-[16px] font-medium text-[var(--ink)] transition-[background-color,border-color,color,box-shadow] duration-[220ms] ease-[var(--ease-spring)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] motion-reduce:transition-none sm:h-8 sm:w-auto sm:max-w-[196px] sm:text-[13px] 2xl:max-w-[236px]"
          >
            <option value="" className="bg-[var(--paper)] text-[var(--ink)]">
              All 7 courses
            </option>
            {tracks.map(({ track, courses }) => (
              <optgroup
                key={track.id}
                label={`${track.code} · ${track.label}`}
                className="bg-[var(--paper)] text-[var(--muted)]"
              >
                {courses.map((course) => (
                  <option
                    key={course.slug}
                    value={course.slug}
                    className="bg-[var(--paper)] text-[var(--ink)]"
                  >
                    {course.code} — {course.shortTitle}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--muted)]"
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Center: Active Lesson Unit Progress Pill */}
      {activeCourse && activeUnit ? (
        <div
          className={cn(
            "hidden min-w-0 items-center gap-2 rounded-full border bg-[var(--pane)] py-1 pl-1.5 pr-2 shadow-[0_1px_2px_rgba(24,29,22,0.05)] transition-[border-color,box-shadow] duration-[220ms] ease-[var(--ease-spring)] motion-reduce:transition-none dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)] xl:flex",
            activeUnitCompleted
              ? "border-fin-cash-border/75"
              : "border-[var(--rule)]",
          )}
        >
          <button
            type="button"
            onClick={onToggleActiveUnitComplete}
            aria-label={activeUnitCompleted ? "Mark unit incomplete" : "Mark unit complete"}
            aria-pressed={activeUnitCompleted}
            className={cn(
              "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,color,box-shadow,scale,transform] duration-[220ms] ease-[var(--ease-spring)] active:scale-[0.92] motion-reduce:transition-none motion-reduce:active:scale-100",
              activeUnitCompleted
                ? "border-[var(--positive)] bg-[var(--positive)] text-white shadow-[0_0_0_2px_color-mix(in_srgb,var(--positive)_22%,transparent)] dark:text-[#0b0d12]"
                : "border-[var(--line)] bg-[var(--paper)] text-transparent hover:border-[var(--ink)]",
            )}
          >
            <Check className="h-3 w-3" strokeWidth={2.75} aria-hidden="true" />
          </button>
          <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--muted)]">
            {String(activeUnit.order).padStart(2, "0")}/
            {String(activeCourse.units.length).padStart(2, "0")}
          </span>
          <span className="max-w-[140px] truncate text-[12.5px] font-medium tracking-[-0.01em] text-[var(--ink)] 2xl:max-w-[190px]">
            {activeUnit.title}
          </span>
          {hasNextUnit && onNextUnit ? (
            <button
              type="button"
              onClick={onNextUnit}
              className="ml-0.5 inline-flex h-6 items-center gap-1 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 font-mono text-[11px] font-medium text-[var(--ink)] transition-[background-color,border-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:border-transparent hover:bg-[var(--fill)] hover:text-[var(--on-fill)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
            >
              <span>Next</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Right: Split Presets + Filters + New Session + Theme */}
      <div className="ml-auto flex items-center gap-1.5">
        <div
          role="group"
          aria-label="Split ratio presets"
          className="hidden items-center gap-0.5 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] p-[3px] lg:inline-flex"
        >
          {SPLIT_PRESETS.map((preset) => {
            const active = maximize === "split" && Math.abs(splitRatio - preset.value) <= 2;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectSplitPreset(preset.value)}
                className={cn(
                  "h-[24px] rounded-full px-2.5 font-mono text-[11px] font-medium tabular-nums transition-[background-color,color,box-shadow,transform] duration-[220ms] ease-[var(--ease-spring)] active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100",
                  active
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-[0_1px_2px_rgba(24,29,22,0.08),0_0_0_1px_var(--rule)] dark:bg-[var(--raised)] dark:text-[var(--ink)] dark:shadow-[0_1px_2px_rgba(0,0,0,0.4),0_0_0_1px_var(--rule)]"
                    : "text-[var(--muted)] hover:text-[var(--ink)]",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-label="Filters"
          aria-expanded={filtersOpen}
          aria-describedby={activeFilterCount > 0 ? filterCountId : undefined}
          onClick={onToggleFilters}
          className={cn(
            "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border text-[13px] font-medium transition-[background-color,border-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-8 sm:w-auto sm:px-3",
            activeFilterCount > 0 ? "px-2.5" : "w-9 px-0",
            filtersOpen
              ? "border-[var(--rule)] bg-[var(--fill-soft-hover)] text-[var(--ink)]"
              : "border-transparent bg-[var(--fill-soft)] text-[var(--ink-2)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)]",
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Filters</span>
          {activeFilterCount > 0 ? (
            <>
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--blue)] px-1 font-mono text-[10px] font-semibold tabular-nums text-[var(--on-blue)]">
                {activeFilterCount}
              </span>
              <span id={filterCountId} className="sr-only">
                {activeFilterCount} active {activeFilterCount === 1 ? "filter" : "filters"}
              </span>
            </>
          ) : null}
        </button>

        <button
          type="button"
          aria-label="New Session"
          onClick={onReset}
          className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-full border border-transparent bg-[var(--fill-soft)] px-0 text-[13px] font-medium text-[var(--ink-2)] transition-[background-color,border-color,color,scale,transform] duration-[220ms] ease-[var(--ease-spring)] hover:border-[var(--rule)] hover:bg-[var(--fill-soft-hover)] hover:text-[var(--ink)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-8 sm:w-auto sm:px-3"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span aria-hidden="true" className="hidden md:inline">
            New Session
          </span>
        </button>

        <AuthNavControl variant="studio" />

        <ThemeToggle className="h-9 w-9 sm:h-8 sm:w-8" />
      </div>
    </header>
  );
}
