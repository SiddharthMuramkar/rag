// Liquid Glass timeline of saved practice lab decisions in Notebook.
// Shows a calm empty state before the first lab call; renders saved Decision Briefs
// using plain company names, LAB_TITLES, labHref, PROGRESS.decision, and falsifier notes
// without raw timestamps, raw identifiers, or gamification.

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
  /** Suppress the section <h2> when rendered inside a <details> disclosure with its own <summary>. */
  hideHeading?: boolean;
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
  hideHeading = false,
  className,
}: DecisionBriefTimelineProps) {
  const items: readonly DecisionBriefRow[] = rows
    ? rows.map(normalizeRow)
    : decisionBriefRows(briefs ?? []);
  const resolvedAnchor = anchorTicker === undefined ? (items[0]?.ticker ?? null) : anchorTicker;

  return (
    <section
      aria-labelledby={hideHeading ? undefined : "progress-briefs-heading"}
      aria-label={hideHeading ? PROGRESS_COPY.briefsHeading : undefined}
      data-testid="progress-decision-briefs"
      className={cn("space-y-3", className)}
    >
      <div className="space-y-1">
        {!hideHeading ? (
          <h2
            id="progress-briefs-heading"
            className="font-display text-[17px] font-semibold text-[var(--ink)]"
          >
            {PROGRESS_COPY.briefsHeading}
          </h2>
        ) : null}
        <p className="text-[14px] text-[var(--ink-2)]">
          {items.length > 0 ? PROGRESS_COPY.briefsIntro : PROGRESS_COPY.briefsEmpty}
          {resolvedAnchor ? (
            <>
              {" "}
              <span className="text-[var(--muted)]">{PROGRESS_COPY.anchorCompanyLabel}</span>{" "}
              <strong data-course-content="" className="font-medium text-[var(--ink-2)]">
                {companyName(resolvedAnchor)}
              </strong>
            </>
          ) : null}
        </p>
      </div>

      {items.length > 0 ? (
        <ol className="space-y-2.5">
          {items.map((row) => (
            <li
              key={row.key}
              data-testid="decision-brief-card"
              className="lg-glass-tile space-y-1.5 rounded-[12px] px-3.5 py-3"
            >
              <p className="text-[12.5px] text-[var(--ink-2)]">
                {classLabel(row.classNumber)}
                {" · "}
                <span data-course-content="">
                  {row.peerCompanyName
                    ? `${row.companyName} ${PROGRESS_COPY.versusLabel} ${row.peerCompanyName}`
                    : row.companyName}
                </span>
                {" · "}
                {row.isBaselineSnapshot
                  ? PROGRESS_COPY.baselineLabel
                  : revisionsLabel(row.revisionCount)}
              </p>
              <h3
                data-course-content=""
                className="font-display text-[15px] font-semibold text-[var(--ink)]"
              >
                <Link
                  href={row.href}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm underline-offset-4 transition-colors hover:text-[var(--blue)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                >
                  <span>{row.labTitle}</span>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[var(--muted)]"
                  />
                </Link>
              </h3>
              <p
                data-course-content=""
                className="text-[14px] leading-snug text-[var(--ink)]"
              >
                {row.decisionSummary}
              </p>
              <p className="text-[13px] text-[var(--ink-2)]">
                {PROGRESS_COPY.verdictLabel}:{" "}
                <span data-course-content="" className="font-semibold text-[var(--ink)]">
                  {row.primaryCall}
                </span>
                {row.secondaryCall ? (
                  <>
                    {" · "}
                    <span data-course-content="" className="font-medium text-[var(--ink)]">
                      {row.secondaryCall}
                    </span>
                  </>
                ) : null}
              </p>
              {row.falsifier.length > 0 ? (
                <p className="text-[13px] leading-snug text-[var(--ink-2)]">
                  {PROGRESS_COPY.falsifierLabel}{" "}
                  <span data-course-content="" className="text-[var(--ink)]">
                    {`“${row.falsifier}”`}
                  </span>
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
