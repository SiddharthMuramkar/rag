// Live Concept Map summary card on /progress linking directly to /map.
// Plain counts only — never dates, percentages, or gamification.

import Link from "next/link";
import { ArrowRight, Network } from "lucide-react";
import { PROGRESS_COPY } from "@/copy/progress";
import { MAP_HREF } from "@/lib/curriculum/courseCatalog";
import type { ConceptMapSummaryData } from "./progressModel";

export function ConceptMapSummary({ summary }: { summary: ConceptMapSummaryData }) {
  const stats = [
    { label: PROGRESS_COPY.conceptMapStats.totalIdeas, value: summary.totalIdeas },
    { label: PROGRESS_COPY.conceptMapStats.mastered, value: summary.mastered },
    { label: PROGRESS_COPY.conceptMapStats.practicing, value: summary.practicing },
    { label: PROGRESS_COPY.conceptMapStats.refresh, value: summary.refreshCount },
  ];

  return (
    <section
      aria-labelledby="progress-concept-map-heading"
      data-testid="progress-concept-map-summary"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Network aria-hidden="true" className="size-4 text-[var(--blue)]" />
            <h2
              id="progress-concept-map-heading"
              className="font-display text-[22px] font-semibold text-[var(--ink)]"
            >
              {PROGRESS_COPY.conceptMapHeading}
            </h2>
          </div>
          <p className="text-[16px] text-[var(--ink-2)]">{PROGRESS_COPY.conceptMapIntro}</p>
        </div>

        <Link
          href={MAP_HREF}
          className="lg-btn-glass inline-flex h-10 shrink-0 items-center gap-2 px-4 text-[14.5px] font-medium text-[var(--ink)]"
        >
          <span>{PROGRESS_COPY.openConceptMap}</span>
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="lg-glass-tile rounded-[14px] px-4 py-3">
            <dt className="text-[13px] font-medium text-[var(--ink-2)]">{stat.label}</dt>
            <dd className="mt-1 font-display text-[22px] font-semibold tabular-nums text-[var(--ink)]">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
