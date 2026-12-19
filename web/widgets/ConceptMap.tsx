"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";
import { WidgetFrame } from "@/components/widgets/WidgetFrame";
import type {
  ConceptMapEdge,
  ConceptMapEvent,
  ConceptMapNode,
  ConceptMapSnapshot,
  WidgetComponentProps,
} from "@/generated/widgets";

type StatusFilter = "all" | ConceptMapNode["status"] | "due";

const STATUS_LABELS: Record<ConceptMapNode["status"], string> = {
  solid: "Solid",
  working: "Working",
  introduced: "Introduced",
  frontier: "Frontier",
  locked: "Locked",
};

const STATUS_STYLES: Record<ConceptMapNode["status"], string> = {
  solid: "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]",
  working: "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)]",
  introduced: "border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] text-[var(--fin-debt-ink)]",
  frontier: "border-[var(--accent)] bg-[var(--paper)] text-[var(--accent)]",
  locked: "border-[var(--rule)] bg-[var(--pane)] text-[var(--muted)]",
};

const DECAY_LABELS: Record<ConceptMapNode["decay_status"], string> = {
  unseen: "Not started",
  fresh: "Fresh",
  aging: "Aging — refresh soon",
  due: "Due for refresh",
};

function filterConceptNodes(
  nodes: readonly ConceptMapNode[],
  crossTrackNodeIds: ReadonlySet<string>,
  trackFilter: string,
  statusFilter: StatusFilter,
  crossTrackOnly: boolean,
): ConceptMapNode[] {
  return nodes.filter((node) => {
    if (trackFilter !== "all" && node.track_id !== trackFilter) return false;
    if (statusFilter === "due") {
      if (!node.needs_resurfacing) return false;
    } else if (statusFilter !== "all" && node.status !== statusFilter) {
      return false;
    }
    if (crossTrackOnly && !crossTrackNodeIds.has(node.concept_id)) return false;
    return true;
  });
}

export default function ConceptMap({
  props,
  interactive,
  reportEvents,
  onWidgetEvent,
}: WidgetComponentProps<"ConceptMap">) {
  const [selectedId, setSelectedId] = useState<string>(props.selected_concept_id);
  const [trackFilter, setTrackFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [crossTrackOnly, setCrossTrackOnly] = useState<boolean>(props.highlight_cross_track_only);

  const nodeById = useMemo(
    () => new Map<string, ConceptMapNode>(props.nodes.map((n) => [n.concept_id, n])),
    [props.nodes],
  );

  const activeSelectedId = nodeById.has(selectedId) ? selectedId : props.selected_concept_id;
  const selectedNode = nodeById.get(activeSelectedId) ?? props.nodes[0];

  const crossTrackNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of props.edges) {
      if (edge.cross_track) {
        ids.add(edge.prerequisite_id);
        ids.add(edge.dependent_id);
      }
    }
    return ids;
  }, [props.edges]);

  const crossTrackEdgeCount = useMemo(
    () => props.edges.filter((edge) => edge.cross_track).length,
    [props.edges],
  );

  const visibleNodes = useMemo(
    () => filterConceptNodes(props.nodes, crossTrackNodeIds, trackFilter, statusFilter, crossTrackOnly),
    [props.nodes, crossTrackNodeIds, trackFilter, statusFilter, crossTrackOnly],
  );

  const prereqEdgesByNode = useMemo(() => {
    const map = new Map<string, ConceptMapEdge[]>();
    for (const edge of props.edges) {
      const list = map.get(edge.dependent_id) ?? [];
      list.push(edge);
      map.set(edge.dependent_id, list);
    }
    return map;
  }, [props.edges]);

  const dependentEdgesByNode = useMemo(() => {
    const map = new Map<string, ConceptMapEdge[]>();
    for (const edge of props.edges) {
      const list = map.get(edge.prerequisite_id) ?? [];
      list.push(edge);
      map.set(edge.prerequisite_id, list);
    }
    return map;
  }, [props.edges]);

  const selectedPrereqs = prereqEdgesByNode.get(selectedNode.concept_id) ?? [];
  const selectedDependents = dependentEdgesByNode.get(selectedNode.concept_id) ?? [];
  const selectedPrereqSet = new Set(selectedPrereqs.map((e) => e.prerequisite_id));
  const selectedDependentSet = new Set(selectedDependents.map((e) => e.dependent_id));

  const buildSnapshot = (
    targetNode: ConceptMapNode,
    visibleCount: number,
    nextCrossOnly: boolean,
  ): ConceptMapSnapshot => ({
    selected_concept_id: targetNode.concept_id,
    selected_status: targetNode.status,
    selected_level: targetNode.level,
    needs_resurfacing: targetNode.needs_resurfacing,
    prerequisite_count: (prereqEdgesByNode.get(targetNode.concept_id) ?? []).length,
    dependent_count: (dependentEdgesByNode.get(targetNode.concept_id) ?? []).length,
    visible_node_count: visibleCount,
    cross_track_only: nextCrossOnly,
  });

  const emitEvent = (
    control: ConceptMapEvent["control"],
    oldValue: string | boolean,
    newValue: string | boolean,
    targetNode: ConceptMapNode,
    visibleCount: number,
    nextCrossOnly: boolean,
  ) => {
    if (!interactive || !reportEvents || !onWidgetEvent) return;
    onWidgetEvent({
      control,
      old_value: oldValue,
      new_value: newValue,
      output_snapshot: buildSnapshot(targetNode, visibleCount, nextCrossOnly),
    });
  };

  const handleSelectConcept = (nextId: string) => {
    const target = nodeById.get(nextId);
    if (!target || nextId === activeSelectedId) return;
    const prev = activeSelectedId;
    setSelectedId(nextId);
    emitEvent("select_concept", prev, nextId, target, visibleNodes.length, crossTrackOnly);
  };

  const handleTrackFilter = (nextTrack: string) => {
    if (nextTrack === trackFilter) return;
    const prev = trackFilter;
    const nextVisible = filterConceptNodes(
      props.nodes,
      crossTrackNodeIds,
      nextTrack,
      statusFilter,
      crossTrackOnly,
    );
    setTrackFilter(nextTrack);
    emitEvent("track_filter", prev, nextTrack, selectedNode, nextVisible.length, crossTrackOnly);
  };

  const handleStatusFilter = (nextStatus: StatusFilter) => {
    if (nextStatus === statusFilter) return;
    const prev = statusFilter;
    const nextVisible = filterConceptNodes(
      props.nodes,
      crossTrackNodeIds,
      trackFilter,
      nextStatus,
      crossTrackOnly,
    );
    setStatusFilter(nextStatus);
    emitEvent("status_filter", prev, nextStatus, selectedNode, nextVisible.length, crossTrackOnly);
  };

  const handleToggleCrossTrack = () => {
    const prev = crossTrackOnly;
    const next = !prev;
    const nextVisible = filterConceptNodes(
      props.nodes,
      crossTrackNodeIds,
      trackFilter,
      statusFilter,
      next,
    );
    setCrossTrackOnly(next);
    emitEvent("toggle_cross_track_only", prev, next, selectedNode, nextVisible.length, next);
  };

  const visibleTracks = props.tracks.filter(
    (track) => trackFilter === "all" || track.track_id === trackFilter,
  );

  const statusFilterOptions: Array<{ key: StatusFilter; label: string }> = [
    { key: "all", label: "All" },
    { key: "solid", label: "Solid" },
    { key: "working", label: "Working" },
    { key: "introduced", label: "Introduced" },
    { key: "frontier", label: "Frontier" },
    { key: "due", label: "Due for refresh" },
    { key: "locked", label: "Locked" },
  ];

  return (
    <WidgetFrame
      widgetName="ConceptMap"
      title={props.title}
      explanation={props.explanation}
      contextBadge={`${props.nodes.length} concepts · ${crossTrackEdgeCount} cross-track links`}
      accentColor="var(--fin-structure)"
      interactive={interactive}
    >
      {/* Interactive filter controls */}
      <div className="space-y-2.5 rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Track filter">
            <button
              type="button"
              disabled={!interactive}
              aria-pressed={trackFilter === "all"}
              onClick={() => handleTrackFilter("all")}
              className={`rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] ${
                trackFilter === "all"
                  ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]"
              }`}
            >
              All tracks
            </button>
            {props.tracks.map((track) => (
              <button
                key={track.track_id}
                type="button"
                disabled={!interactive}
                aria-pressed={trackFilter === track.track_id}
                onClick={() => handleTrackFilter(track.track_id)}
                className={`rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] ${
                  trackFilter === track.track_id
                    ? "border-[var(--fill)] bg-[var(--fill)] text-[var(--on-fill)]"
                    : "border-[var(--rule)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--ink)]"
                }`}
              >
                Track {track.number}: <span data-course-content="">{track.title}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!interactive}
            aria-pressed={crossTrackOnly}
            onClick={handleToggleCrossTrack}
            className={`rounded-full border px-3 py-1 font-mono text-[11.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] ${
              crossTrackOnly
                ? "border-[var(--btn-primary-solid)] bg-[var(--btn-primary-solid)] text-white"
                : "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] text-[var(--fin-equity-ink)] hover:border-[var(--fin-equity)]"
            }`}
          >
            {crossTrackOnly ? "Showing cross-track weave only" : "Cross-track weave only"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Mastery status filter">
          {statusFilterOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              disabled={!interactive}
              aria-pressed={statusFilter === opt.key}
              onClick={() => handleStatusFilter(opt.key)}
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] ${
                statusFilter === opt.key
                  ? "border-[var(--btn-primary-solid)] bg-[var(--btn-primary-solid)] text-white"
                  : "border-[var(--rule)] bg-[var(--paper)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
          <span className="ml-auto font-mono text-[11px] text-[var(--muted)]">
            Showing {visibleNodes.length} of {props.nodes.length}
          </span>
        </div>
      </div>

      {/* Main split: Track DAG columns + Selected Concept Inspector */}
      <div className="grid gap-4 @lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* Track DAG columns */}
        <div className="space-y-3">
          {visibleNodes.length === 0 ? (
            <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5 text-[13px] text-[var(--muted)]">
              No concepts match this combination of filters. Reset a filter pill above to inspect the full concept map.
            </div>
          ) : (
            <div className="grid gap-3 @md:grid-cols-2">
              {visibleTracks.map((track) => {
                const trackNodes = visibleNodes.filter((n) => n.track_id === track.track_id);
                if (trackNodes.length === 0) return null;
                return (
                  <div
                    key={track.track_id}
                    className="space-y-2 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-3"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2">
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                        Track {track.number} · <span data-course-content="">{track.title}</span>
                      </p>
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        {trackNodes.length}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {trackNodes.map((node) => {
                        const isSelected = node.concept_id === selectedNode.concept_id;
                        const isPrereq = selectedPrereqSet.has(node.concept_id);
                        const isDependent = selectedDependentSet.has(node.concept_id);
                        return (
                          <button
                            key={node.concept_id}
                            type="button"
                            disabled={!interactive}
                            aria-pressed={isSelected}
                            onClick={() => handleSelectConcept(node.concept_id)}
                            className={`w-full rounded-[11px] border p-2.5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] ${
                              isSelected
                                ? "border-[var(--ink)] bg-[var(--pane)] ring-1 ring-[var(--ink)]"
                                : isPrereq
                                  ? "border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)]/45 hover:border-[var(--fin-equity)]"
                                  : isDependent
                                    ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]/45 hover:border-[var(--fin-cash)]"
                                    : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--ink)]/50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                data-course-content=""
                                className="min-w-0 break-words text-[13px] font-medium leading-[1.3] text-[var(--ink)]"
                              >
                                {renderTextWithAbbrevs(node.name, { interactive: false })}
                              </span>
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${STATUS_STYLES[node.status]}`}
                              >
                                {STATUS_LABELS[node.status]}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-[var(--muted)]">
                              {node.level !== "unseen" ? (
                                <span>{Math.round(node.effective_confidence * 100)}% conf</span>
                              ) : (
                                <span>Unseen</span>
                              )}
                              {node.needs_resurfacing ? (
                                <span className="rounded-full border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] px-1.5 py-0.5 text-[var(--fin-debt-ink)]">
                                  Due for refresh
                                </span>
                              ) : null}
                              {node.is_current ? (
                                <span className="rounded-full border border-[var(--accent)] px-1.5 py-0.5 text-[var(--accent)]">
                                  Current
                                </span>
                              ) : null}
                              {node.is_callback ? (
                                <span className="rounded-full border border-[var(--fin-equity-border)] px-1.5 py-0.5 text-[var(--fin-equity-ink)]">
                                  Callback
                                </span>
                              ) : null}
                              {isPrereq ? (
                                <span className="text-[var(--fin-equity-ink)]">← prerequisite</span>
                              ) : null}
                              {isDependent ? (
                                <span className="text-[var(--fin-cash-ink)]">→ unlocks</span>
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Concept Inspector */}
        <aside
          aria-label="Selected concept details"
          className="space-y-3 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Track {selectedNode.track_number}
              </p>
              <h4 data-course-content="" className="mt-0.5 text-[16px] font-semibold text-[var(--ink)]">
                {renderTextWithAbbrevs(selectedNode.name)}
              </h4>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${STATUS_STYLES[selectedNode.status]}`}
            >
              {STATUS_LABELS[selectedNode.status]}
            </span>
          </div>

          <p data-course-content="" className="text-[13px] leading-[1.55] text-[var(--ink)]">
            {renderTextWithAbbrevs(selectedNode.plain_definition)}
          </p>

          <div className="grid grid-cols-3 gap-2 rounded-[12px] border border-[var(--rule)] bg-[var(--pane)] p-2.5 font-mono text-[11.5px]">
            <div className="min-w-0">
              <span className="block text-[10px] uppercase text-[var(--muted)]">Confidence</span>
              <strong className="text-[var(--ink)]">
                {Math.round(selectedNode.effective_confidence * 100)}%
              </strong>
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] uppercase text-[var(--muted)]">Evidence</span>
              <strong className="text-[var(--ink)]">{selectedNode.evidence_count}</strong>
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] uppercase text-[var(--muted)]">Retention</span>
              <strong className="break-words text-[var(--ink)]">
                {DECAY_LABELS[selectedNode.decay_status]}
              </strong>
            </div>
          </div>

          {/* Consequence & readiness callout (§6.1.3) */}
          {selectedNode.status === "locked" && selectedNode.unmet_prerequisite_ids.length > 0 ? (
            <div className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-3 text-[12.5px] leading-[1.5] text-[var(--fin-risk-ink)]">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                Why this concept is locked
              </p>
              <p className="mt-1">
                Bring{" "}
                <span data-course-content="">
                  {selectedNode.unmet_prerequisite_ids
                    .map((id) => nodeById.get(id)?.name)
                    .filter((name): name is string => Boolean(name))
                    .join(", ") || "the ideas before it"}
                </span>{" "}
                to at least Working before unlocking this concept. Skipping prerequisites creates
                fragile formulas without intuition.
              </p>
            </div>
          ) : selectedNode.needs_resurfacing ? (
            <div className="rounded-[12px] border border-[var(--fin-debt-border)] bg-[var(--fin-debt-bg)] p-3 text-[12.5px] leading-[1.5] text-[var(--fin-debt-ink)]">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                Ready for a gentle refresh
              </p>
              <p className="mt-1">
                It has been a while since you practiced this idea, so effective confidence has
                tapered. Diversified will weave it back into an upcoming lesson or test automatically.
              </p>
            </div>
          ) : selectedNode.level === "working" ? (
            <div className="rounded-[12px] border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] p-3 text-[12.5px] leading-[1.5] text-[var(--fin-equity-ink)]">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em]">
                Demonstrated in lesson — test to certify Solid
              </p>
              <p className="mt-1">
                Working opens the lessons that build on this idea; Solid is earned on a short test,
                without the tutor.
              </p>
            </div>
          ) : null}

          {/* Upstream prerequisites */}
          <div className="space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
              Built on ({selectedPrereqs.length})
            </p>
            {selectedPrereqs.length === 0 ? (
              <p className="text-[12.5px] text-[var(--muted)]">
                Foundation concept — no earlier prerequisites required.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {selectedPrereqs.map((edge) => {
                  const pre = nodeById.get(edge.prerequisite_id);
                  if (!pre) return null;
                  return (
                    <li key={`${edge.prerequisite_id}->${edge.dependent_id}`}>
                      <button
                        type="button"
                        disabled={!interactive}
                        onClick={() => handleSelectConcept(pre.concept_id)}
                        className="w-full rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] p-2 text-left text-[12.5px] transition-colors hover:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span data-course-content="" className="min-w-0 break-words font-medium text-[var(--ink)]">
                            ← {renderTextWithAbbrevs(pre.name, { interactive: false })}
                          </span>
                          <div className="flex items-center gap-1">
                            {edge.cross_track ? (
                              <span className="rounded-full border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fin-equity-ink)]">
                                Cross-track
                              </span>
                            ) : null}
                            <span className="font-mono text-[10.5px] text-[var(--muted)]">
                              {STATUS_LABELS[pre.status]}
                            </span>
                          </div>
                        </div>
                        <p data-course-content="" className="mt-0.5 break-words text-[11.5px] text-[var(--muted)]">
                          {renderTextWithAbbrevs(edge.reason, { interactive: false })}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Downstream dependents */}
          <div className="space-y-1.5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
              Unlocks next ({selectedDependents.length})
            </p>
            {selectedDependents.length === 0 ? (
              <p className="text-[12.5px] text-[var(--muted)]">
                Terminal concept in the current tracks.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {selectedDependents.map((edge) => {
                  const dep = nodeById.get(edge.dependent_id);
                  if (!dep) return null;
                  return (
                    <li key={`${edge.prerequisite_id}->${edge.dependent_id}`}>
                      <button
                        type="button"
                        disabled={!interactive}
                        onClick={() => handleSelectConcept(dep.concept_id)}
                        className="w-full rounded-[10px] border border-[var(--rule)] bg-[var(--pane)] p-2 text-left text-[12.5px] transition-colors hover:border-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span data-course-content="" className="min-w-0 break-words font-medium text-[var(--ink)]">
                            → {renderTextWithAbbrevs(dep.name, { interactive: false })}
                          </span>
                          <div className="flex items-center gap-1">
                            {edge.cross_track ? (
                              <span className="rounded-full border border-[var(--fin-equity-border)] bg-[var(--fin-equity-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--fin-equity-ink)]">
                                Cross-track
                              </span>
                            ) : null}
                            <span className="font-mono text-[10.5px] text-[var(--muted)]">
                              {STATUS_LABELS[dep.status]}
                            </span>
                          </div>
                        </div>
                        <p data-course-content="" className="mt-0.5 break-words text-[11.5px] text-[var(--muted)]">
                          {renderTextWithAbbrevs(edge.reason, { interactive: false })}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selectedNode.introduced_in_session_id ? (
            <div className="border-t border-[var(--rule)] pt-2.5">
              <Link
                href={`/learn/${selectedNode.introduced_in_session_id}`}
                className="inline-flex items-center rounded-full border border-[var(--ink)] px-3 py-1 text-[12px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--fill)] hover:text-[var(--on-fill)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
              >
                Open the lesson →
              </Link>
            </div>
          ) : null}
        </aside>
      </div>
    </WidgetFrame>
  );
}
