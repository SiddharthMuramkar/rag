"use client";

import { useMemo, useState } from "react";
import type {
  ComparisonTable as ComparisonTableSpec,
  SemanticTone,
} from "@/generated/visuals";
import { PlainText } from "../PlainText";
import {
  asFiniteNumber,
  formatVisualValue,
  resolveAnnotation,
  resolveComputed,
  resolveInput,
} from "../pointer";
import { SEMANTIC_TONE_TOKENS } from "../tones";
import type { PrimitiveRenderContext } from "../types";

export interface ComparisonTableProps {
  component: ComparisonTableSpec;
  ctx: PrimitiveRenderContext;
}

const TAGGED_ROWS_PATH = "/inputs/tagged_rows";
const VALID_TONES = new Set<SemanticTone>([
  "neutral",
  "positive",
  "negative",
  "warning",
  "info",
]);

function readTaggedRows(ctx: PrimitiveRenderContext): string[] {
  const raw = resolveInput(ctx.dataModel, { "@path": TAGGED_ROWS_PATH });
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

function parseHighlight(raw: unknown): {
  highlighted: boolean;
  tone: SemanticTone;
  note: string | null;
} {
  if (raw === true) {
    return { highlighted: true, tone: "info", note: null };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { highlighted: false, tone: "neutral", note: null };
    if (VALID_TONES.has(trimmed as SemanticTone)) {
      return { highlighted: true, tone: trimmed as SemanticTone, note: null };
    }
    return { highlighted: true, tone: "info", note: trimmed };
  }
  return { highlighted: false, tone: "neutral", note: null };
}

export function ComparisonTable({ component, ctx }: ComparisonTableProps) {
  const [selectedLinkIdx, setSelectedLinkIdx] = useState<number | null>(null);
  const [hoveredLinkIdx, setHoveredLinkIdx] = useState<number | null>(null);

  const activeLinkIdx = hoveredLinkIdx ?? selectedLinkIdx;
  const activeLink =
    activeLinkIdx !== null ? (component.flow_links[activeLinkIdx] ?? null) : null;

  const rowLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of component.rows) {
      map.set(row.row_id, row.label);
    }
    return map;
  }, [component.rows]);

  const hasTaggableRows = component.rows.some((row) => row.taggable);
  const taggedRows = readTaggedRows(ctx);
  const taggedSet = new Set(taggedRows);

  const toggleRowTag = (rowId: string) => {
    if (!ctx.interactive) return;
    const next = taggedSet.has(rowId)
      ? taggedRows.filter((id) => id !== rowId)
      : [...taggedRows, rowId];
    ctx.onInputChange(TAGGED_ROWS_PATH, next);
  };

  return (
    <section
      aria-label={component.title ?? "Comparison table"}
      className="min-w-0 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] overflow-hidden"
    >
      {(component.title || (hasTaggableRows && taggedRows.length > 0)) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule)] px-4 py-3">
          {component.title ? (
            <h4
              data-course-content="true"
              className="min-w-0 break-words text-[14px] font-medium text-[var(--ink)]"
            >
              <PlainText text={component.title} />
            </h4>
          ) : (
            <span />
          )}

          {hasTaggableRows && taggedRows.length > 0 ? (
            <span
              className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums"
              style={{
                backgroundColor: "var(--fin-equity-bg)",
                borderColor: "var(--fin-equity-border)",
                color: "var(--fin-equity-ink)",
              }}
            >
              {taggedRows.length} marked
            </span>
          ) : null}
        </div>
      ) : null}

      {component.flow_links.length > 0 ? (
        <div
          aria-label="Statement connections"
          className="flex flex-wrap items-center gap-2 border-b border-[var(--rule)] bg-[var(--paper)]/50 px-4 py-2.5"
        >
          {component.flow_links.map((link, idx) => {
            const fromLabel = rowLabelById.get(link.from_row_id) ?? "Source line";
            const toLabel = rowLabelById.get(link.to_row_id) ?? "Connected line";
            const isSelected = selectedLinkIdx === idx;
            const isActive = activeLinkIdx === idx;
            const accessibleLabel = link.label
              ? `${fromLabel} to ${toLabel}: ${link.label}`
              : `${fromLabel} to ${toLabel}`;

            return (
              <button
                key={`${link.from_row_id}-${link.to_row_id}-${idx}`}
                type="button"
                aria-pressed={isSelected}
                aria-label={accessibleLabel}
                onClick={() =>
                  setSelectedLinkIdx((curr) => (curr === idx ? null : idx))
                }
                onMouseEnter={() => setHoveredLinkIdx(idx)}
                onMouseLeave={() => setHoveredLinkIdx(null)}
                onFocus={() => setHoveredLinkIdx(idx)}
                onBlur={() => setHoveredLinkIdx(null)}
                className="inline-flex min-h-[28px] max-w-full flex-wrap items-center gap-1.5 break-words rounded-full border px-2.5 py-1 text-left text-[12px] leading-[1.3] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)]"
                style={{
                  backgroundColor: isActive
                    ? "var(--fin-growth-bg)"
                    : "var(--pane)",
                  borderColor: isActive
                    ? "var(--fin-growth-border)"
                    : "var(--rule)",
                  color: isActive ? "var(--fin-growth-ink)" : "var(--ink)",
                }}
              >
                <span data-course-content="true" className="font-medium">
                  <PlainText text={fromLabel} interactive={false} />
                </span>
                <svg
                  width="14"
                  height="10"
                  viewBox="0 0 14 10"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <line
                    x1="1"
                    y1="5"
                    x2="11"
                    y2="5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <polyline
                    points="8,2 12,5 8,8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span data-course-content="true" className="font-medium">
                  <PlainText text={toLabel} interactive={false} />
                </span>
                {link.label ? (
                  <span
                    data-course-content="true"
                    className="text-[11px] opacity-80"
                  >
                    — <PlainText text={link.label} interactive={false} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--rule)] bg-[var(--paper)]/40">
              {component.columns.map((column, colIdx) => (
                <th
                  key={`${column}-${colIdx}`}
                  scope="col"
                  data-course-content="true"
                  className={`px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)] ${
                    colIdx === 0 ? "text-left" : "text-right"
                  }`}
                >
                  <PlainText text={column} />
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--rule)]">
            {component.rows.map((row) => {
              const rawHighlight = row.highlight
                ? resolveAnnotation(ctx.dataModel, row.highlight)
                : undefined;
              const highlight = parseHighlight(rawHighlight);
              const isTagged = row.taggable && taggedSet.has(row.row_id);

              const flowRole =
                activeLink && activeLink.from_row_id === row.row_id
                  ? "source"
                  : activeLink && activeLink.to_row_id === row.row_id
                    ? "target"
                    : undefined;

              const toneTokens = SEMANTIC_TONE_TOKENS[highlight.tone];

              const rowBg = flowRole
                ? "var(--fin-growth-bg)"
                : isTagged
                  ? "var(--fin-equity-bg)"
                  : highlight.highlighted
                    ? toneTokens.bg
                    : undefined;

              return (
                <tr
                  key={row.row_id}
                  data-highlighted={highlight.highlighted ? "true" : undefined}
                  data-tagged={isTagged ? "true" : undefined}
                  data-flow-active={flowRole}
                  className="transition-colors"
                  style={rowBg ? { backgroundColor: rowBg } : undefined}
                >
                  <th
                    scope="row"
                    className="px-4 py-2.5 align-top font-normal text-[var(--ink)]"
                  >
                    <div className="flex items-start gap-2.5">
                      {row.taggable ? (
                        <button
                          type="button"
                          disabled={!ctx.interactive}
                          aria-pressed={isTagged}
                          aria-label={
                            isTagged
                              ? `Remove mark from ${row.label}`
                              : `Mark ${row.label}`
                          }
                          onClick={() => toggleRowTag(row.row_id)}
                          className="mt-0.5 inline-flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-[6px] border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fin-equity)] disabled:cursor-not-allowed disabled:opacity-50"
                          style={{
                            backgroundColor: isTagged
                              ? "var(--btn-primary-solid)"
                              : "var(--paper)",
                            borderColor: isTagged
                              ? "var(--btn-primary-solid)"
                              : "var(--line-strong)",
                            color: isTagged ? "#ffffff" : "var(--muted)",
                          }}
                        >
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 12 12"
                            aria-hidden="true"
                          >
                            {isTagged ? (
                              <polyline
                                points="2,6.2 4.8,9 10,3.2"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            ) : (
                              <circle
                                cx="6"
                                cy="6"
                                r="2"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.2"
                              />
                            )}
                          </svg>
                        </button>
                      ) : null}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            data-course-content="true"
                            className="break-words font-medium leading-[1.4]"
                          >
                            <PlainText text={row.label} />
                          </span>

                          {flowRole ? (
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: "var(--pane)",
                                color: "var(--fin-growth-ink)",
                              }}
                            >
                              {flowRole === "source" ? "Start" : "Destination"}
                            </span>
                          ) : null}
                        </div>

                        {highlight.note ? (
                          <p
                            data-course-content="true"
                            className="mt-0.5 text-[12px] leading-[1.45]"
                            style={{ color: toneTokens.ink }}
                          >
                            <PlainText text={highlight.note} />
                          </p>
                        ) : null}
                      </div>
                    </div>
                  </th>

                  {row.cells.map((cellBinding, cellIdx) => {
                    const rawVal = resolveComputed(ctx.dataModel, cellBinding);
                    const numeric = asFiniteNumber(rawVal);
                    const formatted = formatVisualValue(rawVal);
                    const isNegative = numeric !== null && numeric < 0;

                    return (
                      <td
                        key={`${row.row_id}-cell-${cellIdx}`}
                        className={`px-4 py-2.5 text-right align-top font-medium tabular-nums ${
                          isNegative
                            ? "text-[var(--fin-risk-ink)]"
                            : "text-[var(--ink)]"
                        }`}
                      >
                        {formatted}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
