"use client";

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
  "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-left text-sm transition-colors";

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
      className="border-b border-border bg-surface/60"
    >
      <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 lg:px-6">
        <div className="flex flex-wrap items-center gap-3">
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
            className="h-8 w-full min-w-0 rounded-full border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground sm:w-60"
          />

          <div
            role="group"
            aria-label="Source kind"
            className="inline-flex shrink-0 rounded-full border border-border bg-background p-0.5"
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
                    "h-7 rounded-full px-3 text-sm transition-colors",
                    pressed
                      ? "bg-accent text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {facetsError ? (
          <p role="alert" className="text-sm text-negative">
            Could not load modules: {facetsError}
          </p>
        ) : null}

        <div role="group" aria-label="Modules" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={filters.module === null}
            onClick={() => onChange({ module: null })}
            className={cn(
              PILL_BASE,
              filters.module === null
                ? "border-accent bg-accent text-accent-foreground"
                : "border-border bg-surface text-foreground hover:border-accent",
            )}
          >
            All modules
          </button>

          {facets === null && facetsError === null ? (
            <span className="inline-flex items-center text-sm text-muted-foreground">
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
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-surface text-foreground hover:border-accent",
                )}
              >
                <span className="min-w-0 break-words">{module.label}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "font-mono text-xs tabular-nums",
                    selected ? "opacity-80" : "text-muted-foreground",
                  )}
                >
                  {module.total_chunks}
                </span>
              </button>
            );
          })}

          {facets !== null && visible.length === 0 ? (
            <span className="inline-flex items-center text-sm text-muted-foreground">
              No modules match “{query.trim()}”.
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
