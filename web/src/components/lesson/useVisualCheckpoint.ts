"use client";

// Local-first Visual surface state manager for v2_ladder lessons:
// - Hydrates saved Visual snapshot + history from LessonState.progress.visual_state or
//   GET /api/lesson/{lesson_id}/visual-state without invoking the LLM.
// - Debounces (~500 ms idle) background checkpoints to POST /api/lesson/{lesson_id}/visual-state
//   and flushes pending edits on unmount, React 19 <Activity mode="hidden"> hide, or pagehide.
// - Tracks changed `/inputs/*` deltas since the last Tutor turn so the next message or
//   explicit action click attaches `send_data_model: true` automatically.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  LessonVisualStateResponse,
  LessonVisualStateSaveRequest,
} from "@/generated/api";
import type {
  DataModelEntry,
  DataModelValue,
  VisualAction,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { bffGet, bffPost } from "@/lib/bff";
import {
  diffInputEntries,
  extractInputMap,
  parsePersistedVisualState,
  pushVisualHistory,
  snapshotSignature,
  type TurnVisualContext,
} from "./visualState";

export const DEFAULT_CHECKPOINT_DEBOUNCE_MS = 500;

export function visualStatePath(sessionId: string): string {
  return `/api/lesson/${encodeURIComponent(sessionId)}/visual-state`;
}

export interface UseVisualCheckpointOptions {
  sessionId: string;
  /** True for v2_ladder lessons (or whenever a v2 Visual surface is active). */
  enabled: boolean;
  activeRung: number;
  persistedVisualState: Record<string, unknown> | null | undefined;
  /** Pre-prose Visual snapshot streamed over SSE before final LessonState commits. */
  pendingSurface: VisualSurfaceSnapshot | null;
  checkpointDelayMs?: number;
}

export interface VisualCheckpointController {
  activeSurface: VisualSurfaceSnapshot | null;
  history: VisualSurfaceSnapshot[];
  changedInputs: DataModelEntry[];
  handleInputChange: (
    path: string,
    value: DataModelValue,
    nextSnapshot: VisualSurfaceSnapshot | null,
  ) => void;
  /** Build a `send_data_model: true` payload if inputs changed or an explicit action was clicked. */
  consumeTurnVisualContext: (
    explicitAction?: VisualAction,
    overrideSnapshot?: VisualSurfaceSnapshot | null,
  ) => TurnVisualContext | null;
  /** Mark the current live surface's inputs as delivered to the Tutor. */
  commitTurnBaseline: (snapshot?: VisualSurfaceSnapshot | null) => void;
  /** Immediately persist any unsaved visual checkpoint and resolve when persisted. */
  flushCheckpoint: () => Promise<void>;
}

interface PendingCheckpoint {
  snapshot: VisualSurfaceSnapshot;
  activeRung: number;
  history: VisualSurfaceSnapshot[];
}

export function useVisualCheckpoint({
  sessionId,
  enabled,
  activeRung,
  persistedVisualState,
  pendingSurface,
  checkpointDelayMs = DEFAULT_CHECKPOINT_DEBOUNCE_MS,
}: UseVisualCheckpointOptions): VisualCheckpointController {
  const initialParsed = useMemo(
    () => parsePersistedVisualState(persistedVisualState),
    [persistedVisualState],
  );
  const persistedKey = useMemo(
    () =>
      initialParsed.activeSurface
        ? `${snapshotSignature(initialParsed.activeSurface)}|${initialParsed.history.length}`
        : `empty|${initialParsed.history.length}`,
    [initialParsed],
  );

  const [liveSurface, setLiveSurface] = useState<VisualSurfaceSnapshot | null>(
    initialParsed.activeSurface,
  );
  const [history, setHistory] = useState<VisualSurfaceSnapshot[]>(initialParsed.history);
  const [turnBaseline, setTurnBaseline] = useState<Record<string, DataModelValue>>(() =>
    extractInputMap(initialParsed.activeSurface),
  );
  const [prevPersistedKey, setPrevPersistedKey] = useState(persistedKey);

  // Sync newly committed server visual_state during render without extra effect churn.
  if (persistedKey !== prevPersistedKey) {
    setPrevPersistedKey(persistedKey);
    if (initialParsed.activeSurface) {
      const mergedHistory =
        initialParsed.history.length > 0
          ? initialParsed.history
          : pushVisualHistory(history, liveSurface, initialParsed.activeSurface);
      setLiveSurface(initialParsed.activeSurface);
      setHistory(mergedHistory);
      setTurnBaseline(extractInputMap(initialParsed.activeSurface));
    }
  }

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCheckpointRef = useRef<PendingCheckpoint | null>(null);
  const inFlightCheckpointRef = useRef<Promise<void> | null>(null);
  const hydratedRef = useRef(false);
  const activeSurfaceRef = useRef<VisualSurfaceSnapshot | null>(liveSurface);
  const historyRef = useRef<VisualSurfaceSnapshot[]>(history);
  const activeRungRef = useRef(activeRung);

  useEffect(() => {
    activeSurfaceRef.current = pendingSurface ?? liveSurface;
  }, [pendingSurface, liveSurface]);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    activeRungRef.current = activeRung;
  }, [activeRung]);

  const trackInFlight = useCallback((promise: Promise<unknown>): Promise<void> => {
    const settled = promise.then(
      () => undefined,
      () => undefined,
    );
    inFlightCheckpointRef.current = settled;
    void settled.finally(() => {
      if (inFlightCheckpointRef.current === settled) {
        inFlightCheckpointRef.current = null;
      }
    });
    return settled;
  }, []);

  const sendKeepaliveCheckpoint = useCallback(
    (payload: PendingCheckpoint): Promise<void> => {
      const body: LessonVisualStateSaveRequest = {
        snapshot: payload.snapshot,
        active_rung: payload.activeRung,
        history: payload.history,
      };
      try {
        return trackInFlight(
          Promise.resolve(
            fetch(`/api/bff${visualStatePath(sessionId)}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
              keepalive: true,
            }),
          ),
        );
      } catch {
        // Ignore synchronous errors during unload/hide flush.
        return Promise.resolve();
      }
    },
    [sessionId, trackInFlight],
  );

  const flushCheckpoint = useCallback((): Promise<void> => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingCheckpointRef.current;
    if (!pending) {
      return inFlightCheckpointRef.current ?? Promise.resolve();
    }
    pendingCheckpointRef.current = null;
    return sendKeepaliveCheckpoint(pending);
  }, [sendKeepaliveCheckpoint]);

  // Reload persisted visual state on mount without invoking the LLM when inline progress is empty.
  useEffect(() => {
    if (!enabled) return;
    if (initialParsed.activeSurface || hydratedRef.current) return;
    hydratedRef.current = true;
    const controller = new AbortController();

    bffGet<LessonVisualStateResponse>(visualStatePath(sessionId), {
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        if (res.snapshot) {
          setLiveSurface((curr) => curr ?? res.snapshot);
          setTurnBaseline((curr) =>
            Object.keys(curr).length > 0 ? curr : extractInputMap(res.snapshot),
          );
        }
        if (Array.isArray(res.history) && res.history.length > 0) {
          setHistory((curr) => (curr.length > 0 ? curr : res.history));
        }
      })
      .catch(() => {
        // Non-blocking: starter surface or next turn still renders cleanly.
      });

    return () => {
      controller.abort();
    };
  }, [enabled, sessionId, initialParsed.activeSurface]);

  // Flush pending checkpoints on unmount, React 19 <Activity mode="hidden"> hide,
  // tab backgrounding, or browser pagehide.
  useEffect(() => {
    if (!enabled) return;

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void flushCheckpoint();
      }
    };
    const onPageHide = () => {
      void flushCheckpoint();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      void flushCheckpoint();
    };
  }, [enabled, flushCheckpoint]);

  const handleInputChange = useCallback(
    (_path: string, _value: DataModelValue, nextSnapshot: VisualSurfaceSnapshot | null) => {
      if (!nextSnapshot) return;
      setLiveSurface(nextSnapshot);
      activeSurfaceRef.current = nextSnapshot;

      if (!enabled) return;
      const payload: PendingCheckpoint = {
        snapshot: nextSnapshot,
        activeRung: activeRungRef.current,
        history: historyRef.current,
      };
      pendingCheckpointRef.current = payload;

      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const latest = pendingCheckpointRef.current;
        if (!latest) return;
        pendingCheckpointRef.current = null;
        const body: LessonVisualStateSaveRequest = {
          snapshot: latest.snapshot,
          active_rung: latest.activeRung,
          history: latest.history,
        };
        void trackInFlight(
          bffPost<LessonVisualStateResponse>(visualStatePath(sessionId), body),
        );
      }, checkpointDelayMs);
    },
    [checkpointDelayMs, enabled, sessionId, trackInFlight],
  );

  const activeSurface = pendingSurface ?? liveSurface;

  const changedInputs = useMemo(
    () => diffInputEntries(turnBaseline, extractInputMap(activeSurface)),
    [activeSurface, turnBaseline],
  );

  const consumeTurnVisualContext = useCallback(
    (
      explicitAction?: VisualAction,
      overrideSnapshot?: VisualSurfaceSnapshot | null,
    ): TurnVisualContext | null => {
      const surface = overrideSnapshot ?? activeSurfaceRef.current;
      const deltas = diffInputEntries(turnBaseline, extractInputMap(surface));
      if (!explicitAction && (!surface || deltas.length === 0)) {
        return null;
      }

      const mergedByPath = new Map<string, DataModelEntry>();
      for (const entry of deltas) mergedByPath.set(entry.path, entry);
      if (explicitAction) {
        for (const entry of explicitAction.changed_inputs) {
          mergedByPath.set(entry.path, entry);
        }
      }

      const surfaceId = explicitAction?.surface_id ?? surface?.surface_id;
      if (!surfaceId) return null;

      return {
        surface_id: surfaceId,
        send_data_model: true,
        changed_inputs: [...mergedByPath.values()],
        data_model: surface?.data_model,
        ...(explicitAction ? { action: explicitAction } : {}),
      };
    },
    [turnBaseline],
  );

  const commitTurnBaseline = useCallback((snapshot?: VisualSurfaceSnapshot | null) => {
    const target = snapshot ?? activeSurfaceRef.current;
    setTurnBaseline(extractInputMap(target));
  }, []);

  return {
    activeSurface,
    history,
    changedInputs,
    handleInputChange,
    consumeTurnVisualContext,
    commitTurnBaseline,
    flushCheckpoint,
  };
}
