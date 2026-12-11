import { useId, useState } from "react";
import { HandHelping, Lightbulb, MessageCircleQuestion } from "lucide-react";
import type { ConceptQuizCardProps, QuizOption } from "@/lib/a2ui/schemas";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  Chip,
  cn,
  SafeLink,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";

type Props = ConceptQuizCardProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.ConceptQuizCard;

/** A nudge that never gives the answer away: think from the topic, rule options out. */
export function patientHint(topicLabel: string): string {
  const topic = topicLabel.trim();
  return topic
    ? `Start from what ${topic} says in the lesson. Rule out any option that contradicts it, then compare the ones left.`
    : "Start from the lesson's main idea. Rule out any option that contradicts it, then compare the ones left.";
}

/** The report of a checked answer: which option, and whether it matches the course answer. */
export function quizReport(
  question: string,
  topicLabel: string,
  chosen: QuizOption,
  answer: QuizOption,
): InteractionReport {
  const nailed = chosen.id === answer.id;
  const summary = nailed
    ? `You answered "${question}" with ${chosen.label} (${chosen.text}) and got it right.`
    : `You answered "${question}" with ${chosen.label} (${chosen.text}), but the course answer is ${answer.label} (${answer.text}).`;
  return {
    widget: "ConceptQuizCard",
    interactionType: "quiz_answer",
    summary,
    inputs: { selectedOptionId: chosen.id, ...(topicLabel.trim() ? { topic: topicLabel.trim() } : {}) },
    outputs: { result: nailed ? "right" : "missed", answerOptionId: answer.id },
  };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function ConceptQuizCard({
  question,
  topicLabel,
  difficulty,
  options,
  correctOptionId,
  explanation,
  sourceChunkId,
  sourceUrl,
  onAction,
}: Props) {
  const idBase = useId();
  const [selected, setSelected] = useState<string | null>(null);
  const [explanationOpen, setExplanationOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);

  const correctOption = options.find((option) => option.id === correctOptionId);
  // Without a matching answer key there is nothing to grade: options show, but cannot be chosen.
  const gradable = correctOption !== undefined;
  const locked = selected !== null;
  const isCorrect = locked && selected === correctOptionId;
  const explanationId = `${idBase}-explanation`;
  const topicBlank = topicLabel.trim() === "";

  const hintId = `${idBase}-hint`;
  const chosenOption = options.find((option) => option.id === selected);
  const report =
    chosenOption && correctOption ? quizReport(question, topicLabel, chosenOption, correctOption) : null;
  const interaction = useWidgetInteraction(report, onAction);

  const choose = (optionId: string) => {
    if (!gradable || locked) return;
    setSelected(optionId);
    // Inside a lesson the check goes straight to the tutor, so it can respond to a hit or a miss.
    const option = options.find((item) => item.id === optionId);
    if (option) interaction.share(quizReport(question, topicLabel, option, correctOption));
  };

  return (
    <WidgetCard
      name="ConceptQuizCard"
      accent={GUIDE.accent}
      categoryLabel={GUIDE.categoryLabel}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      heading={
        <h3
          id={`${idBase}-question`}
          className="break-words font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]"
        >
          {question}
        </h3>
      }
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="accent" className="font-medium">
          {topicLabel}
        </Chip>
        <Chip className="uppercase tracking-[0.06em]" title="Difficulty">
          {capitalize(difficulty)}
        </Chip>
      </div>

      <div role="group" aria-labelledby={`${idBase}-question`} className="flex flex-col gap-2">
        {options.map((option) => {
          const isSelected = selected === option.id;
          const isAnswer = option.id === correctOptionId;
          return (
            <button
              key={option.id}
              type="button"
              disabled={locked || !gradable}
              aria-pressed={isSelected}
              onClick={() => choose(option.id)}
              data-correct={locked && isAnswer ? "true" : undefined}
              className={cn(
                "flex w-full items-start gap-3 rounded-[8px] border bg-[var(--paper)] px-3.5 py-2.5 text-left text-[14px] text-[var(--ink)] transition-colors duration-[140ms]",
                !locked && "hover:border-fin-equity hover:bg-fin-equity-bg",
                locked && "cursor-default",
                locked && isAnswer && ACCENT_CLASS.cash.pill,
                locked && isSelected && !isAnswer && ACCENT_CLASS.risk.pill,
                !(locked && (isAnswer || isSelected)) && "border-[var(--line)]",
              )}
            >
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border border-current/25 font-mono text-[11px] font-semibold tabular-nums">
                {option.label}
              </span>
              <span className="min-w-0 break-words leading-relaxed">{option.text}</span>
            </button>
          );
        })}
      </div>

      {!gradable ? (
        <p role="status" aria-live="polite" className="text-[13.5px] text-[var(--muted)]">
          Answer key unavailable for this question, so the options are not graded.
        </p>
      ) : locked ? (
        <div
          role="status"
          aria-live="polite"
          data-feedback={isCorrect ? "correct" : "missed"}
          className={cn(
            "flex flex-col gap-1 rounded-[8px] border px-3.5 py-2.5 text-[13.5px]",
            isCorrect ? ACCENT_CLASS.cash.soft : ACCENT_CLASS.risk.soft,
          )}
        >
          {isCorrect ? (
            <p className={cn("font-semibold", ACCENT_CLASS.cash.text)}>Correct.</p>
          ) : (
            <>
              <p className={cn("font-semibold", ACCENT_CLASS.risk.text)}>Incorrect.</p>
              <p className="text-[var(--ink)]">
                Correct answer: <span className="font-semibold">{correctOption.label}.</span>{" "}
                {correctOption.text}
              </p>
            </>
          )}
        </div>
      ) : null}

      {interaction.canShare ? <WidgetInteractionBar interaction={interaction} accent="equity" /> : null}

      <div className="flex flex-wrap items-center gap-2">
        {!locked && gradable ? (
          <button
            type="button"
            aria-expanded={hintOpen}
            aria-controls={hintOpen ? hintId : undefined}
            onClick={() => setHintOpen((open) => !open)}
            className={buttonClass("secondary", "h-8 py-1 text-[13px]")}
          >
            <HandHelping aria-hidden className="size-3.5" />
            {hintOpen ? "Hide hint" : "Show patient hint"}
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={explanationOpen}
          aria-controls={explanationOpen ? explanationId : undefined}
          onClick={() => setExplanationOpen((open) => !open)}
          className={buttonClass("secondary", "h-8 py-1 text-[13px]")}
        >
          <Lightbulb aria-hidden className="size-3.5" />
          {explanationOpen ? "Hide explanation" : "Show explanation"}
        </button>
        <button
          type="button"
          disabled={topicBlank}
          onClick={() =>
            onAction?.("explain_quiz_item", {
              chunkId: sourceChunkId,
              question,
              topicLabel,
            })
          }
          className={buttonClass("primary", "h-8 py-1 text-[13px]")}
        >
          <MessageCircleQuestion aria-hidden className="size-3.5" />
          Explain Further
        </button>
      </div>

      {hintOpen && !locked && gradable ? (
        <p
          id={hintId}
          className={cn("rounded-[8px] border px-3.5 py-2.5 text-[13.5px] leading-relaxed", ACCENT_CLASS.debt.pill)}
        >
          {patientHint(topicLabel)}
        </p>
      ) : null}

      {explanationOpen ? (
        <p
          id={explanationId}
          className="rounded-r-[8px] border-l-2 border-fin-equity bg-fin-equity-bg px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
        >
          {explanation || "No explanation in the course material for this item."}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-3">
        {sourceUrl ? <SafeLink href={sourceUrl}>Source</SafeLink> : <span />}
        <span className="font-mono text-[11px] text-[var(--muted)]" title="Chunk id">
          {sourceChunkId}
        </span>
      </div>
    </WidgetCard>
  );
}
