"use client";

import { useState } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import type {
  SorterLineCard,
  StatementSorterEvent,
  WidgetComponentProps,
} from "@/generated/widgets";

export default function StatementSorter({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"StatementSorter">) {
  const [placements, setPlacements] = useState<Record<string, string>>(() => ({
    ...(props.initial_placements ?? {}),
  }));
  const [selectedItemId, setSelectedItemId] = useState<string>(() => {
    const initial = props.initial_placements ?? {};
    const firstPending = props.items.find(
      (item) => initial[item.item_id] !== item.correct_bucket_id,
    );
    return firstPending?.item_id ?? props.items[0]?.item_id ?? "";
  });
  const [lastFeedback, setLastFeedback] = useState<{
    item: SorterLineCard;
    chosenBucketId: string;
    isCorrect: boolean;
  } | null>(null);

  const selectedItem =
    props.items.find((item) => item.item_id === selectedItemId) ?? props.items[0];
  const placedCount = Object.keys(placements).length;
  const correctCount = props.items.filter(
    (item) => placements[item.item_id] === item.correct_bucket_id,
  ).length;

  const emitEvent = (
    control: StatementSorterEvent["control"],
    oldValue: string | null,
    newValue: string,
    snapshot: StatementSorterEvent["output_snapshot"],
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: snapshot,
    });
  };

  const handlePlaceInBucket = (bucketId: string) => {
    if (!interactive || !selectedItem) return;
    const prev = placements[selectedItem.item_id] ?? null;
    const nextPlacements = { ...placements, [selectedItem.item_id]: bucketId };
    setPlacements(nextPlacements);

    const isCorrect = bucketId === selectedItem.correct_bucket_id;
    setLastFeedback({ item: selectedItem, chosenBucketId: bucketId, isCorrect });

    const nextPlaced = Object.keys(nextPlacements).length;
    const nextCorrect = props.items.filter(
      (item) => nextPlacements[item.item_id] === item.correct_bucket_id,
    ).length;

    emitEvent("place_item", prev, `${selectedItem.item_id}:${bucketId}`, {
      item_id: selectedItem.item_id,
      chosen_bucket_id: bucketId,
      is_correct: isCorrect,
      correct_count: nextCorrect,
      placed_count: nextPlaced,
      total_count: props.items.length,
    });

    if (isCorrect) {
      const nextUnplaced = props.items.find(
        (item) => nextPlacements[item.item_id] !== item.correct_bucket_id,
      );
      if (nextUnplaced) {
        setSelectedItemId(nextUnplaced.item_id);
      }
    }
  };

  const handleReset = () => {
    if (!interactive) return;
    setPlacements({});
    setLastFeedback(null);
    const firstId = props.items[0]?.item_id ?? "";
    setSelectedItemId(firstId);
    emitEvent("reset", `${placedCount}/${props.items.length}`, "reset", {
      item_id: firstId,
      chosen_bucket_id: null,
      is_correct: false,
      correct_count: 0,
      placed_count: 0,
      total_count: props.items.length,
    });
  };

  return (
    <WidgetFrame
      widgetName="StatementSorter"
      title={props.title}
      explanation={props.explanation}
      contextBadge="Real SEC Filings · Line-Item Classification"
      accentColor="var(--fin-structure)"
      interactive={interactive}
    >
      {/* Progress strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] px-3.5 py-2.5 text-[12.5px]">
        <span className="font-mono text-[var(--ink)]">
          Placed cleanly:{" "}
          <strong>
            {correctCount} / {props.items.length}
          </strong>
        </span>
        <button
          type="button"
          disabled={!interactive || placedCount === 0}
          onClick={handleReset}
          className="rounded-full border border-[var(--line)] bg-[var(--paper)] px-3 py-1 font-mono text-[11px] font-medium text-[var(--ink-2)] transition hover:border-[var(--line-strong)] disabled:opacity-45"
        >
          Reset board
        </button>
      </div>

      {/* Line item chips to pick */}
      <div className="space-y-2">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
          1. Pick a filing line item
        </p>
        <div className="grid gap-2 @sm:grid-cols-2">
          {props.items.map((item) => {
            const assigned = placements[item.item_id];
            const isCorrect = assigned === item.correct_bucket_id;
            const isSelected = selectedItem?.item_id === item.item_id;
            return (
              <button
                key={item.item_id}
                type="button"
                disabled={!interactive}
                aria-pressed={isSelected}
                onClick={() => setSelectedItemId(item.item_id)}
                className={`rounded-[12px] border px-3 py-2.5 text-left transition ${
                  isSelected
                    ? "border-[var(--fin-structure)] bg-[var(--pane)] ring-1 ring-[var(--fin-structure)]"
                    : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--line-strong)]"
                } disabled:cursor-not-allowed`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {renderTextWithAbbrevs(item.label)}
                  </span>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-[var(--ink-2)]">
                    {item.amount_label}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-[var(--muted)]">
                  <span>{renderTextWithAbbrevs(item.company_context)}</span>
                  {assigned ? (
                    <span
                      className={`font-mono font-semibold ${
                        isCorrect ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]"
                      }`}
                    >
                      {isCorrect ? "Sorted" : "Try again"}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Statement buckets */}
      <div className="space-y-2">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.07em] text-[var(--muted)]">
          2. Place{" "}
          <span className="text-[var(--ink)]">
            {selectedItem ? selectedItem.label : "selected item"}
          </span>{" "}
          into its statement section
        </p>
        <div className="grid gap-2.5 @sm:grid-cols-2 @lg:grid-cols-3">
          {props.buckets.map((bucket) => {
            const placedHere = props.items.filter(
              (item) => placements[item.item_id] === bucket.bucket_id,
            );
            return (
              <button
                key={bucket.bucket_id}
                type="button"
                disabled={!interactive || !selectedItem}
                onClick={() => handlePlaceInBucket(bucket.bucket_id)}
                className="flex flex-col justify-between rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3 text-left transition hover:border-[var(--fin-structure)] hover:bg-[var(--pane)] disabled:cursor-not-allowed disabled:opacity-70"
              >
                <div>
                  <p className="font-mono text-[11.5px] font-semibold text-[var(--ink)]">
                    {renderTextWithAbbrevs(bucket.label)}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-[1.45] text-[var(--muted)]">
                    {renderTextWithAbbrevs(bucket.short_hint)}
                  </p>
                </div>
                {placedHere.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1 border-t border-[var(--rule)] pt-2">
                    {placedHere.map((card) => {
                      const ok = card.correct_bucket_id === bucket.bucket_id;
                      return (
                        <span
                          key={card.item_id}
                          className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-medium ${
                            ok
                              ? "bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                              : "bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
                          }`}
                        >
                          {card.label}
                        </span>
                      );
                    })}
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reasoning & trap callout */}
      {lastFeedback ? (
        <div
          className={`rounded-[12px] border p-3.5 text-[13px] leading-[1.55] text-[var(--ink)] ${
            lastFeedback.isCorrect
              ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]"
              : "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)]"
          }`}
        >
          <p
            className={`font-mono text-[11px] font-semibold uppercase tracking-[0.08em] ${
              lastFeedback.isCorrect ? "text-[var(--fin-cash-ink)]" : "text-[var(--fin-risk-ink)]"
            }`}
          >
            {lastFeedback.isCorrect
              ? `Correct placement · ${lastFeedback.item.label}`
              : `Not quite · ${lastFeedback.item.label} belongs elsewhere`}
          </p>
          {lastFeedback.isCorrect ? (
            <>
              <p className="mt-1">{renderTextWithAbbrevs(lastFeedback.item.why_here)}</p>
              <p className="mt-1.5 text-[12px] text-[var(--ink-2)]">
                <strong>Mistake avoided:</strong>{" "}
                {renderTextWithAbbrevs(lastFeedback.item.common_trap)}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1">
                Try another section — ask whether this item measures profit over a period, a
                snapshot of what the company owns or owes, or cash actually moving in or out.
              </p>
              <p className="mt-1.5 text-[12px] text-[var(--ink-2)]">
                <strong>Common mistake:</strong>{" "}
                {renderTextWithAbbrevs(lastFeedback.item.common_trap)}
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-3.5 text-[12.5px] text-[var(--ink-2)]">
          Select any line item above and click the statement bucket where it belongs to see why and
          what breaks if you misclassify it.
        </div>
      )}
    </WidgetFrame>
  );
}
