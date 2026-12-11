"use client";

import { Search } from "lucide-react";
import { useState } from "react";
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
};

const SOURCE_KIND_OPTIONS: ReadonlyArray<{ value: SourceKind | null; label: string }> = [
  { value: null, label: "All" },
  { value: "slide", label: "Slides" },
  { value: "transcript", label: "Lectures" },
  { value: "image", label: "Visuals" },
];

const PILL_BASE =
  "inline-flex h-7 max-w-full shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-left text-[12.5px] font-medium transition-colors duration-150";

export function FilterStrip({ facets, facetsError, filters, onChange }: Props) {
  const [query, setQuery] = useState("");
  const courses = (facets?.modules ?? []).map((item) => ({
    ...item,
    displayLabel: getCourseBySlug(item.slug)?.title ?? item.label,
  }));
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? courses.filter(
        (course) =>
          course.displayLabel.toLowerCase().includes(needle) ||
          course.slug.toLowerCase().includes(needle),
      )
    : courses;

  return (
    <section
      aria-label="Topic filters"
      className="shrink-0 border-b border-[var(--rule)] bg-[var(--paper)]"
    >
      <div className="flex flex-col gap-2 px-3 py-2.5 lg:px-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 flex-1 sm:max-w-[230px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <label htmlFor="course-filter-search" className="sr-only">
              Search courses
            </label>
            <input
              id="course-filter-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search courses"
              autoComplete="off"
              className="h-8 w-full min-w-0 rounded-full border border-[var(--line)] bg-[var(--paper)] pl-8 pr-3 text-[13px] text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors focus:border-[var(--ink)]"
            />
          </div>

          <div
            role="group"
            aria-label="Material type"
            className="inline-flex shrink-0 rounded-full border border-[var(--rule)] bg-[var(--fill-soft)] p-0.5"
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
                    "h-[26px] cursor-pointer rounded-full px-2.5 text-[12px] font-medium transition-colors duration-150",
                    pressed
                      ? "bg-[var(--fill)] text-[var(--on-fill)]"
                      : "text-[var(--muted)] hover:text-[var(--ink)]",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {filters.module || filters.sourceKind ? (
            <button
              type="button"
              onClick={() => onChange({ module: null, sourceKind: null })}
              className="ml-auto cursor-pointer text-[12.5px] font-medium text-[var(--blue)] hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        {facetsError ? (
          <p role="alert" className="text-[13px] text-[var(--danger)]">
            Couldn&apos;t load the course list right now.
          </p>
        ) : null}

        <div
          role="group"
          aria-label="Courses"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            aria-pressed={filters.module === null}
            onClick={() => onChange({ module: null })}
            className={cn(
              PILL_BASE,
              filters.module === null
                ? "border-transparent bg-[var(--fill)] text-[var(--on-fill)]"
                : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]",
            )}
          >
            All courses
          </button>

          {facets === null && facetsError === null ? (
            <span className="inline-flex items-center text-[12.5px] text-[var(--muted)]">
              Loading courses…
            </span>
          ) : null}

          {visible.map((course) => {
            const selected = filters.module === course.slug;
            return (
              <button
                key={course.slug}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange({ module: selected ? null : course.slug })}
                className={cn(
                  PILL_BASE,
                  selected
                    ? "border-transparent bg-[var(--fill)] text-[var(--on-fill)]"
                    : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]",
                )}
              >
                <span className="min-w-0 whitespace-nowrap">{course.displayLabel}</span>
              </button>
            );
          })}

          {facets !== null && visible.length === 0 ? (
            <span className="inline-flex items-center text-[13px] text-[var(--muted)]">
              No courses match “{query.trim()}”.
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
