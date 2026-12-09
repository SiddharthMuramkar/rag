import { MarkdownAnswer } from "@/components/widgets";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { Turn } from "@/lib/a2ui/useRagChat";
import { ErrorBanner } from "./ErrorBanner";
import { PhaseStepper } from "./PhaseStepper";
import { UsageChip } from "./UsageChip";

/** One question and its streamed answer: phases, error, grounded answer, usage and widgets. */
export function TurnView({
  turn,
  onRetry,
}: {
  turn: Turn;
  onRetry: (turnId: string) => void;
}) {
  const headingId = `turn-${turn.id}-question`;
  const answer = turn.answer;
  const showWidgets = turn.surfaceIds.includes(WIDGETS_SURFACE_ID);

  return (
    <article
      aria-labelledby={headingId}
      data-turn-status={turn.status}
      className="flex min-w-0 flex-col gap-4 border-b border-border pb-10 last:border-b-0"
    >
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Question
        </p>
        <h2
          id={headingId}
          className="break-words font-serif text-2xl leading-tight tracking-tight text-foreground"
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
          className="rounded-md border border-border bg-surface-muted px-4 py-3 text-sm leading-relaxed text-foreground"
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

      {answer ? <UsageChip usage={answer.usage} /> : null}

      {turn.sources ? (
        <p className="text-xs text-muted-foreground">
          {turn.sources.used_indices.length} of {turn.sources.chunks.length} excerpts used for this
          answer. Open the evidence drawer to inspect them.
        </p>
      ) : null}

      {showWidgets ? (
        <section aria-label="Interactive widgets" className="flex min-w-0 flex-col gap-4">
          <RagSurface processor={turn.processor} surfaceId={WIDGETS_SURFACE_ID} />
        </section>
      ) : null}
    </article>
  );
}
