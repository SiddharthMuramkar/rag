// Pure helpers for v2_ladder Abstraction Ladder navigation, deep-link resolution,
// 7-frame SSE visual updates, and forward-compatible turn payloads.
// Keeps v1_beats LessonTurnRequest payloads strictly limited to v1 keys (extra="forbid").

import {
  applyVisualEnvelope,
  createInitialSurfaceState,
  snapshotToSurfaceState,
  surfaceStateToSnapshot,
} from "@/components/visuals";
import type { LessonState, LessonTurnRequest } from "@/generated/api";
import type { Beat, LadderRung, RungNumber, WidgetMount } from "@/generated/domain";
import {
  validateVisualEnvelope,
  validateVisualSurfaceSnapshot,
  type DataModelEntry,
  type VisualEnvelope,
  type VisualSurfaceSnapshot,
} from "@/generated/visuals";
import type { TurnVisualContext } from "./visualState";

export type LadderCommand = NonNullable<LessonTurnRequest["ladder_command"]>;

export interface LessonTurnVisualContextPayload {
  surface_id: string;
  send_data_model: true;
  changed_inputs: DataModelEntry[];
}

export interface V2LessonTurnRequest extends Omit<LessonTurnRequest, "visual_context" | "concept_id"> {
  concept_id?: string | null;
  visual_context?: LessonTurnVisualContextPayload | null;
}

export interface V2LessonTurnPayload extends Omit<LessonTurnRequest, "visual_context" | "concept_id"> {
  /** Optional concept focus on Review-with-Tutor jump_beat deep links. */
  concept_id?: string | null;
  /** Visual surface change context sent on v2 turns and explicit visual actions. */
  visual_context?: TurnVisualContext | null;
}

export interface PendingVisualState {
  visualMounts: WidgetMount[];
  visualSurface: VisualSurfaceSnapshot | null;
  visualEnvelopes: VisualEnvelope[];
}

export function isV2Ladder(state: LessonState | null | undefined): boolean {
  return Boolean(
    state &&
      state.lesson.pedagogy_version === "v2_ladder" &&
      state.lesson.rungs.length > 0,
  );
}

export function sortedRungs(rungs: readonly LadderRung[]): LadderRung[] {
  return [...rungs].sort((a, b) => a.rung - b.rung);
}

export function rungBeatId(rung: RungNumber): string {
  return `rung_${rung}`;
}

export function parseRungParam(raw: string | null | undefined): RungNumber | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === "1") return 1;
  if (trimmed === "2") return 2;
  if (trimmed === "3") return 3;
  return null;
}

export function parseRungFromBeatId(beatId: string | null | undefined): RungNumber | null {
  if (!beatId) return null;
  const trimmed = beatId.trim();
  const match = /(?:^|\.)rung[_.-]?([123])$/i.exec(trimmed);
  if (!match?.[1]) return null;
  return parseRungParam(match[1]);
}

export function isRungCompleted(
  rung: RungNumber,
  completedBeatIds: Iterable<string>,
): boolean {
  for (const id of completedBeatIds) {
    if (id === rungBeatId(rung) || parseRungFromBeatId(id) === rung) {
      return true;
    }
  }
  return false;
}

export function activeRungNumber(state: LessonState): RungNumber {
  const ordered = sortedRungs(state.lesson.rungs);
  const raw = state.progress.active_rung;
  const direct = ordered.find((item) => item.rung === raw);
  if (direct) return direct.rung;
  const fromBeat = parseRungFromBeatId(state.progress.current_beat_id);
  if (fromBeat && ordered.some((item) => item.rung === fromBeat)) return fromBeat;
  return ordered[0]?.rung ?? 1;
}

export function finalRungNumber(state: LessonState): RungNumber {
  const ordered = sortedRungs(state.lesson.rungs);
  return ordered[ordered.length - 1]?.rung ?? 3;
}

export function isOnFinalRung(state: LessonState): boolean {
  const ordered = sortedRungs(state.lesson.rungs);
  if (ordered.length === 0) return false;
  return activeRungNumber(state) >= ordered[ordered.length - 1]!.rung;
}

export function completedRungCount(state: LessonState): number {
  const ordered = sortedRungs(state.lesson.rungs);
  if (ordered.length === 0) return 0;
  if (state.session_completed) return ordered.length;
  const active = activeRungNumber(state);
  return ordered.filter(
    (item) => item.rung < active || isRungCompleted(item.rung, state.progress.completed_beat_ids),
  ).length;
}

export function resolveTargetRung(
  rungs: readonly LadderRung[],
  requestedRung: RungNumber | null | undefined,
  requestedConceptId: string | null | undefined,
): RungNumber | null {
  const ordered = sortedRungs(rungs);
  if (ordered.length === 0) return null;
  if (requestedRung && ordered.some((item) => item.rung === requestedRung)) {
    return requestedRung;
  }
  const concept = requestedConceptId?.trim();
  if (concept) {
    const match = ordered.find((item) => item.concept_ids.includes(concept));
    if (match) return match.rung;
  }
  return null;
}

export function resolveTargetBeatForConcept(
  beats: readonly Beat[],
  requestedConceptId: string | null | undefined,
): string | null {
  const concept = requestedConceptId?.trim();
  if (!concept) return null;
  const ordered = [...beats].sort((a, b) => a.order - b.order);
  return ordered.find((beat) => beat.concept_id === concept)?.beat_id ?? null;
}

/**
 * Build a strictly valid api/lesson.py LessonTurnRequest (extra="forbid"):
 * - Strips v2-only keys (rung, ladder_command, concept_id, visual_context) on v1_beats lessons.
 * - Preserves minimal wire visual_context ({ surface_id, send_data_model: true, changed_inputs })
 *   on v2 chat/action turns (omitted on jump_beat), plus optional concept_id on jump_beat.
 * - Never sends client-only snapshot copies or synthetic non-BeatId strings.
 */
export function buildLessonTurnPayload(
  v2Enabled: boolean,
  payload: V2LessonTurnPayload,
  viewport: "split" | "stacked",
  clientTurnId: string,
): V2LessonTurnRequest {
  const validBeatId =
    payload.beat_id && (!v2Enabled || payload.beat_id.startsWith("beat."))
      ? payload.beat_id
      : undefined;
  const base: Omit<LessonTurnRequest, "visual_context" | "concept_id"> = {
    action: payload.action,
    ...(payload.message !== undefined ? { message: payload.message } : {}),
    ...(validBeatId !== undefined ? { beat_id: validBeatId } : {}),
    ...(payload.selected_choice !== undefined ? { selected_choice: payload.selected_choice } : {}),
    viewport: payload.viewport ?? viewport,
    client_turn_id: clientTurnId,
  };
  if (!v2Enabled) {
    return base;
  }
  const conceptId = payload.concept_id?.trim() || null;
  const visualContext: LessonTurnVisualContextPayload | null =
    payload.action !== "jump_beat" && payload.visual_context
      ? {
          surface_id: payload.visual_context.surface_id,
          send_data_model: true,
          changed_inputs: payload.visual_context.changed_inputs,
        }
      : null;
  return {
    ...base,
    ...(payload.rung !== undefined && payload.rung !== null ? { rung: payload.rung } : {}),
    ...(payload.ladder_command !== undefined && payload.ladder_command !== null
      ? { ladder_command: payload.ladder_command }
      : {}),
    ...(conceptId ? { concept_id: conceptId } : {}),
    ...(visualContext ? { visual_context: visualContext } : {}),
  };
}

/** Reduce a pre-prose SSE `visual` event carrying legacy mounts, a v2 snapshot, and/or v2 envelopes. */
export function reduceSseVisualFrame(
  prev: PendingVisualState,
  payload: Record<string, unknown>,
): PendingVisualState {
  let visualMounts = prev.visualMounts;
  let visualSurface = prev.visualSurface;
  let visualEnvelopes = prev.visualEnvelopes;

  const rawMounts = Array.isArray(payload.mounts)
    ? (payload.mounts as WidgetMount[])
    : Array.isArray(payload.mount)
      ? (payload.mount as WidgetMount[])
      : [];
  if (rawMounts.length > 0) {
    const byWidget = new Map<string, WidgetMount>();
    for (const existing of visualMounts) byWidget.set(existing.widget, existing);
    for (const incoming of rawMounts) byWidget.set(incoming.widget, incoming);
    visualMounts = [...byWidget.values()];
  }

  const candidateSnapshot = payload.snapshot ?? payload.surface;
  if (candidateSnapshot && typeof candidateSnapshot === "object") {
    const validated = validateVisualSurfaceSnapshot(candidateSnapshot);
    if (validated.ok) {
      visualSurface = validated.data;
    }
  }

  const rawEnvelopes = Array.isArray(payload.envelopes)
    ? payload.envelopes
    : payload.envelope && typeof payload.envelope === "object"
      ? [payload.envelope]
      : [];

  if (rawEnvelopes.length > 0) {
    const accepted: VisualEnvelope[] = [];
    for (const item of rawEnvelopes) {
      if (!item || typeof item !== "object") continue;
      const validated = validateVisualEnvelope(item);
      if (validated.ok) accepted.push(validated.data);
    }

    if (accepted.length > 0) {
      visualEnvelopes = [...visualEnvelopes, ...accepted];
      let state = visualSurface
        ? snapshotToSurfaceState(visualSurface)
        : createInitialSurfaceState();
      for (const env of accepted) {
        state = applyVisualEnvelope(state, env);
      }
      const nextSnap = surfaceStateToSnapshot(state);
      if (nextSnap) {
        visualSurface = nextSnap;
      } else if (state.deleted) {
        visualSurface = null;
      }
    }
  }

  return { visualMounts, visualSurface, visualEnvelopes };
}
