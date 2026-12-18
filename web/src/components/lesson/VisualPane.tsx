"use client";

// Right pane: the picture for where the learner is now. It shows what the
// latest tutor reply put up; if that reply put nothing up, it shows the
// current step's own pictures. Saved slider/input positions are restored.

import type { LessonState } from "@/generated/api";
import type { WidgetEvent, WidgetMount } from "@/generated/domain";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import { PICTURE } from "@/copy/lesson";
import { hydrateMountWithSavedState } from "./hydrateMount";

export interface VisualMounts {
  mounts: WidgetMount[];
  beatId: string | null;
  /** Stable key prefix: a new tutor reply (or step) remounts its pictures. */
  keyPrefix: string;
}

/** The mount rule: latest tutor turn's mounts, else the current step's authored pictures. */
export function pickVisualMounts(state: LessonState): VisualMounts {
  const latest = state.turns.length > 0 ? state.turns[state.turns.length - 1] : undefined;
  if (latest && latest.tutor_turn.mount.length > 0) {
    return { mounts: latest.tutor_turn.mount, beatId: latest.beat_id, keyPrefix: `turn-${latest.turn_id}` };
  }
  const currentId = state.progress.current_beat_id;
  const beat = state.lesson.beats.find((item) => item.beat_id === currentId);
  if (beat && beat.widgets.length > 0) {
    return { mounts: beat.widgets, beatId: beat.beat_id, keyPrefix: `step-${beat.beat_id}` };
  }
  return { mounts: [], beatId: currentId ?? null, keyPrefix: "empty" };
}

export interface VisualPaneProps {
  state: LessonState;
  onEventRecorded: (event: WidgetEvent) => void;
}

export function VisualPane({ state, onEventRecorded }: VisualPaneProps) {
  const { mounts, beatId, keyPrefix } = pickVisualMounts(state);
  const widgetStates = state.progress.widget_states;

  return (
    <div
      data-testid="visual-pane"
      className="flex min-h-[240px] flex-col gap-4 p-4 sm:p-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:p-8"
    >
      {mounts.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-12">
          <p data-testid="visual-empty" className="max-w-[280px] text-center text-[15px] leading-[1.6] text-[var(--muted)]">
            {PICTURE.empty}
          </p>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-[760px] space-y-5">
          {mounts.map((mount, index) => (
            <WidgetRenderer
              key={`${keyPrefix}-${mount.widget}-${index}`}
              mount={hydrateMountWithSavedState(mount, widgetStates)}
              sessionId={state.session.session_id}
              beatId={beatId ?? undefined}
              onEventRecorded={onEventRecorded}
            />
          ))}
        </div>
      )}
    </div>
  );
}
