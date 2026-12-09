import { useId, useState } from "react";
import { Lightbulb, MessageCircleQuestion } from "lucide-react";
import type { ConceptQuizCardProps } from "@/lib/a2ui/schemas";
import {
  buttonClass,
  Chip,
  cn,
  SafeLink,
  WidgetCard,
  type WidgetActionHandler,
} from "./shared";

type Props = ConceptQuizCardProps & { onAction?: WidgetActionHandler };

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

  const correctOption = options.find((option) => option.id === correctOptionId);
  // Without a matching answer key there is nothing to grade: options show, but cannot be chosen.
  const gradable = correctOption !== undefined;
  const locked = selected !== null;
  const isCorrect = locked && selected === correctOptionId;
  const explanationId = `${idBase}-explanation`;
  const topicBlank = topicLabel.trim() === "";

  const choose = (optionId: string) => {
    if (!gradable || locked) return;
    setSelected(optionId);
  };

  return (
    <WidgetCard name="ConceptQuizCard" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="accent" className="font-medium">
          {topicLabel}
        </Chip>
        <Chip className="uppercase tracking-[0.06em]" title="Difficulty">
          {capitalize(difficulty)}
        </Chip>
      </div>

      <h3
        id={`${idBase}-question`}
        className="break-words font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-[var(--ink)]"
      >
        {question}
      </h3>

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
                !locked && "hover:border-[var(--ink)] hover:bg-[var(--wash)]",
                locked && "cursor-default",
                locked &&
                  isAnswer &&
                  "border-[var(--positive)] bg-[var(--positive)]/10 text-[var(--positive)]",
                locked &&
                  isSelected &&
                  !isAnswer &&
                  "border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)]",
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
          className="flex flex-col gap-1 rounded-[8px] border border-[var(--rule)] bg-[var(--wash)] px-3.5 py-2.5 text-[13.5px]"
        >
          {isCorrect ? (
            <p className="font-semibold text-[var(--positive)]">Correct.</p>
          ) : (
            <>
              <p className="font-semibold text-[var(--danger)]">Incorrect.</p>
              <p className="text-[var(--ink)]">
                Correct answer: <span className="font-semibold">{correctOption.label}.</span>{" "}
                {correctOption.text}
              </p>
            </>
          )}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={explanationOpen}
          aria-controls={explanationId}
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

      {explanationOpen ? (
        <p
          id={explanationId}
          className="rounded-r-[8px] border-l-2 border-[var(--blue)] bg-[var(--blue-wash)] px-3.5 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]"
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
