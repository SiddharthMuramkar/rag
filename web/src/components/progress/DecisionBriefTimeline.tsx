// Liquid Glass timeline of saved practice lab decisions on /progress.
// Shows a calm empty state before the first lab call; renders saved Decision Briefs
// using plain company names, LAB_TITLES, labHref, PROGRESS.decision, and falsifier notes
// without raw timestamps, raw identifiers, or gamification.
// Rendered inside a `.lg-glass-card` panel by ProgressDashboard.

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { classLabel, PROGRESS_COPY, revisionsLabel } from "@/copy/glass/progress";
import { PROGRESS } from "@/copy/progress";
import type { DecisionBrief } from "@/generated/domain";
import { cn } from "@/lib/cn";
import { companyName, labHref } from "@/lib/curriculum/practiceLabs";
import type { DecisionBriefRow as AdapterDecisionBriefRow } from "@/lib/glassAdapters";
import { decisionBriefRows, type DecisionBriefRow } from "./progressModel";

export type DecisionBriefTimelineRow = AdapterDecisionBriefRow & {
  href?: string;
  decisionSummary?: string;
};

export interface DecisionBriefTimelineProps {
  /** Pre-shaped decision rows from `progressModel.decisionBriefRows()`. */
  rows?: readonly DecisionBriefTimelineRow[];
  /** Raw `DecisionBrief[]` from `/api/labs/briefs` (used when `rows` is omitted). */
  briefs?: readonly DecisionBrief[];
  /** Optional highlighted company ticker shown in the top-right glass pill. */
  anchorTicker?: string | null;
  className?: string;
}

function normalizeRow(row: DecisionBriefTimelineRow): DecisionBriefRow {
  const company = row.companyName || companyName(row.ticker);
  return {
    ...row,
    companyName: company,
    href: row.href ?? labHref(row.labId, row.ticker),
    decisionSummary:
      row.decisionSummary ?? PROGRESS.decision(company, row.primaryCall, row.secondaryCall),
  };
}

export function DecisionBriefTimeline({
  rows,
  briefs,
  anchorTicker,
  className,
}: DecisionBriefTimelineProps) {
  const items: readonly DecisionBriefRow[] = rows
    ? rows.map(normalizeRow)
    : decisionBriefRows(briefs ?? []);
  const resolvedAnchor = anchorTicker === undefined ? (items[0]?.ticker ?? null) : anchorTicker;

  return (
    <section
      aria-labelledby="progress-briefs-heading"
      data-testid="progress-decision-briefs"
      className={cn("space-y-4", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2
            id="progress-briefs-heading"
            className="font-display text-[22px] font-semibold text-[var(--ink)]"
          >
            {PROGRESS_COPY.briefsHeading}
          </h2>
          <p className="text-[16px] text-[var(--ink-2)]">
            {items.length > 0 ? PROGRESS_COPY.briefsIntro : PROGRESS_COPY.briefsEmpty}
          </p>
        </div>

        {resolvedAnchor ? (
          <span className="lg-glass-pill inline-flex h-8 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]">
            <span className="text-[var(--ink-2)]">{PROGRESS_COPY.anchorCompanyLabel}</span>
            <strong data-course-content="" className="font-semibold text-[var(--ink)]">
              {companyName(resolvedAnchor)}
            </strong>
          </span>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ol className="space-y-3">
          {items.map((row) => (
            <li
              key={row.key}
              data-testid="decision-brief-card"
              className="lg-glass-tile space-y-3 rounded-[16px] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-[13px] font-medium text-[var(--ink-2)]">
                    {classLabel(row.classNumber)}
                  </p>
                  <h3
                    data-course-content=""
                    className="font-display text-[17px] font-semibold text-[var(--ink)]"
                  >
                    <Link
                      href={row.href}
                      className="inline-flex items-center gap-1.5 rounded-sm underline-offset-4 transition-colors hover:text-[var(--blue)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                    >
                      <span>{row.labTitle}</span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-[var(--muted)]"
                      />
                    </Link>
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    data-course-content=""
                    className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink)]"
                  >
                    {row.peerCompanyName
                      ? `${row.companyName} ${PROGRESS_COPY.versusLabel} ${row.peerCompanyName}`
                      : row.companyName}
                  </span>
                  <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]">
                    {row.isBaselineSnapshot
                      ? PROGRESS_COPY.baselineLabel
                      : revisionsLabel(row.revisionCount)}
                  </span>
                </div>
              </div>

              <p
                data-course-content=""
                className="text-[15.5px] leading-relaxed text-[var(--ink)]"
              >
                {row.decisionSummary}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-medium text-[var(--ink-2)]">
                  {PROGRESS_COPY.verdictLabel}:
                </span>
                <span
                  data-course-content=""
                  className="rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--fin-cash-ink)]"
                >
                  {row.primaryCall}
                </span>
                {row.secondaryCall ? (
                  <span
                    data-course-content=""
                    className="rounded-full border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-2.5 py-0.5 text-[13px] font-medium text-[var(--fin-equity-ink)]"
                  >
                    {row.secondaryCall}
                  </span>
                ) : null}
              </div>

              {row.evidencePills.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {row.evidencePills.map((pill) => (
                    <li
                      key={`${row.key}-${pill.label}`}
                      data-course-content=""
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-1 text-[13px]"
                    >
                      <span className="text-[var(--ink-2)]">{pill.label}</span>
                      <strong className="font-mono font-semibold text-[var(--ink)]">
                        {pill.value}
                      </strong>
                    </li>
                  ))}
                </ul>
              ) : null}

              {row.falsifier.length > 0 ? (
                <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)]/70 px-3.5 py-2.5">
                  <p className="text-[12px] font-medium text-[var(--ink-2)]">
                    {PROGRESS_COPY.falsifierLabel}
                  </p>
                  <p
                    data-course-content=""
                    className="mt-1 text-[14.5px] leading-relaxed text-[var(--ink)]"
                  >
                    {`“${row.falsifier}”`}
                  </p>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
