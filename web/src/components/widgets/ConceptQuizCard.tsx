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
        <Chip className="uppercase tracking-wide" title="Difficulty">
          {capitalize(difficulty)}
        </Chip>
      </div>

      <h3 id={`${idBase}-question`} className="break-words font-serif text-lg leading-snug text-foreground">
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
                "flex w-full items-start gap-3 rounded-md border bg-background px-3 py-2 text-left text-sm text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                !locked && "hover:bg-surface-muted",
                locked && "cursor-default",
                locked && isAnswer && "border-positive text-positive",
                locked && isSelected && !isAnswer && "border-negative text-negative",
                !(locked && (isAnswer || isSelected)) && "border-border",
              )}
            >
              <span className="mt-px font-mono text-xs font-semibold tabular-nums">{option.label}</span>
              <span className="min-w-0 break-words leading-relaxed">{option.text}</span>
            </button>
          );
        })}
      </div>

      {!gradable ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Answer key unavailable for this question, so the options are not graded.
        </p>
      ) : locked ? (
        <div role="status" aria-live="polite" className="flex flex-col gap-1 text-sm">
          {isCorrect ? (
            <p className="font-medium text-positive">Correct.</p>
          ) : (
            <>
              <p className="font-medium text-negative">Incorrect.</p>
              <p className="text-foreground">
                Correct answer: <span className="font-medium">{correctOption.label}.</span>{" "}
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
          className={buttonClass("secondary", "h-8 py-1")}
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
          className={buttonClass("primary", "h-8 py-1")}
        >
          <MessageCircleQuestion aria-hidden className="size-3.5" />
          Explain Further
        </button>
      </div>

      {explanationOpen ? (
        <p id={explanationId} className="border-l-2 border-brass pl-3 text-sm leading-relaxed text-foreground">
          {explanation || "No explanation in the course material for this item."}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        {sourceUrl ? <SafeLink href={sourceUrl}>Source</SafeLink> : <span />}
        <span className="font-mono text-xs text-muted-foreground" title="Chunk id">
          {sourceChunkId}
        </span>
      </div>
    </WidgetCard>
  );
}
