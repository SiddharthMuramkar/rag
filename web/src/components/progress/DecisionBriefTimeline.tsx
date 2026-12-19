// Chronological Anchor Company Decision Brief timeline on /progress.
// Shows a calm empty state before Lab 1.1; renders saved Decision Briefs in order
// without raw timestamps, raw ids, or gamification.

import { classLabel, PROGRESS_COPY, revisionsLabel } from "@/copy/progress";
import type { DecisionBriefRow } from "./progressModel";

interface DecisionBriefTimelineProps {
  anchorTicker: string | null;
  rows: readonly DecisionBriefRow[];
}

export function DecisionBriefTimeline({ anchorTicker, rows }: DecisionBriefTimelineProps) {
  return (
    <section
      aria-labelledby="progress-briefs-heading"
      data-testid="progress-decision-briefs"
      className="space-y-4"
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
            {rows.length > 0 ? PROGRESS_COPY.briefsIntro : PROGRESS_COPY.briefsEmpty}
          </p>
        </div>

        {anchorTicker ? (
          <span className="lg-glass-pill inline-flex h-8 items-center gap-1.5 px-3 text-[13px] font-medium text-[var(--ink)]">
            <span className="text-[var(--ink-2)]">{PROGRESS_COPY.anchorCompanyLabel}</span>
            <strong data-course-content="" className="font-mono font-semibold text-[var(--ink)]">
              {anchorTicker}
            </strong>
          </span>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <ol className="space-y-3">
          {rows.map((row) => (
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
                    {row.labTitle}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    data-course-content=""
                    className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[12px] font-medium text-[var(--ink)]"
                  >
                    {row.peerTicker
                      ? `${row.ticker} ${PROGRESS_COPY.versusLabel} ${row.peerTicker}`
                      : row.ticker}
                  </span>
                  {row.isBaselineSnapshot ? (
                    <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]">
                      {PROGRESS_COPY.baselineLabel}
                    </span>
                  ) : (
                    <span className="rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]">
                      {revisionsLabel(row.revisionCount)}
                    </span>
                  )}
                </div>
              </div>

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

              <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)]/70 px-3.5 py-2.5">
                <p className="text-[12px] font-medium text-[var(--ink-2)]">
                  {PROGRESS_COPY.falsifierLabel}
                </p>
                <p data-course-content="" className="mt-1 text-[14.5px] leading-relaxed text-[var(--ink)]">
                  {row.falsifier}
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
