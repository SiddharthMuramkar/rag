"use client";

import type { Beat, RemediationPath } from "@/generated/domain";

export interface BeatRailProps {
  beats: Beat[];
  currentBeatId: string;
  completedBeatIds: string[];
  activeRemediation: RemediationPath | null;
  disabled?: boolean;
  onSelectBeat: (beatId: string) => void;
  onOpenConcept: (conceptId: string) => void;
}

function prettifyConcept(conceptId: string): string {
  return conceptId.replace(/^concept\./, "").replaceAll("_", " ");
}

export function BeatRail({
  beats,
  currentBeatId,
  completedBeatIds,
  activeRemediation,
  disabled = false,
  onSelectBeat,
  onOpenConcept,
}: BeatRailProps) {
  const completed = new Set(completedBeatIds);

  return (
    <aside
      aria-label="Lesson beat progress"
      className="space-y-4 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--muted)]">
          Beat rail
        </p>
        <span className="font-mono text-[11.5px] text-[var(--ink-2)]">
          {completedBeatIds.length}/{beats.length} done
        </span>
      </div>

      <ol className="space-y-1.5">
        {beats.map((beat) => {
          const isCurrent = beat.beat_id === currentBeatId;
          const isDone = completed.has(beat.beat_id);
          return (
            <li key={beat.beat_id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelectBeat(beat.beat_id)}
                className={`flex w-full items-start gap-2.5 rounded-[12px] border px-3 py-2.5 text-left transition ${
                  isCurrent
                    ? "border-[var(--blue)] bg-[var(--blue)]/10 text-[var(--ink)]"
                    : "border-transparent hover:border-[var(--rule)] hover:bg-[var(--paper)] text-[var(--ink-2)]"
                } disabled:opacity-60`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] ${
                    isDone
                      ? "bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)] border border-[var(--fin-gain-border)]"
                      : isCurrent
                        ? "bg-[var(--blue)] text-white"
                        : "border border-[var(--rule)] text-[var(--muted)]"
                  }`}
                >
                  {isDone ? "✓" : beat.order}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-snug">{beat.title}</span>
                  <span className="block font-mono text-[11px] text-[var(--muted)]">
                    {prettifyConcept(beat.concept_id)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {activeRemediation ? (
        <div className="rounded-[12px] border border-[var(--fin-warn-border)] bg-[var(--fin-warn-bg)] p-3">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-warn-ink)]">
            Prerequisite detour
          </p>
          <p className="mt-1 text-[12px] leading-[1.45] text-[var(--ink-2)]">
            Building from your frontier up, one piece at a time, then reassembling.
          </p>
          <ol className="mt-2.5 space-y-1.5">
            {activeRemediation.steps.map((step, idx) => (
              <li key={`${step.concept_id}-${idx}`} className="flex items-center gap-2 text-[12px]">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] ${
                    step.demonstrated
                      ? "bg-[var(--fin-gain-bg)] text-[var(--fin-gain-ink)]"
                      : "border border-[var(--fin-warn-border)] text-[var(--fin-warn-ink)]"
                  }`}
                >
                  {step.demonstrated ? "✓" : idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenConcept(step.concept_id)}
                  className="truncate text-left underline decoration-dotted underline-offset-2 hover:text-[var(--blue)]"
                >
                  {prettifyConcept(step.concept_id)}
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </aside>
  );
}
