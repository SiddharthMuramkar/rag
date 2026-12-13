"use client";

import { useId, useState } from "react";
import { Check, CircleCheck, CircleX, Eye, HandHelping, RotateCcw } from "lucide-react";
import type { ClassifySortActivityProps } from "@/lib/a2ui/schemas";
import {
  useWidgetInteraction,
  WidgetInteractionBar,
  type InteractionReport,
} from "@/components/studio/WidgetInteractionBar";
import { WIDGET_GUIDES } from "./guides";
import {
  ACCENT_CLASS,
  buttonClass,
  cn,
  WidgetCard,
  WidgetHeading,
  type WidgetActionHandler,
} from "./shared";

type Props = ClassifySortActivityProps & { onAction?: WidgetActionHandler };

const GUIDE = WIDGET_GUIDES.ClassifySortActivity;

/**
 * Accessible keyboard & tap bucket-sorting activity. Learners sort everyday business
 * transactions or statement lines into buckets, receive line-by-line explanations, and can
 * ask for a hint or "Show me the answer" (recorded for future spaced return).
 */
export function ClassifySortActivity({
  title,
  prompt,
  hint,
  buckets,
  items,
  sourceChunkIds = [],
  onAction,
}: Props) {
  const idBase = useId();
  const [placements, setPlacements] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [lastReport, setLastReport] = useState<InteractionReport | null>(null);

  const interaction = useWidgetInteraction(lastReport, onAction);

  const allPlaced = items.length > 0 && items.every((item) => Boolean(placements[item.id]));
  const correctCount = items.filter((item) => placements[item.id] === item.correctBucketId).length;
  const allCorrect = items.length > 0 && correctCount === items.length;

  function assign(itemId: string, bucketId: string) {
    if (revealed) return;
    setPlacements((prev) => ({ ...prev, [itemId]: bucketId }));
    if (checked) setChecked(false);
  }

  function handleCheck() {
    if (!allPlaced) return;
    setChecked(true);
    const wrongItems = items.filter((item) => placements[item.id] !== item.correctBucketId);
    const score = items.length > 0 ? correctCount / items.length : 0;
    const firstMisconception = wrongItems.find((item) => item.misconceptionTag)?.misconceptionTag;
    const summary =
      wrongItems.length === 0
        ? `Sorted all ${items.length} items in "${title}" into the right buckets.`
        : `Sorted ${correctCount} of ${items.length} items right in "${title}"; missed ${wrongItems.map((w) => w.label).join(", ")}.`;

    const report: InteractionReport = {
      widget: "ClassifySortActivity",
      interactionType: "classify_submit",
      summary,
      inputs: {
        ...Object.fromEntries(items.map((it) => [it.id, placements[it.id] ?? ""])),
        ...(wrongItems.length > 0 ? { wrong_items: wrongItems.map((w) => w.id).join(",") } : {}),
        ...(firstMisconception ? { misconception_tag: firstMisconception } : {}),
      },
      outputs: {
        is_correct: wrongItems.length === 0 ? 1 : 0,
        score: Math.round(score * 100) / 100,
      },
    };
    setLastReport(report);
    interaction.share(report);
  }

  function handleReveal() {
    const answerMap = Object.fromEntries(items.map((item) => [item.id, item.correctBucketId]));
    setPlacements(answerMap);
    setRevealed(true);
    setChecked(true);
    const report: InteractionReport = {
      widget: "ClassifySortActivity",
      interactionType: "reveal_answer",
      summary: `Asked to see the sorted answers for "${title}".`,
      inputs: { concept_id: items[0]?.id ?? title },
      outputs: { revealed: 1 },
    };
    setLastReport(report);
    interaction.share(report);
  }

  function handleReset() {
    setPlacements({});
    setChecked(false);
    setRevealed(false);
    setLastReport(null);
  }

  const hintId = `${idBase}-hint`;

  return (
    <WidgetCard
      name="ClassifySortActivity"
      accent={GUIDE.accent}
      howToRead={GUIDE.howToRead}
      experimentPrompt={GUIDE.experimentPrompt}
      chunkId={sourceChunkIds[0]}
      heading={<WidgetHeading title={title} subtitle={prompt} accent={GUIDE.accent} compact />}
    >
      {buckets.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {buckets.map((bucket) => (
            <div
              key={bucket.id}
              className="rounded-[12px] border border-[var(--rule)] bg-[var(--wash)] px-3 py-2"
            >
              <p className="text-[12.5px] font-semibold text-[var(--ink)]">{bucket.label}</p>
              {bucket.description ? (
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--muted)]">
                  {bucket.description}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5">
        {items.map((item) => {
          const picked = placements[item.id] ?? "";
          const isRight = checked && picked === item.correctBucketId;
          const isWrong = checked && picked !== "" && picked !== item.correctBucketId;
          return (
            <div
              key={item.id}
              data-item-id={item.id}
              className={cn(
                "flex flex-col gap-2 rounded-[14px] border px-3.5 py-2.5 transition-colors",
                isRight
                  ? ACCENT_CLASS.cash.soft
                  : isWrong
                    ? ACCENT_CLASS.risk.soft
                    : "border-[var(--rule)] bg-[var(--paper)]",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-[var(--ink)]">{item.label}</p>
                  {item.detail ? (
                    <p className="mt-0.5 text-[12px] text-[var(--muted)]">{item.detail}</p>
                  ) : null}
                </div>
                {isRight ? (
                  <CircleCheck aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.cash.text)} />
                ) : isWrong ? (
                  <CircleX aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", ACCENT_CLASS.risk.text)} />
                ) : null}
              </div>

              <div role="group" aria-label={`Sort ${item.label}`} className="flex flex-wrap gap-1.5">
                {buckets.map((bucket) => {
                  const selected = picked === bucket.id;
                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      disabled={revealed}
                      aria-pressed={selected}
                      onClick={() => assign(item.id, bucket.id)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors",
                        selected
                          ? ACCENT_CLASS.structure.pill
                          : "border-[var(--line)] bg-[var(--wash)] text-[var(--ink-2)] hover:text-[var(--ink)]",
                      )}
                    >
                      {bucket.label}
                    </button>
                  );
                })}
              </div>

              {checked ? (
                <p className="text-[12.5px] leading-relaxed text-[var(--ink-2)]">
                  {!isRight ? (
                    <span className="font-semibold text-[var(--ink)]">
                      Correct bucket:{" "}
                      {buckets.find((b) => b.id === item.correctBucketId)?.label ?? item.correctBucketId}.{" "}
                    </span>
                  ) : null}
                  {item.explanation}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {checked ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "rounded-[12px] border px-3.5 py-2.5 text-[13.5px] font-medium",
            allCorrect ? ACCENT_CLASS.cash.soft : ACCENT_CLASS.debt.soft,
          )}
        >
          {allCorrect
            ? `All ${items.length} sorted accurately.`
            : `${correctCount} of ${items.length} right — review the notes above and adjust any highlighted items.`}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {!revealed ? (
          <button
            type="button"
            disabled={!allPlaced}
            onClick={handleCheck}
            className={buttonClass("primary", "h-8 px-3 text-[12.5px]")}
          >
            <Check aria-hidden="true" className="size-3.5" />
            Check answers
          </button>
        ) : null}

        {Object.keys(placements).length > 0 && !revealed ? (
          <button
            type="button"
            onClick={handleReset}
            className={buttonClass("ghost", "h-8 px-2.5 text-[12.5px]")}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            Reset
          </button>
        ) : null}

        {hint ? (
          <button
            type="button"
            aria-expanded={hintOpen}
            aria-controls={hintOpen ? hintId : undefined}
            onClick={() => setHintOpen((o) => !o)}
            className={buttonClass("ghost", "h-8 px-2.5 text-[12.5px]")}
          >
            <HandHelping aria-hidden="true" className="size-3.5" />
            {hintOpen ? "Hide hint" : "Hint"}
          </button>
        ) : null}

        {!revealed ? (
          <button
            type="button"
            onClick={handleReveal}
            className={buttonClass("secondary", "h-8 px-2.5 text-[12.5px]")}
          >
            <Eye aria-hidden="true" className="size-3.5" />
            Show me the answer
          </button>
        ) : null}
      </div>

      {hintOpen && hint ? (
        <p
          id={hintId}
          className={cn(
            "rounded-[12px] border px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]",
            ACCENT_CLASS.debt.soft,
          )}
        >
          {hint}
        </p>
      ) : null}

      <WidgetInteractionBar interaction={interaction} accent={GUIDE.accent} />
    </WidgetCard>
  );
}
