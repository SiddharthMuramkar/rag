import { memo, type MouseEvent, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { MarkdownAnswer } from "@/components/widgets";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { Turn } from "@/lib/a2ui/useRagChat";
import { cn } from "./cn";
import { ErrorBanner } from "./ErrorBanner";
import { PhaseStepper } from "./PhaseStepper";
import { UsageChip } from "./UsageChip";

const COURSE_MATERIAL_SUFFIX = /\s*Answer only from the course material\.?\s*$/i;

/** Strips prompt-instruction boilerplate before displaying a learner message. */
export function cleanLearnerQuestion(question: string): string {
  const cleaned = question.replace(COURSE_MATERIAL_SUFFIX, "").trim();
  return cleaned || question.trim();
}

type Props = {
  turn: Turn;
  onRetry: (turnId: string) => void;
  selected?: boolean;
  onFocusWidgets?: (turnId: string) => void;
  /** When false (default in 2-pane workspace), visuals render exclusively in the right pane. */
  renderWidgetsInline?: boolean;
  /** The heading's look: a learner message bubble, a calm lesson step divider, or a visual experiment note. */
  tone?: "question" | "step" | "interaction";
  /** Optional 1-line objective hint shown softly under a step transition heading. */
  stepSubtitle?: string | null;
  /** Shown under the answer, e.g. the lesson's key takeaway and follow-up chips. */
  footer?: ReactNode;
  /**
   * The answer's text so far, while the tutor writes it (a lesson turn's answer_delta frames).
   */
  liveText?: string;
  /** Shown directly under the tutor's text, e.g. the single "I don't understand" button. */
  answerAction?: ReactNode;
};

// An answer is parsed (Markdown, KaTeX) once per text so streaming a later turn does not re-parse earlier replies.
const AnswerMarkdown = memo(MarkdownAnswer);

/** One conversation turn in the Left Pane. */
export function TurnView({
  turn,
  onRetry,
  selected = false,
  onFocusWidgets,
  renderWidgetsInline = false,
  tone = "question",
  stepSubtitle = null,
  footer,
  liveText = "",
  answerAction,
}: Props) {
  const headingId = `turn-${turn.id}-question`;
  const answer = turn.answer;
  const hasVisual = turn.surfaceIds.includes(WIDGETS_SURFACE_ID);
  const displayQuestion = cleanLearnerQuestion(turn.question);
  const live = answer === null && liveText !== "";
  const writing = live && turn.status === "streaming";
  const canFocusTurn = hasVisual && !renderWidgetsInline && Boolean(onFocusWidgets) && !selected;

  function handleArticleClick(event: MouseEvent<HTMLElement>) {
    if (!canFocusTurn || !onFocusWidgets) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("a, button, input, textarea, summary, [role='button']")) return;
    const selection = typeof window !== "undefined" ? window.getSelection()?.toString() : "";
    if (selection) return;
    onFocusWidgets(turn.id);
  }

  return (
    <article
      aria-labelledby={headingId}
      data-turn-status={turn.status}
      data-turn-tone={tone}
      onClick={handleArticleClick}
      className={cn(
        "flex min-w-0 flex-col gap-3.5 pb-6 last:pb-2",
        tone === "step" && "border-t border-[var(--rule)] pt-5 first:border-t-0 first:pt-0",
        canFocusTurn && "cursor-pointer",
      )}
    >
      {/* Clean Messages-style learner bubble, understated step heading, or compact experiment note */}
      {tone === "question" ? (
        <div className="flex justify-end">
          <h2
            id={headingId}
            className="max-w-[85%] break-words rounded-[18px] rounded-br-[6px] bg-[var(--fill)] px-4 py-2.5 text-[14.5px] font-medium leading-relaxed text-[var(--on-fill)] shadow-[0_1px_2px_rgba(24,29,22,0.08)]"
          >
            {displayQuestion}
          </h2>
        </div>
      ) : tone === "interaction" ? (
        <div className="flex justify-end">
          <h2
            id={headingId}
            className="max-w-[88%] break-words rounded-[14px] border border-fin-structure-border bg-fin-structure-bg px-3.5 py-2 text-[13.5px] font-medium leading-snug text-fin-structure-ink"
          >
            {displayQuestion}
          </h2>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id={headingId}
            className="break-words font-display text-[19px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]"
          >
            {displayQuestion}
          </h2>
          {stepSubtitle ? (
            <p className="text-[13px] leading-relaxed text-[var(--muted)]">{stepSubtitle}</p>
          ) : null}
        </div>
      )}

      <PhaseStepper phase={turn.phase} status={turn.status} />

      {turn.error ? (
        <ErrorBanner error={turn.error} onRetry={() => onRetry(turn.id)} />
      ) : null}

      {answer?.refusal ? (
        <p
          role="note"
          className="rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-4 py-3 text-[14px] leading-relaxed text-[var(--ink)]"
        >
          This question isn&apos;t covered in Prof. Damodaran&apos;s course notes. Try asking about
          one of the 7 courses or rephrasing your question.
        </p>
      ) : null}

      {(answer && !answer.refusal) || live ? (
        <section
          aria-label="Answer"
          aria-busy={writing || undefined}
          data-testid={live ? "streaming-answer" : undefined}
          className="min-w-0"
        >
          <AnswerMarkdown text={answer ? answer.text : liveText} />
          {writing ? (
            <span
              aria-hidden="true"
              data-testid="streaming-cursor"
              className="animate-caret mt-1.5 block h-[18px] w-[2px] rounded-full bg-[var(--ink)]"
            />
          ) : null}
        </section>
      ) : null}

      {answerAction}

      {/* Mobile-only visual tab jump + optional ?debug=1 developer telemetry */}
      {hasVisual && !renderWidgetsInline && onFocusWidgets ? (
        <div className="flex flex-wrap items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => onFocusWidgets(turn.id)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors duration-150",
              selected
                ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue)]"
                : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]",
            )}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View visual</span>
          </button>
        </div>
      ) : null}

      {answer ? <UsageChip usage={answer.usage} /> : null}

      {footer}

      {hasVisual && renderWidgetsInline ? (
        <section aria-label="Interactive visual" className="flex min-w-0 flex-col gap-4">
          <RagSurface processor={turn.processor} surfaceId={WIDGETS_SURFACE_ID} />
        </section>
      ) : null}
    </article>
  );
}
