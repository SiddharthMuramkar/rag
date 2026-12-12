import { memo, type MouseEvent, type ReactNode } from "react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { MarkdownAnswer } from "@/components/widgets";
import { RagSurface } from "@/lib/a2ui/catalog";
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import type { Turn } from "@/lib/a2ui/useRagChat";
import { cn } from "./cn";
import { ErrorBanner } from "./ErrorBanner";
import { PhaseStepper } from "./PhaseStepper";
import { UsageChip } from "./UsageChip";

const COURSE_MATERIAL_SUFFIX = /\s*Answer only from the course material\.?\s*$/i;
const STEP_HEADING_PATTERN = /^(Review\s+)?Step\s+(\d+)\s+of\s+(\d+)\s*:\s*(.+)$/i;

/** Strips prompt-instruction boilerplate before displaying a learner message. */
export function cleanLearnerQuestion(question: string): string {
  const cleaned = question.replace(COURSE_MATERIAL_SUFFIX, "").trim();
  return cleaned || question.trim();
}

/** Splits mechanical `"Step 1 of 4: Title"` strings into a quiet eyebrow + editorial title. */
function parseStepHeading(text: string): { eyebrow: string | null; title: string } {
  const match = STEP_HEADING_PATTERN.exec(text);
  if (!match) return { eyebrow: null, title: text };
  const isReview = Boolean(match[1]);
  const index = match[2];
  const total = match[3];
  const title = match[4]?.trim() || text;
  return {
    eyebrow: isReview ? `Review · Concept ${index} of ${total}` : `Concept ${index} of ${total}`,
    title,
  };
}

type Props = {
  turn: Turn;
  onRetry: (turnId: string) => void;
  selected?: boolean;
  /** Selects this turn's visual on the adjacent stage without jumping mobile panes. */
  onSelectTurn?: (turnId: string) => void;
  /** Explicitly opens this turn's visual (and switches to the Visual pane on mobile). */
  onFocusWidgets?: (turnId: string) => void;
  /** When false (default in 2-pane workspace), visuals render exclusively in the right pane. */
  renderWidgetsInline?: boolean;
  /** The heading's look: a learner message bubble, a calm lesson step divider, or a visual experiment note. */
  tone?: "question" | "step" | "interaction";
  /** Optional 1-line objective hint shown softly under a step transition heading. */
  stepSubtitle?: string | null;
  /** Shown under the answer, e.g. the lesson's key takeaway and unified post-reply action row. */
  footer?: ReactNode;
  /**
   * The answer's text so far, while the tutor writes it (a lesson turn's answer_delta frames).
   */
  liveText?: string;
  /** Optional action placed directly beneath the answer prose. */
  answerAction?: ReactNode;
};

// An answer is parsed (Markdown, KaTeX) once per text so streaming a later turn does not re-parse earlier replies.
const AnswerMarkdown = memo(MarkdownAnswer);

/** One conversation turn in the Left Pane. */
export function TurnView({
  turn,
  onRetry,
  selected = false,
  onSelectTurn,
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
  const stepHeading = tone === "step" ? parseStepHeading(displayQuestion) : null;
  const live = answer === null && liveText !== "";
  const writing = live && (turn.status === "streaming" || turn.status === "resuming");
  const stepperStatus = turn.status === "resuming" ? "streaming" : turn.status;

  function handleArticleClick(event: MouseEvent<HTMLElement>) {
    if (!hasVisual || renderWidgetsInline || !onSelectTurn) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        'a, button, input, textarea, select, label, summary, [role="button"], [role="link"]',
      )
    ) {
      return;
    }
    if (typeof window !== "undefined" && window.getSelection()?.toString()) return;
    onSelectTurn(turn.id);
  }

  return (
    <article
      aria-labelledby={headingId}
      data-turn-status={turn.status}
      data-turn-tone={tone}
      onClick={handleArticleClick}
      className={cn(
        "group/turn flex min-w-0 flex-col gap-3.5 pb-6 last:pb-2",
        tone === "step" && "border-t border-[var(--rule)] pt-5 first:border-t-0 first:pt-0",
      )}
    >
      {/* Clean Messages-style learner bubble, calm editorial step heading, or subtle experiment bubble */}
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
            className="inline-flex max-w-[88%] items-start gap-2 break-words rounded-[18px] rounded-br-[6px] border border-[var(--line)] bg-[var(--raised)] px-3.5 py-2.5 text-[13.5px] font-medium leading-snug text-[var(--ink)] shadow-[0_1px_2px_rgba(24,29,22,0.05)]"
          >
            <SlidersHorizontal
              aria-hidden="true"
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--blue)]"
            />
            <span>{displayQuestion}</span>
          </h2>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            {stepHeading?.eyebrow ? (
              <p className="text-[11.5px] font-medium tracking-[0.01em] text-[var(--muted)]">
                {stepHeading.eyebrow}
              </p>
            ) : (
              <span />
            )}
            {hasVisual && !renderWidgetsInline && onFocusWidgets ? (
              <div className="hidden shrink-0 items-center lg:flex">
                {selected ? (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--blue)] opacity-75 transition-opacity group-hover/turn:opacity-100">
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--blue)]" />
                    On stage
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onFocusWidgets(turn.id)}
                    className="lg-btn-glass min-h-[44px] gap-1 px-2.5 text-[11.5px] font-medium text-[var(--ink-2)] opacity-0 transition-opacity [@media(hover:none)]:opacity-100 [@media(hover:hover)]:hover:text-[var(--ink)] group-hover/turn:opacity-100 focus-visible:opacity-100 @md:min-h-7"
                  >
                    <Sparkles className="h-3 w-3 text-[var(--blue)]" aria-hidden="true" />
                    Show visual
                  </button>
                )}
              </div>
            ) : null}
          </div>
          <h2
            id={headingId}
            className="break-words font-display text-[20px] font-semibold leading-snug tracking-[-0.02em] text-[var(--ink)]"
          >
            {stepHeading?.title ?? displayQuestion}
          </h2>
          {stepSubtitle ? (
            <p className="text-[13px] leading-relaxed text-[var(--muted)]">{stepSubtitle}</p>
          ) : null}
        </div>
      )}

      {/* Hide PhaseStepper once liveText starts streaming to prevent twin pulsing indicators and layout jump */}
      {!live ? <PhaseStepper phase={turn.phase} status={stepperStatus} /> : null}
      {turn.status === "resuming" ? (
        <p role="status" aria-live="polite" className="text-[12.5px] font-medium text-[var(--muted)]">
          Connection interrupted. Reconnecting…
        </p>
      ) : null}

      {turn.error ? (
        <ErrorBanner error={turn.error} onRetry={() => onRetry(turn.id)} />
      ) : null}

      {answer?.refusal ? (
        <p
          role="note"
          className="rounded-[14px] border border-[var(--line)] bg-[var(--raised)] px-4 py-3 text-[14px] leading-relaxed text-[var(--ink)]"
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

      {/* Desktop subtle visual-stage cue for non-step turns with visuals (e.g. Q&A or adapted replies) */}
      {tone !== "step" && hasVisual && !renderWidgetsInline && onFocusWidgets ? (
        <div className="hidden items-center lg:flex">
          {selected ? (
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--blue)] opacity-75 transition-opacity group-hover/turn:opacity-100">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--blue)]" />
              On stage
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onFocusWidgets(turn.id)}
              className="lg-btn-glass min-h-[44px] gap-1.5 px-3 text-[12px] font-medium text-[var(--ink-2)] opacity-70 transition-opacity [@media(hover:none)]:opacity-100 [@media(hover:hover)]:hover:text-[var(--ink)] group-hover/turn:opacity-100 focus-visible:opacity-100 @md:min-h-7 @md:px-2.5 @md:text-[11.5px]"
            >
              <Sparkles className="h-3 w-3 text-[var(--blue)]" aria-hidden="true" />
              Show visual
            </button>
          )}
        </div>
      ) : null}

      {/* Mobile-only visual tab jump */}
      {hasVisual && !renderWidgetsInline && onFocusWidgets ? (
        <div className="flex flex-wrap items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => onFocusWidgets(turn.id)}
            className={cn(
              "min-h-[44px] gap-1.5 px-3.5 text-[13px] font-medium",
              selected
                ? "lg-glass-tint inline-flex cursor-pointer items-center rounded-full"
                : "lg-btn-glass",
            )}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Show visual</span>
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
