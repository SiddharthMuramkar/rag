"use client";

import { Fragment, useId } from "react";
import type { FlowDiagram as FlowDiagramSpec } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { formatVisualValue, resolveComputed } from "../pointer";
import { SERIES_PALETTE } from "../tones";
import type { PrimitiveRenderContext } from "../types";

export interface FlowDiagramProps {
  component: FlowDiagramSpec;
  ctx: PrimitiveRenderContext;
}

/**
 * Pure React + SVG 2 to 5 node causal diagram connecting business events, statements,
 * or cash-flow drivers with directed arrows and optional /computed/* readouts.
 */
export function FlowDiagram({ component, ctx }: FlowDiagramProps) {
  const markerId = useId();
  const nodeIndex = new Map(component.nodes.map((node, index) => [node.node_id, index]));

  // Detect non-adjacent cross links (e.g. skip-edges or feedback arcs) to draw cleanly in an SVG rail below.
  const adjacentEdgeByFrom = new Map<number, { label: string | null }>();
  const extraEdges: Array<{ fromLabel: string; toLabel: string; label: string | null }> = [];

  for (const edge of component.edges) {
    const fromIdx = nodeIndex.get(edge.from_node_id);
    const toIdx = nodeIndex.get(edge.to_node_id);
    if (fromIdx === undefined || toIdx === undefined) continue;
    if (toIdx === fromIdx + 1 && !adjacentEdgeByFrom.has(fromIdx)) {
      adjacentEdgeByFrom.set(fromIdx, { label: edge.label });
    } else {
      extraEdges.push({
        fromLabel: component.nodes[fromIdx].label,
        toLabel: component.nodes[toIdx].label,
        label: edge.label,
      });
    }
  }

  return (
    <figure
      aria-label="Causal flow diagram"
      data-visual-primitive="FlowDiagram"
      data-visual-id={component.id}
      className="min-w-0 space-y-3 rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] p-4"
    >
      <div className="flex flex-col items-stretch gap-2 @md:flex-row @md:items-center">
        {component.nodes.map((node, index) => {
          const val = node.value ? resolveComputed(ctx.dataModel, node.value) : undefined;
          const accent = SERIES_PALETTE[index % SERIES_PALETTE.length];
          const nextEdge = adjacentEdgeByFrom.get(index);
          const hasNextNode = index < component.nodes.length - 1;

          return (
            <Fragment key={node.node_id}>
              <div
                className="flex min-w-0 flex-1 flex-col justify-between gap-1 rounded-[14px] border border-[var(--line)] bg-[var(--paper)] px-3.5 py-3"
                style={{ borderTopWidth: "3px", borderTopColor: accent }}
              >
                <div
                  data-course-content
                  className="min-w-0 break-words text-[13px] font-semibold leading-[1.35] text-[var(--ink)]"
                >
                  <PlainText text={node.label} />
                </div>
                {node.value ? (
                  <div className="break-all font-mono text-[15px] font-semibold tabular-nums text-[var(--ink-2)]">
                    {formatVisualValue(val)}
                  </div>
                ) : null}
              </div>

              {hasNextNode ? (
                <div className="flex shrink-0 flex-col items-center justify-center gap-0.5 px-1">
                  {nextEdge?.label ? (
                    <span
                      data-course-content
                      className="max-w-[110px] break-words text-center text-[11px] font-medium leading-[1.25] text-[var(--ink-2)]"
                    >
                      <PlainText text={nextEdge.label} />
                    </span>
                  ) : null}
                  <svg
                    viewBox="0 0 36 16"
                    width={36}
                    height={16}
                    aria-hidden="true"
                    className="rotate-90 text-[var(--fin-structure)] @md:rotate-0"
                  >
                    <defs>
                      <marker
                        id={`${markerId}-${index}`}
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto"
                      >
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
                      </marker>
                    </defs>
                    <line
                      x1={2}
                      y1={8}
                      x2={30}
                      y2={8}
                      stroke="currentColor"
                      strokeWidth={2}
                      markerEnd={`url(#${markerId}-${index})`}
                    />
                  </svg>
                </div>
              ) : null}
            </Fragment>
          );
        })}
      </div>

      {extraEdges.length > 0 ? (
        <ul className="flex flex-wrap gap-2 border-t border-[var(--rule)] pt-2.5 text-[12px] text-[var(--ink-2)]">
          {extraEdges.map((edge, idx) => (
            <li
              key={`${edge.fromLabel}-${edge.toLabel}-${idx}`}
              data-course-content
              className="inline-flex max-w-full flex-wrap items-center gap-1.5 break-words rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1"
            >
              <PlainText text={edge.fromLabel} />
              <span aria-hidden="true" className="text-[var(--fin-equity)]">
                →
              </span>
              <PlainText text={edge.toLabel} />
              {edge.label ? (
                <span className="text-[var(--muted)]">
                  (<PlainText text={edge.label} />)
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </figure>
  );
}
