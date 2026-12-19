"use client";

// Right pane: interactive visual stage mirroring PR #57 WidgetStagePane framing.
// - Desktop top-right Maximize / Restore circular orb (.lg-btn-icon)
// - Prerequisite refresher .lg-glass-tint banner when active_remediation is set
// - Mounts all 15 HEAD interactive visuals via WidgetRenderer + saved state hydration
// - Calm empty state when a step has no interactive visual
// - Sticky bottom-right "Sources (N)" .lg-glass-pill opening SourcesSheet

import { BookOpen, Check, Layers, Maximize2, Minimize2, Sparkles } from "lucide-react";
import type { CSSProperties } from "react";
import { EVIDENCE_DRAWER_ID } from "@/components/studio/SourcesSheet";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import type { LessonState } from "@/generated/api";
import type { WidgetEvent, WidgetMount } from "@/generated/domain";
import { cn } from "@/lib/cn";
import { PICTURE } from "@/copy/lesson";
import { hydrateMountWithSavedState } from "./hydrateMount";
import { LiveLessonConceptMap } from "./LiveLessonConceptMap";
import { conceptChipLabel } from "./TutorMessage";

export interface VisualMounts {
  mounts: WidgetMount[];
  beatId: string | null;
  /** Stable key prefix: a new tutor reply (or step) remounts its pictures. */
  keyPrefix: string;
}

/** The mount rule: streamed pre-prose mounts first, then latest non-empty mount on the current step, else step authored pictures (T6). */
export function pickVisualMounts(
  state: LessonState,
  pendingMounts?: readonly WidgetMount[] | null,
): VisualMounts {
  const currentId = state.progress.current_beat_id;
  if (pendingMounts && pendingMounts.length > 0) {
    return {
      mounts: [...pendingMounts],
      beatId: currentId ?? null,
      keyPrefix: `step-${currentId || "pending"}`,
    };
  }
  for (let i = state.turns.length - 1; i >= 0; i -= 1) {
    const turn = state.turns[i];
    if (currentId && turn.beat_id !== currentId) continue;
    if (turn.tutor_turn.mount.length > 0) {
      return {
        mounts: turn.tutor_turn.mount,
        beatId: turn.beat_id,
        keyPrefix: `step-${turn.beat_id}`,
      };
    }
  }
  const beat = state.lesson.beats.find((item) => item.beat_id === currentId);
  if (beat && beat.widgets.length > 0) {
    return { mounts: beat.widgets, beatId: beat.beat_id, keyPrefix: `step-${beat.beat_id}` };
  }
  return { mounts: [], beatId: currentId ?? null, keyPrefix: "empty" };
}

function conceptLabelFromState(state: LessonState, conceptId: string): string {
  const fromCallbacks =
    state.callbacks.find((c) => c.concept_id === conceptId)?.name ??
    state.resurfaced_callbacks.find((c) => c.concept_id === conceptId)?.name;
  return fromCallbacks?.trim() || conceptChipLabel(conceptId);
}

export interface VisualPaneProps {
  state: LessonState;
  /** Pre-prose visual mounts received over SSE before the final turn commits. */
  pendingMounts?: readonly WidgetMount[] | null;
  onEventRecorded: (event: WidgetEvent) => void;
  /** True when the visual pane is expanded to full workspace width on desktop. */
  maximized?: boolean;
  /** Toggles between split view and expanded visual stage on desktop. */
  onToggleMaximize?: () => void;
  /** Number of deduplicated cited course sources across this lesson's turns. */
  citedCount?: number;
  /** True while the SourcesSheet drawer is open. */
  sourcesOpen?: boolean;
  /** Opens the SourcesSheet drawer. */
  onOpenSources?: () => void;
}

const REFRESHER_TINT_STYLE = {
  "--glass-tint": "var(--fin-debt)",
} as CSSProperties;

export function VisualPane({
  state,
  pendingMounts = null,
  onEventRecorded,
  maximized = false,
  onToggleMaximize,
  citedCount = 0,
  sourcesOpen = false,
  onOpenSources,
}: VisualPaneProps) {
  const { mounts, beatId, keyPrefix } = pickVisualMounts(state, pendingMounts);
  const widgetStates = state.progress.widget_states;
  const refresher = state.active_remediation;
  const showMaximize = Boolean(onToggleMaximize) && (mounts.length > 0 || maximized);
  const showSources = citedCount > 0 && Boolean(onOpenSources);

  return (
    <div
      data-testid="visual-pane"
      className="relative flex min-h-[240px] flex-1 flex-col overflow-hidden lg:min-h-0"
    >
      {/* Top stage header bar: Sources pill + desktop Maximize/Restore without overlapping content (S9) */}
      {showSources || showMaximize ? (
        <div
          className={cn(
            "shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--pane)]/90 px-4 py-2 backdrop-blur-sm",
            showSources ? "flex" : "hidden lg:flex",
          )}
        >
          <div>
            {showSources ? (
              <button
                type="button"
                data-testid="sources-trigger"
                aria-controls={EVIDENCE_DRAWER_ID}
                aria-expanded={sourcesOpen}
                onClick={onOpenSources}
                className="lg-glass-pill inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-[12.5px] font-medium text-[var(--ink-2)] transition-colors hover:text-[var(--ink)] motion-reduce:transition-none"
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" aria-hidden="true" />
                <span className="tabular-nums">Sources ({citedCount})</span>
              </button>
            ) : null}
          </div>
          {showMaximize ? (
            <button
              type="button"
              data-testid="stage-maximize-toggle"
              aria-label={maximized ? "Restore split view" : "Expand visual stage"}
              aria-pressed={maximized}
              onClick={onToggleMaximize}
              className="lg-btn-icon hidden h-8 w-8 lg:inline-flex"
            >
              {maximized ? (
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-6 lg:p-7">
        {/* Prerequisite refresher tinted glass banner */}
        {refresher ? (
          <aside
            aria-label="Quick refresher"
            style={REFRESHER_TINT_STYLE}
            className={cn(
              "lg-glass-tint mx-auto w-full rounded-[16px] px-4 py-3.5 text-[var(--ink)]",
              maximized ? "max-w-[920px]" : "max-w-[760px]",
            )}
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--fin-debt-bg)] text-[var(--fin-debt-ink)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-[12px] font-semibold text-[var(--fin-debt-ink)]">
                  Quick refresher
                </p>
                <p className="text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                  {refresher.frontier_concept_id !== refresher.target_concept_id ? (
                    <>
                      Revisiting{" "}
                      <strong data-course-content="" className="font-semibold text-[var(--ink)]">
                        {conceptLabelFromState(state, refresher.frontier_concept_id)}
                      </strong>{" "}
                      so{" "}
                      <strong data-course-content="" className="font-semibold text-[var(--ink)]">
                        {conceptLabelFromState(state, refresher.target_concept_id)}
                      </strong>{" "}
                      clicks cleanly.
                    </>
                  ) : (
                    <>
                      Stepping back for a clearer look at{" "}
                      <strong data-course-content="" className="font-semibold text-[var(--ink)]">
                        {conceptLabelFromState(state, refresher.target_concept_id)}
                      </strong>
                      .
                    </>
                  )}
                </p>
                {refresher.steps.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {refresher.steps.map((step, idx) => (
                      <span
                        key={`${step.concept_id}-${idx}`}
                        data-course-content=""
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium",
                          step.demonstrated
                            ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                            : "border-[var(--rule)] bg-[var(--pane)]/75 text-[var(--ink-2)]",
                        )}
                      >
                        {step.demonstrated ? (
                          <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                        ) : null}
                        <span>{conceptLabelFromState(state, step.concept_id)}</span>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </aside>
        ) : null}

        {mounts.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-10">
            <div className="flex max-w-[340px] flex-col items-center rounded-[18px] border border-[var(--rule)] bg-[var(--raised)]/60 px-6 py-8 text-center">
              <span
                aria-hidden="true"
                className="lg-glass-tile mb-3.5 inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)]"
              >
                <Layers className="h-4 w-4" />
              </span>
              <p
                data-testid="visual-empty"
                className="text-[14.5px] leading-[1.6] text-[var(--muted)]"
              >
                {PICTURE.empty}
              </p>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "mx-auto w-full space-y-5",
              maximized ? "max-w-[960px]" : "max-w-[760px]",
            )}
          >
            {mounts.map((mount, index) =>
              mount.widget === "ConceptMap" ? (
                <LiveLessonConceptMap
                  key={`${keyPrefix}-${mount.widget}-${index}`}
                  mount={mount}
                  widgetStates={widgetStates}
                  sessionId={state.session.session_id}
                  beatId={beatId ?? undefined}
                  onEventRecorded={onEventRecorded}
                />
              ) : (
                <WidgetRenderer
                  key={`${keyPrefix}-${mount.widget}-${index}`}
                  mount={hydrateMountWithSavedState(mount, widgetStates)}
                  sessionId={state.session.session_id}
                  beatId={beatId ?? undefined}
                  onEventRecorded={onEventRecorded}
                />
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
