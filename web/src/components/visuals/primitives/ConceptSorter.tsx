"use client";

import type { ConceptSorter as ConceptSorterSpec } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { resolveInput } from "../pointer";
import { SERIES_PALETTE } from "../tones";
import type { PrimitiveRenderContext } from "../types";

export interface ConceptSorterProps {
  component: ConceptSorterSpec;
  ctx: PrimitiveRenderContext;
}

export function ConceptSorter({ component, ctx }: ConceptSorterProps) {
  const assignments = component.cards.map((card) => {
    const raw = resolveInput(ctx.dataModel, card.binding);
    const bucket =
      typeof raw === "string" && component.buckets.includes(raw) ? raw : null;
    return { card, bucket };
  });

  const sortedCount = assignments.filter((entry) => entry.bucket !== null).length;

  const handleAssign = (path: string, current: string | null, nextBucket: string) => {
    if (!ctx.interactive) return;
    ctx.onInputChange(path, current === nextBucket ? null : nextBucket);
  };

  return (
    <section
      aria-label="Classification board"
      className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p
          data-course-content="true"
          className="text-[14px] font-medium leading-[1.45] text-[var(--ink)]"
        >
          <PlainText text={component.prompt} />
        </p>
        <span className="shrink-0 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 text-[11.5px] font-medium tabular-nums text-[var(--ink-2)]">
          {sortedCount} of {component.cards.length} sorted
        </span>
      </div>

      <div className="space-y-2.5">
        {assignments.map(({ card, bucket }) => (
          <div
            key={card.card_id}
            className="flex flex-col gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-3 @md:flex-row @md:items-center @md:justify-between"
          >
            <div
              data-course-content="true"
              className="text-[13.5px] font-medium leading-[1.4] text-[var(--ink)]"
            >
              <PlainText text={card.label} />
            </div>

            <div
              role="group"
              aria-label={`Category options for ${card.label}`}
              className="flex flex-wrap items-center gap-1.5"
            >
              {component.buckets.map((bucketName, bIdx) => {
                const isSelected = bucket === bucketName;
                const accent =
                  SERIES_PALETTE[bIdx % SERIES_PALETTE.length] ??
                  "var(--fin-equity)";
                return (
                  <button
                    key={bucketName}
                    type="button"
                    disabled={!ctx.interactive}
                    aria-pressed={isSelected}
                    aria-label={`Assign ${card.label} to ${bucketName}`}
                    onClick={() =>
                      handleAssign(card.binding["@path"], bucket, bucketName)
                    }
                    className="inline-flex min-h-[28px] items-center rounded-full border px-3 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)] disabled:cursor-not-allowed disabled:opacity-55"
                    style={{
                      backgroundColor: isSelected ? accent : "var(--pane)",
                      borderColor: isSelected ? accent : "var(--rule-strong)",
                      color: isSelected ? "#ffffff" : "var(--ink)",
                    }}
                  >
                    <span data-course-content="true">
                      <PlainText text={bucketName} />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-3">
        {component.buckets.map((bucketName, bIdx) => {
          const placed = assignments.filter((entry) => entry.bucket === bucketName);
          const accent =
            SERIES_PALETTE[bIdx % SERIES_PALETTE.length] ?? "var(--fin-equity)";
          return (
            <div
              key={bucketName}
              className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)]/70 p-3 space-y-2"
              style={{ borderTopWidth: "2px", borderTopColor: accent }}
            >
              <div className="flex items-center justify-between gap-2">
                <h5
                  data-course-content="true"
                  className="text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-2)]"
                >
                  <PlainText text={bucketName} />
                </h5>
                <span className="text-[11px] tabular-nums text-[var(--ink-soft)]">
                  {placed.length}
                </span>
              </div>

              {placed.length === 0 ? (
                <p className="text-[12px] text-[var(--ink-soft)]">
                  No items placed yet
                </p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {placed.map(({ card }) => (
                    <li key={card.card_id}>
                      <button
                        type="button"
                        disabled={!ctx.interactive}
                        aria-label={`Remove ${card.label} from ${bucketName}`}
                        onClick={() =>
                          ctx.onInputChange(card.binding["@path"], null)
                        }
                        className="inline-flex min-h-[26px] items-center gap-1 rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5 text-[12px] text-[var(--ink)] transition-colors hover:border-[var(--rule-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span data-course-content="true">
                          <PlainText text={card.label} />
                        </span>
                        {ctx.interactive ? (
                          <span
                            aria-hidden="true"
                            className="text-[11px] text-[var(--ink-soft)]"
                          >
                            ×
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
