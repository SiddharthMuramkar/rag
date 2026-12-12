"use client";

import type { FacetsResponse, SourceKind } from "@/lib/a2ui/schemas";
import type { RagChat } from "@/lib/a2ui/useRagChat";
import { getCourseBySlug } from "@/lib/curriculum/curriculum";
import { cn } from "./cn";

type Filters = RagChat["filters"];

type Props = {
  facets: FacetsResponse | null;
  facetsError: string | null;
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  className?: string;
};

const SOURCE_KIND_OPTIONS: ReadonlyArray<{ value: SourceKind | null; label: string }> = [
  { value: null, label: "All" },
  { value: "slide", label: "Slides" },
  { value: "transcript", label: "Lectures" },
  { value: "image", label: "Visuals" },
];

/**
 * Floating Liquid Glass filter popover anchored to StudioHeader's Filters pill in Open Q&A.
 * Keeps material-type and course filtering compact without shifting the workspace layout.
 */
export function FilterStrip({ facets, facetsError, filters, onChange, className }: Props) {
  const courses = (facets?.modules ?? []).map((item) => ({
    ...item,
    displayLabel: getCourseBySlug(item.slug)?.title ?? item.label,
  }));
  const hasActiveFilters = Boolean(filters.module || filters.sourceKind);

  return (
    <section
      aria-label="Topic filters"
      className={cn(
        "lg-glass-popover w-[356px] max-w-[calc(100vw-24px)] origin-top-left rounded-[18px] p-3.5 text-[var(--ink)]",
        className,
      )}
    >
      <div className="flex flex-col gap-3">
        {/* Material type segmented control */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-[var(--muted)]">Material type</span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => onChange({ module: null, sourceKind: null })}
                className="cursor-pointer text-[12px] font-medium text-[var(--blue)] transition-opacity hover:opacity-80"
              >
                Clear filters
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Material type"
            className="lg-glass-segment grid grid-cols-4 gap-0.5 rounded-full p-[3px]"
          >
            {SOURCE_KIND_OPTIONS.map((option) => {
              const pressed = filters.sourceKind === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => onChange({ sourceKind: option.value })}
                  className={cn(
                    "h-7 cursor-pointer rounded-full px-2 text-[12px] font-medium transition-[background-color,border-color,color,box-shadow] duration-150 motion-reduce:transition-none",
                    pressed
                      ? "lg-glass-segment-active text-[var(--ink)]"
                      : "border border-transparent text-[var(--muted)] hover:text-[var(--ink)]",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <hr className="lg-glass-divider" />

        {/* Course filter pills */}
        <div className="flex flex-col gap-2">
          <span className="text-[11.5px] font-semibold text-[var(--muted)]">Course</span>

          {facetsError ? (
            <p role="alert" className="text-[12.5px] leading-snug text-[var(--danger)]">
              Couldn&apos;t load the course list right now.
            </p>
          ) : null}

          <div role="group" aria-label="Courses" className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={filters.module === null}
              onClick={() => onChange({ module: null })}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center rounded-full px-2.5 text-[12px] font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 motion-reduce:transition-none",
                filters.module === null
                  ? "lg-btn-primary px-3 font-semibold"
                  : "lg-glass-tile text-[var(--ink-2)] hover:text-[var(--ink)]",
              )}
            >
              All courses
            </button>

            {facets === null && facetsError === null ? (
              <span className="inline-flex h-7 items-center px-1 text-[12px] text-[var(--muted)]">
                Loading courses…
              </span>
            ) : null}

            {courses.map((course) => {
              const selected = filters.module === course.slug;
              return (
                <button
                  key={course.slug}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChange({ module: selected ? null : course.slug })}
                  className={cn(
                    "inline-flex h-7 max-w-full cursor-pointer items-center rounded-full px-2.5 text-left text-[12px] font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 motion-reduce:transition-none",
                    selected
                      ? "lg-btn-primary px-3 font-semibold"
                      : "lg-glass-tile text-[var(--ink-2)] hover:text-[var(--ink)]",
                  )}
                >
                  <span className="truncate">{course.displayLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
