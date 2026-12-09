"use client";

import Link from "next/link";
import {
  ArrowRight,
  Check,
  PanelLeft,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { DiversifiedLogo } from "@/components/brand/BrandMark";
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
 * Slim 52px top bar for Diversified's 2-pane Lesson Studio.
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

  return (
    <header className="z-30 flex min-h-[54px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 lg:px-4">
      {/* Left: Brand + Syllabus + Course Switcher */}
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href="/"
          aria-label="Back to Diversified home"
          className="inline-flex shrink-0 items-center rounded-[6px] pr-1"
        >
          <DiversifiedLogo compact />
        </Link>

        <span className="hidden h-5 w-px bg-[var(--rule)] sm:inline-block" aria-hidden="true" />

        <button
          type="button"
          aria-label="Course syllabus"
          aria-expanded={syllabusOpen}
          onClick={onToggleSyllabus}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[7px] border px-2.5 text-[13px] font-medium transition-colors duration-[140ms]",
            syllabusOpen
              ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
              : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]",
          )}
        >
          <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Syllabus</span>
        </button>

        <label htmlFor="studio-course-switcher" className="sr-only">
          Active course
        </label>
        <select
          id="studio-course-switcher"
          aria-label="Active course"
          value={activeCourse?.slug ?? ""}
          onChange={(event) => onSelectCourse(event.target.value || null)}
          className="h-8 max-w-[180px] truncate rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-2.5 text-[13px] font-medium text-[var(--ink)] transition-colors duration-[140ms] hover:border-[var(--ink)] sm:max-w-[230px]"
        >
          <option value="" className="bg-[var(--paper)] text-[var(--ink)]">
            All 13 courses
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
      </div>

      {/* Center: Active Lesson Unit Progress Pill */}
      {activeCourse && activeUnit ? (
        <div className="hidden min-w-0 items-center gap-1.5 rounded-[7px] border border-[var(--rule)] bg-[var(--wash)] px-2 py-1 xl:flex">
          <button
            type="button"
            onClick={onToggleActiveUnitComplete}
            aria-label={activeUnitCompleted ? "Mark unit incomplete" : "Mark unit complete"}
            aria-pressed={activeUnitCompleted}
            className={cn(
              "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors",
              activeUnitCompleted
                ? "border-[var(--positive)] bg-[var(--positive)] text-white"
                : "border-[var(--line)] bg-[var(--paper)] text-transparent hover:border-[var(--ink)]",
            )}
          >
            <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
          </button>
          <span className="font-mono text-[11px] text-[var(--muted)]">
            0{activeUnit.order}/0{activeCourse.units.length}
          </span>
          <span className="max-w-[190px] truncate text-[12.5px] font-medium text-[var(--ink)]">
            {activeUnit.title}
          </span>
          {hasNextUnit && onNextUnit ? (
            <button
              type="button"
              onClick={onNextUnit}
              className="ml-1 inline-flex items-center gap-0.5 rounded-[5px] border border-[var(--line)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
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
          className="hidden items-center rounded-[7px] border border-[var(--line)] bg-[var(--wash)] p-0.5 lg:inline-flex"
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
                  "h-[26px] rounded-[5px] px-2 font-mono text-[11px] font-medium tabular-nums transition-colors duration-[140ms]",
                  active
                    ? "bg-[var(--paper)] text-[var(--ink)] shadow-[0_0_0_1px_var(--line)]"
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
          onClick={onToggleFilters}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-[7px] border px-2.5 text-[13px] font-medium transition-colors duration-[140ms]",
            filtersOpen
              ? "border-[var(--ink)] bg-[var(--wash)] text-[var(--ink)]"
              : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]",
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Filters</span>
          {activeFilterCount > 0 ? (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-[4px] bg-[var(--blue)] px-1 font-mono text-[10px] font-semibold text-[var(--on-blue)]">
              {activeFilterCount}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          aria-label="New Session"
          onClick={onReset}
          className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-2.5 text-[13px] font-medium text-[var(--ink)] transition-colors duration-[140ms] hover:border-[var(--ink)] hover:bg-[var(--wash)]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span aria-hidden="true" className="hidden md:inline">
            New Session
          </span>
        </button>

        <ThemeToggle className="h-8 w-8" />
      </div>
    </header>
  );
}
