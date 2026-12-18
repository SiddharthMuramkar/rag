// "What you know": every idea, grouped by class, with one plain level word
// (Not started / New / Practising / Mastered). No scores, dates or ids.

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { masteryLabel, type MasteryLevel } from "@/copy/labels";
import { classLabel, PROGRESS_COPY } from "@/copy/progress";
import { cn } from "@/lib/cn";
import type { ClassIdeas, LevelCount } from "./progressModel";

const LEVEL_PILL: Record<MasteryLevel, string> = {
  solid: "bg-[var(--blue)] text-[var(--on-blue)]",
  working: "bg-[var(--blue-wash)] text-[var(--ink)]",
  introduced: "bg-[var(--fill-soft)] text-[var(--ink)]",
  unseen: "border border-[var(--rule)] text-[var(--ink-2)]",
};

function LevelPill({ level }: { level: MasteryLevel }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[14px] font-medium", LEVEL_PILL[level])}>
      {masteryLabel(level)}
    </span>
  );
}

function Totals({ counts }: { counts: readonly LevelCount[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {counts.map(({ level, count }) => (
        <li key={level} className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] px-4 py-3">
          <p className="text-[15px] text-[var(--ink-2)]">{masteryLabel(level)}</p>
          <p className="font-display text-[28px] font-semibold text-[var(--ink)]">{count}</p>
        </li>
      ))}
    </ul>
  );
}

function ClassGroup({ group }: { group: ClassIdeas }) {
  return (
    <details open={group.started} className="group rounded-[16px] border border-[var(--rule)] bg-[var(--paper)]">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-[17px] font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span>{classLabel(group.number)}</span>
          <span aria-hidden="true">·</span>
          <span data-course-content="">{group.title}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="h-5 w-5 shrink-0 text-[var(--muted)] transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ul className="divide-y divide-[var(--rule)] border-t border-[var(--rule)] px-5">
        {group.ideas.map((idea) => (
          <li key={idea.key} className="flex items-center justify-between gap-3 py-3">
            <span data-course-content="" className="text-[16px] text-[var(--ink)]">
              {idea.name}
            </span>
            <LevelPill level={idea.level} />
          </li>
        ))}
      </ul>
    </details>
  );
}

export function WhatYouKnow({
  groups,
  counts,
  started,
}: {
  groups: readonly ClassIdeas[];
  counts: readonly LevelCount[];
  started: boolean;
}) {
  return (
    <section aria-labelledby="progress-know" data-testid="progress-know" className="space-y-4">
      <div className="space-y-1">
        <h2 id="progress-know" className="font-display text-[22px] font-semibold text-[var(--ink)]">
          {PROGRESS_COPY.whatYouKnow}
        </h2>
        <p className="text-[16px] text-[var(--ink-2)]">{PROGRESS_COPY.whatYouKnowIntro}</p>
      </div>
      {started ? (
        <>
          <Totals counts={counts} />
          <div className="space-y-3">
            {groups.map((group) => (
              <ClassGroup key={group.key} group={group} />
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--paper)] p-5">
          <p className="text-[16px] text-[var(--ink-2)]">{PROGRESS_COPY.nothingYet}</p>
          <Link href="/learn" className="lg-btn-primary inline-flex h-11 items-center px-5 text-[16px] font-medium">
            {PROGRESS_COPY.goToLessons}
          </Link>
        </div>
      )}
    </section>
  );
}
