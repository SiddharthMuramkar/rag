"use client";

import Link from "next/link";
import type { AssessmentResultView as AssessmentResultData } from "@/generated/api";

export interface AssessmentResultViewProps {
  result: AssessmentResultData;
  retaking: boolean;
  onRetake: () => void;
}

export function AssessmentResultView({ result, retaking, onRetake }: AssessmentResultViewProps) {
  const gapCount = result.concept_breakdown.filter((c) => c.status === "gap").length;
  const solidCount = result.concept_breakdown.filter((c) => c.status === "solid").length;

  return (
    <div className="space-y-6">
      <section
        aria-label="Certification outcome"
        className={`rounded-[18px] border p-6 space-y-3 ${
          result.passed
            ? "border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)]"
            : "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
        }`}
      >
        <p className="font-mono text-[11.5px] uppercase tracking-[0.1em]">
          {result.passed ? "Session Certified · Solid Mastery" : "Remediation Work Order"}
        </p>
        <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em]">
          {result.passed
            ? `You demonstrated every objective in ${result.session_title}.`
            : `Not yet certified — ${gapCount} concept gap${gapCount === 1 ? "" : "s"} to close before moving on.`}
        </h1>
        <p className="text-[14px] leading-[1.55]">
          {result.passed
            ? `${solidCount} concept${solidCount === 1 ? "" : "s"} promoted to solid from isolated test evidence.`
            : result.failed_critical_objective_ids.length > 0
              ? `Progression is paused because ${result.failed_critical_objective_ids.length} critical objective${result.failed_critical_objective_ids.length === 1 ? "" : "s"} did not clear certification. Follow the targeted beats below — you do not need to redo the whole lesson.`
              : "Review the targeted beats below, then retake with a fresh set of questions."}
        </p>

        {result.passed && result.next_session_id ? (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <span className="font-mono text-[11.5px]">Unlocked next:</span>
            <Link
              href={`/learn/${encodeURIComponent(result.next_session_id)}`}
              className="rounded-full bg-[var(--ink)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--paper)] hover:opacity-90"
            >
              Next lesson: {result.next_session_title ?? result.next_session_id} →
            </Link>
          </div>
        ) : result.unlocked_session_ids.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <span className="font-mono text-[11.5px]">Unlocked next:</span>
            {result.unlocked_session_ids.map((sid) => (
              <Link
                key={sid}
                href={`/learn/${encodeURIComponent(sid)}`}
                className="rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--paper)] hover:opacity-90"
              >
                Start {sid} →
              </Link>
            ))}
          </div>
        ) : null}

        {result.blocked_session_ids.length > 0 ? (
          <p className="font-mono text-[12px] pt-1">
            Held until gaps are closed: {result.blocked_session_ids.join(", ")}
          </p>
        ) : null}
      </section>

      {/* Primary output (§4.3, §8.4): Per-Concept diagnostic breakdown & targeted remediation links */}
      <section aria-labelledby="concept-breakdown-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="concept-breakdown-heading" className="font-display text-[20px] font-semibold">
            Per-concept mastery breakdown
          </h2>
          <span className="font-mono text-[12px] text-[var(--muted)]">
            {solidCount} solid · {gapCount} gap{gapCount === 1 ? "" : "s"}
          </span>
        </div>

        <ul className="space-y-3">
          {result.concept_breakdown.map((entry) => {
            const isSolid = entry.status === "solid";
            return (
              <li
                key={entry.concept_id}
                className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-semibold text-[var(--ink)]">
                    {entry.concept_id}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase ${
                      isSolid
                        ? "border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)]"
                        : "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
                    }`}
                  >
                    {isSolid ? "solid" : "gap"}
                  </span>
                </div>
                <p className="text-[14px] leading-[1.55] text-[var(--ink)]">{entry.summary}</p>
                {!isSolid && entry.remediation_beat_ids.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {entry.remediation_beat_ids.map((beatId) => (
                      <Link
                        key={beatId}
                        href={`/learn/${encodeURIComponent(result.session_id)}?beat=${encodeURIComponent(beatId)}`}
                        className="rounded-full border border-[var(--blue)] px-3 py-1 font-mono text-[11.5px] text-[var(--blue)] hover:bg-[var(--blue)] hover:text-white"
                      >
                        Remediate beat: {beatId} →
                      </Link>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Per-Objective critical gate breakdown */}
      <section aria-labelledby="objectives-heading" className="space-y-3">
        <h2 id="objectives-heading" className="font-display text-[18px] font-semibold">
          Objective certification gates
        </h2>
        <ul className="space-y-2">
          {result.objective_outcomes.map((obj) => (
            <li
              key={obj.objective_id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3.5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11.5px] text-[var(--muted)]">{obj.objective_id}</span>
                  {obj.critical ? (
                    <span className="rounded-full border border-[var(--rule)] px-2 py-0.5 font-mono text-[10.5px] uppercase text-[var(--ink-2)]">
                      Critical
                    </span>
                  ) : null}
                </div>
                <p className="text-[13.5px] text-[var(--ink)]">{obj.statement}</p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                  obj.passed
                    ? "border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)]"
                    : "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
                }`}
              >
                {obj.passed ? "Passed" : obj.critical ? "Blocks progression" : "Needs review"} (
                {obj.items_correct}/{obj.items_total})
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Item-by-item justifications & rubric criteria */}
      <section aria-labelledby="item-feedback-heading" className="space-y-3">
        <h2 id="item-feedback-heading" className="font-display text-[18px] font-semibold">
          Question-by-question feedback
        </h2>
        <ul className="space-y-3">
          {result.item_grades.map((grade, idx) => (
            <li
              key={grade.item_id}
              className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11.5px] text-[var(--muted)]">
                  Q{idx + 1} · {grade.item_id}
                </span>
                <span
                  className={`font-mono text-[11.5px] font-semibold ${
                    grade.correct ? "text-[var(--fin-gain-ink)]" : "text-[var(--fin-risk-ink)]"
                  }`}
                >
                  {grade.correct ? "Correct" : "Missed"}
                </span>
              </div>
              <p className="whitespace-pre-line text-[13.5px] leading-[1.55] text-[var(--ink)]">
                {grade.justification}
              </p>
              {grade.criterion_scores.length > 0 ? (
                <ul className="space-y-1.5 border-t border-[var(--rule)] pt-2">
                  {grade.criterion_scores.map((cs) => (
                    <li key={cs.criterion_id} className="text-[12.5px] text-[var(--ink-2)]">
                      <span className="font-mono font-semibold text-[var(--ink)]">
                        {cs.criterion_id} ({cs.points_awarded}/{cs.max_points}):
                      </span>{" "}
                      {cs.justification}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--rule)] pt-4">
        {result.passed && result.next_session_id ? (
          <Link
            href={`/learn/${encodeURIComponent(result.next_session_id)}`}
            className="rounded-full bg-[var(--ink)] px-5 py-2 text-[13px] font-medium text-[var(--paper)] hover:opacity-90"
          >
            Next lesson: {result.next_session_title ?? result.next_session_id} →
          </Link>
        ) : null}
        <button
          type="button"
          disabled={retaking}
          onClick={onRetake}
          className={
            result.passed && result.next_session_id
              ? "rounded-full border border-[var(--rule)] px-4 py-2 text-[13px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50"
              : "rounded-full bg-[var(--ink)] px-5 py-2 text-[13px] font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50"
          }
        >
          {retaking ? "Preparing fresh test…" : "Retake with fresh questions"}
        </button>
        <Link
          href="/"
          className="rounded-full border border-[var(--rule)] px-4 py-2 text-[13px] text-[var(--ink-2)] hover:text-[var(--ink)]"
        >
          Back to curriculum
        </Link>
      </div>
    </div>
  );
}
