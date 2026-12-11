import { memo, type ReactNode } from "react";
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
  /** The label above the heading: "Question", a lesson step marker, or a widget experiment. */
  eyebrow?: string;
  /** The heading's look: a learner question, a lesson step marker, or a widget interaction chip. */
  tone?: "question" | "step" | "interaction";
  /** Shown under the answer, e.g. the lesson's key takeaway and follow-up chips. */
  footer?: ReactNode;
  /**
   * The answer's text so far, while the tutor writes it (a lesson turn's answer_delta frames). Shown, with a
   * typing cursor, until `turn.answer` arrives and takes its place.
   */
  liveText?: string;
  /** Shown directly under the tutor's text, e.g. the lesson's "I don't understand" button. */
  answerAction?: ReactNode;
};

// An answer is parsed (Markdown, KaTeX) once per text: a thread redraws many times a second while a later turn
// streams, and the answers above it have not changed.
const AnswerMarkdown = memo(MarkdownAnswer);

/** One question and its streamed tutor answer in the Left Pane. */
export function TurnView({
  turn,
  onRetry,
  selected = false,
  onFocusWidgets,
  onFocusSources,
  renderWidgetsInline = false,
  eyebrow = "Question",
  tone = "question",
  footer,
  liveText = "",
  answerAction,
}: Props) {
  const headingId = `turn-${turn.id}-question`;
  const answer = turn.answer;
  const hasWidgets = turn.surfaceIds.includes(WIDGETS_SURFACE_ID);
  // The text being written. A turn that failed before its answer keeps what it received, without the cursor.
  const live = answer === null && liveText !== "";
  const writing = live && turn.status === "streaming";

  return (
    <article
      aria-labelledby={headingId}
      data-turn-status={turn.status}
      data-turn-tone={tone}
      className={cn(
        "flex min-w-0 flex-col gap-4 border-b border-[var(--rule)] pb-7 last:border-b-0",
      )}
    >
      {/* Question Header */}
      <div
        className={cn(
          "flex min-w-0 flex-col gap-1 rounded-[8px] border px-3.5 py-3 transition-colors",
          tone === "step"
            ? "border-fin-equity-border border-l-[3px] border-l-fin-equity bg-fin-equity-bg"
            : tone === "interaction"
              ? "border-fin-structure-border border-l-[3px] border-l-fin-structure bg-fin-structure-bg"
              : selected
                ? "border-[var(--line)] bg-[var(--wash)]"
                : "border-[var(--rule)] bg-[var(--wash)]/60",
        )}
      >
        <p
          className={cn(
            "font-mono text-[10.5px] font-medium uppercase tracking-[0.08em]",
            tone === "step"
              ? "text-fin-equity-ink"
              : tone === "interaction"
                ? "text-fin-structure-ink"
                : "text-[var(--muted)]",
          )}
        >
          {eyebrow}
        </p>
        <h2
          id={headingId}
          className={cn(
            "break-words font-display font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]",
            tone === "interaction" ? "text-[15.5px]" : "text-[20px]",
          )}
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

      {/*
        One element for the text being written and for the finished answer, so the final Markdown takes over the
        same nodes: nothing is drawn twice and the text does not move. The live text is no live region (a screen
        reader would read every piece); the PhaseStepper above announces the turn's progress and its end.
      */}
      {(answer && !answer.refusal) || live ? (
        <section
          aria-label="Answer"
          aria-busy={writing || undefined}
          data-testid={live ? "streaming-answer" : undefined}
          className="min-w-0"
        >
          <AnswerMarkdown text={answer ? answer.text : liveText} />
          {writing ? (
            // Decorative. `animate-caret` (globals.css) blinks; under prefers-reduced-motion the global rule ends
            // every animation at once, which leaves the cursor still and visible.
            <span
              aria-hidden="true"
              data-testid="streaming-cursor"
              className="animate-caret mt-1.5 block h-[18px] w-[2px] rounded-full bg-[var(--ink)]"
            />
          ) : null}
        </section>
      ) : null}

      {answerAction}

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

      {footer}

      {hasWidgets && renderWidgetsInline ? (
        <section aria-label="Interactive widgets" className="flex min-w-0 flex-col gap-4">
          <RagSurface processor={turn.processor} surfaceId={WIDGETS_SURFACE_ID} />
        </section>
      ) : null}
    </article>
  );
}
