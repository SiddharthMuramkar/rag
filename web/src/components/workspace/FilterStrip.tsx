"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import type { FacetsResponse, SourceKind } from "@/lib/a2ui/schemas";
import type { RagChat } from "@/lib/a2ui/useRagChat";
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
  { value: "slide", label: "Slide" },
  { value: "transcript", label: "Transcript" },
  { value: "image", label: "Image" },
];

const PILL_BASE =
  "inline-flex h-7 max-w-full shrink-0 items-center gap-1.5 rounded-[7px] border px-2.5 text-left text-[12.5px] font-medium transition-colors duration-[140ms]";

export function FilterStrip({ facets, facetsError, filters, onChange }: Props) {
  const [query, setQuery] = useState("");
  const modules = facets?.modules ?? [];
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? modules.filter(
        (module) =>
          module.label.toLowerCase().includes(needle) ||
          module.slug.toLowerCase().includes(needle),
      )
    : modules;

  return (
    <section
      aria-label="Filters"
      className="shrink-0 border-b border-[var(--rule)] bg-[var(--paper)]"
    >
      <div className="flex flex-col gap-2 px-3 py-2.5 lg:px-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-0 flex-1 sm:max-w-[230px]">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <label htmlFor="module-search" className="sr-only">
              Search modules
            </label>
            <input
              id="module-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search modules"
              autoComplete="off"
              className="h-8 w-full min-w-0 rounded-[7px] border border-[var(--line)] bg-[var(--paper)] pl-8 pr-2.5 text-[13px] text-[var(--ink)] placeholder:text-[var(--faint)] transition-colors focus:border-[var(--ink)]"
            />
          </div>

          <div
            role="group"
            aria-label="Source kind"
            className="inline-flex shrink-0 rounded-[7px] border border-[var(--line)] bg-[var(--wash)] p-0.5"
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
                    "h-[26px] rounded-[5px] px-2.5 text-[12.5px] font-medium transition-colors duration-[140ms]",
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
              className="ml-auto font-mono text-[11.5px] text-[var(--blue)] hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        {facetsError ? (
          <p role="alert" className="text-[13px] text-[var(--danger)]">
            Could not load modules: {facetsError}
          </p>
        ) : null}

        <div
          role="group"
          aria-label="Modules"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            aria-pressed={filters.module === null}
            onClick={() => onChange({ module: null })}
            className={cn(
              PILL_BASE,
              filters.module === null
                ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]",
            )}
          >
            All modules
          </button>

          {facets === null && facetsError === null ? (
            <span className="inline-flex items-center font-mono text-[12px] text-[var(--muted)]">
              Loading modules…
            </span>
          ) : null}

          {visible.map((module) => {
            const selected = filters.module === module.slug;
            return (
              <button
                key={module.slug}
                type="button"
                aria-pressed={selected}
                title={`${module.total_chunks} chunks`}
                onClick={() => onChange({ module: selected ? null : module.slug })}
                className={cn(
                  PILL_BASE,
                  selected
                    ? "border-[var(--ink)] bg-[var(--fill)] text-[var(--on-fill)]"
                    : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-2)] hover:border-[var(--ink)] hover:text-[var(--ink)]",
                )}
              >
                <span className="min-w-0 whitespace-nowrap">{module.label}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "font-mono text-[11px] tabular-nums",
                    selected ? "text-[var(--on-fill-muted)]" : "text-[var(--muted)]",
                  )}
                >
                  {module.total_chunks}
                </span>
              </button>
            );
          })}

          {facets !== null && visible.length === 0 ? (
            <span className="inline-flex items-center text-[13px] text-[var(--muted)]">
              No modules match “{query.trim()}”.
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
