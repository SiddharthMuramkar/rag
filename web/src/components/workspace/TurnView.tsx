import { BookOpen, Sparkles } from "lucide-react";
import { MarkdownAnswer } from "@/components/widgets";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { Turn } from "@/lib/a2ui/useRagChat";
import { cn } from "./cn";
import { ErrorBanner } from "./ErrorBanner";
import { PhaseStepper } from "./PhaseStepper";
import { UsageChip } from "./UsageChip";

type Props = {
  turn: Turn;
  onRetry: (turnId: string) => void;
  selected?: boolean;
  onFocusWidgets?: (turnId: string) => void;
  onFocusSources?: (turnId: string) => void;
  /** When false (default in 2-pane studio), widgets render exclusively in the right pane. */
  renderWidgetsInline?: boolean;
};

/** One question and its streamed tutor answer in the Left Pane. */
export function TurnView({
  turn,
  onRetry,
  selected = false,
  onFocusWidgets,
  onFocusSources,
  renderWidgetsInline = false,
}: Props) {
  const headingId = `turn-${turn.id}-question`;
  const answer = turn.answer;
  const hasWidgets = turn.surfaceIds.includes(WIDGETS_SURFACE_ID);

  return (
    <article
      aria-labelledby={headingId}
      data-turn-status={turn.status}
      className={cn(
        "flex min-w-0 flex-col gap-4 border-b border-[var(--rule)] pb-7 last:border-b-0",
      )}
    >
      {/* Question Header */}
      <div
        className={cn(
          "flex min-w-0 flex-col gap-1 rounded-[8px] border px-3.5 py-3 transition-colors",
          selected
            ? "border-[var(--line)] bg-[var(--wash)]"
            : "border-[var(--rule)] bg-[var(--wash)]/60",
        )}
      >
        <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
          Question
        </p>
        <h2
          id={headingId}
          className="break-words font-display text-[20px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]"
        >
          {turn.question}
        </h2>
      </div>

      <PhaseStepper phase={turn.phase} status={turn.status} />

      {turn.error ? (
        <ErrorBanner error={turn.error} onRetry={() => onRetry(turn.id)} />
      ) : null}

      {answer?.refusal ? (
        <p
          role="note"
          className="rounded-[8px] border border-[var(--line)] bg-[var(--wash)] px-4 py-3 text-[14px] leading-relaxed text-[var(--ink)]"
        >
          The course material does not answer this question. Try a module or source filter, or
          rephrase the question.
        </p>
      ) : null}

      {answer && !answer.refusal ? (
        <section aria-label="Answer" className="min-w-0">
          <MarkdownAnswer text={answer.text} />
        </section>
      ) : null}

      {/* Turn Meta Footer: Usage + Cross-Pane Stage Triggers */}
      {answer || hasWidgets || turn.sources ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {answer ? <UsageChip usage={answer.usage} /> : null}

          {hasWidgets && !renderWidgetsInline && onFocusWidgets ? (
            <button
              type="button"
              onClick={() => onFocusWidgets(turn.id)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-[7px] border px-2.5 font-mono text-[11.5px] font-medium transition-colors duration-[140ms]",
                selected
                  ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue)]"
                  : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]",
              )}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>View widgets →</span>
            </button>
          ) : null}

          {turn.sources && onFocusSources ? (
            <button
              type="button"
              onClick={() => onFocusSources(turn.id)}
              className="inline-flex h-7 items-center gap-1.5 rounded-[7px] border border-[var(--line)] bg-[var(--paper)] px-2.5 font-mono text-[11.5px] text-[var(--ink-2)] transition-colors duration-[140ms] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              <span>
                {turn.sources.used_indices.length}/{turn.sources.chunks.length} sources →
              </span>
            </button>
          ) : turn.sources ? (
            <p className="font-mono text-[11.5px] text-[var(--muted)]">
              {turn.sources.used_indices.length} of {turn.sources.chunks.length} excerpts used
            </p>
          ) : null}
        </div>
      ) : null}

      {hasWidgets && renderWidgetsInline ? (
        <section aria-label="Interactive widgets" className="flex min-w-0 flex-col gap-4">
          <RagSurface processor={turn.processor} surfaceId={WIDGETS_SURFACE_ID} />
        </section>
      ) : null}
    </article>
  );
}
