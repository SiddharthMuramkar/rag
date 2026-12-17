import { useId, useState } from "react";
import { CircleCheck, CircleX, Eye, HandHelping, Lightbulb, MessageCircleQuestion } from "lucide-react";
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
  safeHref,
  SafeLink,
  WidgetCard,
  WidgetHeading,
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

export function ConceptQuizCard({
  question,
  topicLabel,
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
  const trimmedTopic = topicLabel.trim();
  const topicBlank = trimmedTopic === "";
  const hasSourceLink = safeHref(sourceUrl) !== undefined;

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

  const reveal = () => {
    if (!gradable || locked) return;
    setSelected(correctOptionId);
    setExplanationOpen(true);
    interaction.share({
      widget: "ConceptQuizCard",
      interactionType: "reveal_answer",
      summary: `Asked to see the answer for "${question}".`,
      inputs: { concept_id: trimmedTopic || question.slice(0, 60) },
      outputs: { revealed: 1 },
    });
  };

  return (
    <WidgetCard
      name="ConceptQuizCard"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      chunkId={sourceChunkId}
      heading={
        <WidgetHeading
          id={`${idBase}-question`}
          title={question}
          accent={GUIDE.accent}
          compact
          eyebrow={
            !topicBlank ? (
              <Chip tone="accent" className="font-medium">
                {trimmedTopic}
              </Chip>
            ) : undefined
          }
        />
      }
    >
      <div role="group" aria-labelledby={`${idBase}-question`} className="flex flex-col gap-2">
        {options.map((option) => {
          const isSelected = selected === option.id;
          const isAnswer = option.id === correctOptionId;
          const showCorrect = locked && isAnswer;
          const showMissed = locked && isSelected && !isAnswer;
          return (
            <button
              key={option.id}
              type="button"
              disabled={locked || !gradable}
              aria-pressed={isSelected}
              onClick={() => choose(option.id)}
              data-correct={showCorrect ? "true" : undefined}
              className={cn(
                "fin-option-card flex w-full items-start gap-3 px-3.5 py-2.5 text-left text-[14px] text-[var(--ink)]",
                showCorrect && "fin-option-card-correct",
                showCorrect && ACCENT_CLASS.cash.soft,
                showMissed && "fin-option-card-wrong",
                showMissed && ACCENT_CLASS.risk.soft,
              )}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] border font-mono text-[11px] font-semibold tabular-nums",
                  showCorrect
                    ? ACCENT_CLASS.cash.pill
                    : showMissed
                      ? ACCENT_CLASS.risk.pill
                      : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink)]",
                )}
              >
                {option.label}
              </span>
              <span className="min-w-0 flex-1 break-words leading-relaxed text-[var(--ink)]">
                {option.text}
              </span>
              {showCorrect ? (
                <CircleCheck aria-hidden className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.cash.text)} />
              ) : null}
              {showMissed ? (
                <CircleX aria-hidden className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
              ) : null}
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
            "flex flex-col gap-1 rounded-[12px] border px-3.5 py-2.5 text-[13.5px]",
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
            onClick={reveal}
            className={buttonClass("secondary", "h-8 px-2.5 py-1 text-[12.5px]")}
          >
            <Eye aria-hidden className="size-3.5" />
            Show me the answer
          </button>
        ) : null}
        {!locked && gradable && !topicBlank ? (
          <button
            type="button"
            aria-expanded={hintOpen}
            aria-controls={hintOpen ? hintId : undefined}
            onClick={() => setHintOpen((open) => !open)}
            className={buttonClass("ghost", "h-8 px-2.5 py-1 text-[12.5px]")}
          >
            <HandHelping aria-hidden className="size-3.5" />
            {hintOpen ? "Hide hint" : "Hint"}
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={explanationOpen}
          aria-controls={explanationOpen ? explanationId : undefined}
          onClick={() => setExplanationOpen((open) => !open)}
          className={buttonClass(locked ? "secondary" : "ghost", "h-8 px-2.5 py-1 text-[12.5px]")}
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
          className={buttonClass(locked ? "primary" : "secondary", "h-8 py-1 text-[12.5px]")}
        >
          <MessageCircleQuestion aria-hidden className="size-3.5" />
          Explain further
        </button>
      </div>

      {hintOpen && !locked && gradable && !topicBlank ? (
        <p
          id={hintId}
          className={cn(
            "rounded-[12px] border px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink)]",
            ACCENT_CLASS.debt.soft,
          )}
        >
          {patientHint(topicLabel)}
        </p>
      ) : null}

      {explanationOpen ? (
        <p
          id={explanationId}
          className="rounded-[12px] border border-fin-equity-border bg-fin-equity-bg px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
        >
          {explanation || "No explanation in the course material for this item."}
        </p>
      ) : null}

      {hasSourceLink ? (
        <div className="border-t border-[var(--rule)] pt-2.5 text-[12px] text-[var(--muted)]">
          <SafeLink href={sourceUrl}>Source</SafeLink>
        </div>
      ) : null}
    </WidgetCard>
  );
}
