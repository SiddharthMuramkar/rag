"use client";

// State and API calls for one lesson: start (with an optional first jump),
// turns, finishing, saving picture changes, and opening the short test.
// Every backend call goes through the BFF client; errors become plain copy.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  AssessmentAttemptView,
  LessonState,
  LessonTurnRequest,
} from "@/generated/api";
import type { Paragraph, RungNumber, WidgetEvent, WidgetMount } from "@/generated/domain";
import type {
  VisualAction,
  VisualEnvelope,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { BffError, bffPost, bffPostStream } from "@/lib/bff";
import { isAbort, lockedFrom, plainError, type LockedInfo } from "./lessonErrors";
import { ACTIONS, CHAT, LADDER, LESSON_PAGE, READINESS } from "@/copy/lesson";
import {
  buildLessonTurnPayload,
  finalRungNumber,
  isV2Ladder,
  reduceSseVisualFrame,
  resolveTargetBeatForConcept,
  resolveTargetRung,
  type V2LessonTurnPayload,
  type V2LessonTurnRequest,
} from "./ladderControls";
import { formatVisualActionMessage, type TurnVisualContext } from "./visualState";

export type LessonPhase = "loading" | "ready" | "locked" | "error";
export type { LockedInfo };

export interface UseLessonSessionOptions {
  initialConceptId?: string | null;
  initialRung?: RungNumber | null;
  getTurnVisualContext?: (
    explicitAction?: VisualAction,
    overrideSnapshot?: VisualSurfaceSnapshot | null,
  ) => TurnVisualContext | null;
  flushVisualCheckpoint?: () => Promise<void> | void;
  onTurnVisualContextSent?: () => void;
}

export interface PendingTurn {
  clientTurnId: string;
  beatId: string;
  userAction: LessonTurnRequest["action"];
  userMessage: string;
  statusText: string | null;
  visualMounts: WidgetMount[];
  visualSurface: VisualSurfaceSnapshot | null;
  visualEnvelopes: VisualEnvelope[];
  streamingParagraphs: Paragraph[];
}

export interface LessonSession {
  phase: LessonPhase;
  state: LessonState | null;
  pendingTurn: PendingTurn | null;
  locked: LockedInfo | null;
  loadError: string | null;
  actionError: string | null;
  submitting: boolean;
  completing: boolean;
  startingTest: boolean;
  retry: () => void;
  clearActionError: () => void;
  /** Re-run the action that just failed (turn, finish or opening the test). */
  retryAction: () => void;
  sendMessage: (text: string) => Promise<void>;
  answerCheck: (answer: string, choice?: string | null) => Promise<void>;
  confused: () => Promise<void>;
  continueLesson: () => Promise<void>;
  jumpTo: (beatId: string) => Promise<void>;
  /** v2_ladder: move directly to any step (revisit earlier or jump ahead). */
  jumpToRung: (rung: RungNumber) => Promise<void>;
  /** v2_ladder: jump directly to the lesson wrap-up. */
  jumpToWrapUp: () => Promise<void>;
  /** v2_ladder: skip optional practice at wrap-up. */
  skipOptionalPractice: () => Promise<void>;
  /** v2_ladder: send an explicit Visual surface action click with changed inputs. */
  sendVisualAction: (
    action: VisualAction,
    snapshot?: VisualSurfaceSnapshot | null,
  ) => Promise<void>;
  complete: () => Promise<void>;
  startTest: () => Promise<void>;
  /** Fold a picture change the server already recorded into local progress, so it survives a remount. */
  recordWidgetEvent: (event: WidgetEvent) => void;
}

export function detectViewport(): "split" | "stacked" {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "split";
  }
  return window.matchMedia("(min-width: 1024px)").matches ? "split" : "stacked";
}

export function pendingTurnStorageKey(sessionId: string): string {
  return `diversified:pending-turn:${sessionId}`;
}

interface StoredPendingTurn {
  client_turn_id: string;
  payload: V2LessonTurnPayload;
}

function readPendingTurn(sessionId: string): StoredPendingTurn | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(pendingTurnStorageKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPendingTurn> | null;
    if (
      parsed &&
      typeof parsed.client_turn_id === "string" &&
      parsed.client_turn_id.length > 0 &&
      parsed.payload &&
      typeof parsed.payload === "object" &&
      typeof parsed.payload.action === "string"
    ) {
      return { client_turn_id: parsed.client_turn_id, payload: parsed.payload };
    }
  } catch {
    // Ignore storage read / JSON errors.
  }
  return null;
}

function savePendingTurn(sessionId: string, entry: StoredPendingTurn): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(pendingTurnStorageKey(sessionId), JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearPendingTurn(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(pendingTurnStorageKey(sessionId));
  } catch {
    // Ignore storage errors.
  }
}

export function lessonPath(
  sessionId: string,
  action: "start" | "turn" | "turn/stream" | "complete",
): string {
  return `/api/lesson/${encodeURIComponent(sessionId)}/${action}`;
}

/** Merge one recorded picture change into saved picture states (mirrors persistence/lessons.py). */
export function mergeWidgetEvent(
  states: Record<string, Record<string, unknown>>,
  event: WidgetEvent,
): Record<string, Record<string, unknown>> {
  const prev = states[event.widget] ?? {};
  const base = event.widget === "ValuationModel" && event.control === "preset_id" ? {} : prev;
  const nextWidgetState: Record<string, unknown> = {
    ...base,
    [event.control]: event.new_value,
    _last_snapshot: event.output_snapshot,
  };
  if (event.widget === "StatementSorter") {
    if (event.control === "reset") {
      nextWidgetState.initial_placements = {};
    } else if (
      event.control === "place_item" &&
      typeof event.new_value === "string" &&
      event.new_value.includes(":")
    ) {
      const splitIdx = event.new_value.indexOf(":");
      const itemId = event.new_value.slice(0, splitIdx);
      const bucketId = event.new_value.slice(splitIdx + 1);
      const existing =
        prev.initial_placements && typeof prev.initial_placements === "object"
          ? { ...(prev.initial_placements as Record<string, string>) }
          : {};
      existing[itemId] = bucketId;
      nextWidgetState.initial_placements = existing;
    }
  }
  return {
    ...states,
    [event.widget]: nextWidgetState,
  };
}

export function useLessonSession(
  sessionId: string,
  initialBeatId: string | null,
  options?: UseLessonSessionOptions,
): LessonSession {
  const initialConceptId = options?.initialConceptId ?? null;
  const initialRung = options?.initialRung ?? null;
  const router = useRouter();
  const [phase, setPhase] = useState<LessonPhase>("loading");
  const [state, setState] = useState<LessonState | null>(null);
  const [pendingTurn, setPendingTurn] = useState<PendingTurn | null>(null);
  const [locked, setLocked] = useState<LockedInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [startingTest, setStartingTest] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const stateRef = useRef<LessonState | null>(null);
  const optionsRef = useRef<UseLessonSessionOptions | undefined>(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);
  const busyRef = useRef(false);
  const jumpedInitialRef = useRef<string | null>(null);
  const resumedTurnIdRef = useRef<string | null>(null);
  const sendTurnRef = useRef<((payload: V2LessonTurnPayload) => Promise<void>) | null>(null);
  const failedRef = useRef<V2LessonTurnPayload | "complete" | "test" | null>(null);
  const epochRef = useRef(0);
  const stateVersionRef = useRef(0);
  const busyOwnerRef = useRef<object | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const inFlightMutationRef = useRef<Promise<void> | null>(null);
  const lastWidgetEventAtRef = useRef(new Map<string, number>());

  const applyState = useCallback((next: LessonState) => {
    stateVersionRef.current += 1;
    stateRef.current = next;
    setState(next);
  }, []);

  const enterLocked = useCallback((info: LockedInfo) => {
    stateVersionRef.current += 1;
    stateRef.current = null;
    setState(null);
    setLocked(info);
    setPhase("locked");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const epoch = ++epochRef.current;
    const versionAtStart = stateVersionRef.current;
    async function start() {
      setPhase("loading");
      setLoadError(null);
      setActionError(null);
      setPendingTurn(null);
      try {
        // If a turn/complete from the previous epoch is still running, let it
        // settle so this start() reads the state it committed to the server.
        const pendingMutation = inFlightMutationRef.current;
        if (pendingMutation) {
          await pendingMutation.catch(() => undefined);
          if (epochRef.current !== epoch || signal.aborted) return;
        }
        let next = await bffPost<LessonState>(lessonPath(sessionId, "start"), undefined, { signal });
        if (isV2Ladder(next) && (initialRung !== null || Boolean(initialConceptId))) {
          const targetRung = resolveTargetRung(
            next.lesson.rungs,
            initialRung,
            initialConceptId,
          );
          const v2JumpKey = `${sessionId}:rung:${targetRung ?? ""}:${initialConceptId ?? ""}`;
          if (
            targetRung !== null &&
            jumpedInitialRef.current !== v2JumpKey &&
            (next.progress.active_rung !== targetRung || Boolean(initialConceptId))
          ) {
            jumpedInitialRef.current = v2JumpKey;
            const trimmedConcept = initialConceptId?.trim() || null;
            const body: V2LessonTurnRequest = {
              action: "jump_beat",
              rung: targetRung,
              ...(trimmedConcept ? { concept_id: trimmedConcept } : {}),
              viewport: detectViewport(),
            };
            try {
              next = await bffPost<LessonState>(lessonPath(sessionId, "turn"), body, { signal });
            } catch (error) {
              if (epochRef.current !== epoch || signal.aborted || isAbort(error)) return;
              failedRef.current = body;
              setActionError(plainError(error, CHAT.turnError));
            }
          }
        } else {
          const targetBeatId =
            initialBeatId ??
            resolveTargetBeatForConcept(next.lesson.beats, initialConceptId);
          const jumpKey = targetBeatId ? `${sessionId}:${targetBeatId}` : null;
          if (
            targetBeatId &&
            jumpKey &&
            jumpedInitialRef.current !== jumpKey &&
            next.progress.current_beat_id !== targetBeatId &&
            next.lesson.beats.some((beat) => beat.beat_id === targetBeatId)
          ) {
            jumpedInitialRef.current = jumpKey;
            try {
              const body: LessonTurnRequest = {
                action: "jump_beat",
                beat_id: targetBeatId,
                viewport: detectViewport(),
              };
              next = await bffPost<LessonState>(lessonPath(sessionId, "turn"), body, { signal });
            } catch (error) {
              if (epochRef.current !== epoch || signal.aborted || isAbort(error)) return;
              // Keep the started lesson, but say the jump did not happen.
              failedRef.current = {
                action: "jump_beat",
                beat_id: targetBeatId,
                viewport: detectViewport(),
              };
              setActionError(plainError(error, CHAT.turnError));
            }
          }
        }
        if (epochRef.current !== epoch || signal.aborted) return;
        if (stateVersionRef.current !== versionAtStart) {
          // A newer mutation applied fresher state while /start was in flight;
          // drop the stale payload but leave the UI usable.
          setPhase((prev) => (prev === "loading" ? "ready" : prev));
          return;
        }
        setLocked(null);
        applyState(next);
        setPhase("ready");

        const stored = readPendingTurn(sessionId);
        if (stored) {
          const alreadyPersisted = next.turns.some(
            (turn) => turn.client_turn_id === stored.client_turn_id,
          );
          if (alreadyPersisted) {
            clearPendingTurn(sessionId);
          } else if (resumedTurnIdRef.current !== stored.client_turn_id) {
            resumedTurnIdRef.current = stored.client_turn_id;
            void sendTurnRef.current?.(stored.payload);
          }
        }
      } catch (error) {
        if (epochRef.current !== epoch || signal.aborted || isAbort(error)) return;
        const info = lockedFrom(error);
        if (info) {
          enterLocked(info);
          return;
        }
        setLoadError(plainError(error, LESSON_PAGE.loadError));
        setPhase("error");
      }
    }
    void start();
    return () => {
      controller.abort();
      if (epochRef.current === epoch) epochRef.current += 1;
    };
  }, [sessionId, initialBeatId, initialConceptId, initialRung, reloadTick, applyState, enterLocked]);

  // Reset transient navigation lock when Next.js <Activity> hides/unmounts this route,
  // invalidate any in-flight request so it cannot mutate state after hiding,
  // and reload if the learner toggles "Unlock all lessons" from the Account menu.
  useEffect(() => {
    const lastWidgetEventAt = lastWidgetEventAtRef.current;
    const off = onPreferencesChanged(() => setReloadTick((n) => n + 1));
    return () => {
      off();
      epochRef.current += 1;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      inFlightMutationRef.current = null;
      busyOwnerRef.current = null;
      busyRef.current = false;
      lastWidgetEventAt.clear();
      setPendingTurn(null);
      setSubmitting(false);
      setCompleting(false);
      setStartingTest(false);
    };
  }, []);

  const sendTurn = useCallback(
    async (payload: V2LessonTurnPayload) => {
      if (busyRef.current) return;
      const owner = {};
      const epoch = epochRef.current;
      const controller = new AbortController();
      busyOwnerRef.current = owner;
      busyRef.current = true;
      activeAbortRef.current = controller;
      setSubmitting(true);
      setActionError(null);
      failedRef.current = null;
      const clientTurnId =
        payload.client_turn_id?.trim() ||
        (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `turn-${Date.now()}`);
      const beatId = payload.beat_id ?? stateRef.current?.progress.current_beat_id ?? "";
      setPendingTurn({
        clientTurnId,
        beatId,
        userAction: payload.action,
        userMessage: payload.message ?? payload.selected_choice ?? "",
        statusText: null,
        visualMounts: [],
        visualSurface: null,
        visualEnvelopes: [],
        streamingParagraphs: [],
      });

      const v2Enabled = isV2Ladder(stateRef.current);
      const attachedVisualContext =
        v2Enabled && !payload.visual_context && payload.action !== "jump_beat"
          ? optionsRef.current?.getTurnVisualContext?.() ?? null
          : payload.visual_context ?? null;
      const body = buildLessonTurnPayload(
        v2Enabled,
        attachedVisualContext
          ? { ...payload, visual_context: attachedVisualContext }
          : payload,
        detectViewport(),
        clientTurnId,
      );
      savePendingTurn(sessionId, { client_turn_id: clientTurnId, payload: body });

      const execute = (async () => {
        let receivedFinal = false;
        let streamError: BffError | null = null;
        try {
          if (v2Enabled && attachedVisualContext) {
            await Promise.resolve(
              optionsRef.current?.flushVisualCheckpoint?.(),
            ).catch(() => undefined);
            if (epochRef.current !== epoch || controller.signal.aborted) return;
          }
          await bffPostStream(lessonPath(sessionId, "turn/stream"), body, {
            signal: controller.signal,
            onEvent: (event, data) => {
              if (epochRef.current !== epoch) return;
              const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
              if (event === "ack" && obj) {
                const ackBeatId = typeof obj.beat_id === "string" ? obj.beat_id : null;
                if (ackBeatId) {
                  setPendingTurn((prev) =>
                    prev && prev.clientTurnId === clientTurnId && !prev.beatId
                      ? { ...prev, beatId: ackBeatId }
                      : prev,
                  );
                }
              } else if (event === "status" && obj && typeof obj.message === "string") {
                const statusMessage = obj.message.trim();
                if (statusMessage) {
                  setPendingTurn((prev) =>
                    prev && prev.clientTurnId === clientTurnId
                      ? { ...prev, statusText: statusMessage }
                      : prev,
                  );
                }
              } else if (event === "visual" && obj) {
                setPendingTurn((prev) => {
                  if (!prev || prev.clientTurnId !== clientTurnId) return prev;
                  const nextVisual = reduceSseVisualFrame(
                    {
                      visualMounts: prev.visualMounts,
                      visualSurface: prev.visualSurface,
                      visualEnvelopes: prev.visualEnvelopes,
                    },
                    obj,
                  );
                  return { ...prev, ...nextVisual };
                });
              } else if (event === "reset") {
                const reason =
                  obj && typeof obj.reason === "string" && obj.reason.trim()
                    ? obj.reason.trim()
                    : "Refining the explanation…";
                setPendingTurn((prev) =>
                  prev && prev.clientTurnId === clientTurnId
                    ? { ...prev, streamingParagraphs: [], statusText: reason }
                    : prev,
                );
              } else if (event === "delta" && obj && "paragraphs" in obj) {
                const paragraphs = Array.isArray(obj.paragraphs)
                  ? (obj.paragraphs as Paragraph[])
                  : [];
                setPendingTurn((prev) =>
                  prev && prev.clientTurnId === clientTurnId
                    ? { ...prev, streamingParagraphs: paragraphs }
                    : prev,
                );
              } else if (event === "final" && obj) {
                receivedFinal = true;
                clearPendingTurn(sessionId);
                if (attachedVisualContext) {
                  optionsRef.current?.onTurnVisualContextSent?.();
                }
                setPendingTurn(null);
                applyState(data as LessonState);
              } else if (event === "error") {
                streamError = new BffError("server", 502, data);
              }
            },
          });
          if (streamError) throw streamError;
          if (!receivedFinal) {
            throw new BffError("server", 502, { message: "Stream closed before final state." });
          }
        } catch (error) {
          if (epochRef.current !== epoch || isAbort(error)) return;
          setPendingTurn(null);
          const info = lockedFrom(error);
          if (info) {
            clearPendingTurn(sessionId);
            enterLocked(info);
          } else {
            failedRef.current = body;
            setActionError(plainError(error, CHAT.turnError));
          }
        } finally {
          if (epochRef.current === epoch) {
            setPendingTurn((prev) =>
              prev && prev.clientTurnId === clientTurnId ? null : prev,
            );
          }
          if (busyOwnerRef.current === owner) {
            busyOwnerRef.current = null;
            busyRef.current = false;
            setSubmitting(false);
          }
          if (activeAbortRef.current === controller) activeAbortRef.current = null;
        }
      })();
      inFlightMutationRef.current = execute;
      await execute;
      if (inFlightMutationRef.current === execute) inFlightMutationRef.current = null;
    },
    [sessionId, applyState, enterLocked],
  );
  useEffect(() => {
    sendTurnRef.current = sendTurn;
  }, [sendTurn]);

  const sendMessage = useCallback(
    (text: string) => {
      const message = text.trim();
      if (!message) return Promise.resolve();
      return sendTurn({ action: "message", message });
    },
    [sendTurn],
  );

  const answerCheck = useCallback(
    (answer: string, choice?: string | null) =>
      sendTurn({ action: "answer_check", message: answer, selected_choice: choice ?? null }),
    [sendTurn],
  );

  const confused = useCallback(
    () => sendTurn({ action: "confused", message: ACTIONS.confusedMessage }),
    [sendTurn],
  );

  const continueLesson = useCallback(
    () => sendTurn({ action: "continue" }),
    [sendTurn],
  );

  const jumpTo = useCallback(
    (beatId: string) => sendTurn({ action: "jump_beat", beat_id: beatId }),
    [sendTurn],
  );

  const jumpToRung = useCallback(
    (rung: RungNumber) =>
      sendTurn({
        action: "jump_beat",
        rung,
      }),
    [sendTurn],
  );

  const jumpToWrapUp = useCallback(() => {
    const target = stateRef.current ? finalRungNumber(stateRef.current) : 3;
    return sendTurn({
      action: "jump_beat",
      rung: target,
      ladder_command: "wrap_up",
      message: LADDER.jumpWrapUpMessage,
    });
  }, [sendTurn]);

  const skipOptionalPractice = useCallback(
    () =>
      sendTurn({
        action: "continue",
        ladder_command: "skip_practice",
        message: LADDER.skipPracticeMessage,
      }),
    [sendTurn],
  );

  const sendVisualAction = useCallback(
    (action: VisualAction, snapshot?: VisualSurfaceSnapshot | null) => {
      const visualContext =
        optionsRef.current?.getTurnVisualContext?.(action, snapshot) ?? {
          surface_id: action.surface_id,
          send_data_model: true as const,
          changed_inputs: action.changed_inputs,
          data_model: snapshot?.data_model,
          action,
        };
      return sendTurn({
        action: "message",
        message: formatVisualActionMessage(action),
        visual_context: visualContext,
      });
    },
    [sendTurn],
  );

  const complete = useCallback(async () => {
    if (busyRef.current) return;
    const owner = {};
    const epoch = epochRef.current;
    const controller = new AbortController();
    busyOwnerRef.current = owner;
    busyRef.current = true;
    activeAbortRef.current = controller;
    setCompleting(true);
    setActionError(null);
    failedRef.current = null;
    const execute = (async () => {
      try {
        const next = await bffPost<LessonState>(lessonPath(sessionId, "complete"));
        if (epochRef.current !== epoch) return;
        applyState(next);
      } catch (error) {
        if (epochRef.current !== epoch || isAbort(error)) return;
        failedRef.current = "complete";
        setActionError(plainError(error, READINESS.finishError));
      } finally {
        if (busyOwnerRef.current === owner) {
          busyOwnerRef.current = null;
          busyRef.current = false;
          setCompleting(false);
        }
        if (activeAbortRef.current === controller) activeAbortRef.current = null;
      }
    })();
    inFlightMutationRef.current = execute;
    await execute;
    if (inFlightMutationRef.current === execute) inFlightMutationRef.current = null;
  }, [sessionId, applyState]);

  const startTest = useCallback(async () => {
    if (busyRef.current) return;
    const owner = {};
    const epoch = epochRef.current;
    const controller = new AbortController();
    busyOwnerRef.current = owner;
    busyRef.current = true;
    activeAbortRef.current = controller;
    setStartingTest(true);
    setActionError(null);
    failedRef.current = null;
    const execute = (async () => {
      try {
        const created = await bffPost<AssessmentAttemptView>("/api/assessment/create", {
          session_id: sessionId,
          resume_existing: true,
        });
        if (epochRef.current !== epoch || controller.signal.aborted) return;
        router.push(`/test/${encodeURIComponent(created.assessment_id)}`);
      } catch (error) {
        if (epochRef.current !== epoch || isAbort(error)) return;
        failedRef.current = "test";
        setActionError(plainError(error, READINESS.testError));
        setStartingTest(false);
      } finally {
        if (busyOwnerRef.current === owner) {
          busyOwnerRef.current = null;
          busyRef.current = false;
        }
        if (activeAbortRef.current === controller) activeAbortRef.current = null;
      }
    })();
    inFlightMutationRef.current = execute;
    await execute;
    if (inFlightMutationRef.current === execute) inFlightMutationRef.current = null;
  }, [router, sessionId]);

  // The picture already saved this change on the server (widget events merge
  // into saved progress there), so this only mirrors it locally: same as before.
  const recordWidgetEvent = useCallback(
    (event: WidgetEvent) => {
      const current = stateRef.current;
      if (!current) return;
      // Ignore a late response whose event predates the newest event already
      // folded into this widget control state.
      const eventTime = Date.parse(event.recorded_at);
      if (!Number.isNaN(eventTime)) {
        const key = `${event.widget}:${event.control}`;
        const previous = lastWidgetEventAtRef.current.get(key);
        if (previous !== undefined && eventTime < previous) return;
        lastWidgetEventAtRef.current.set(key, eventTime);
      }
      const widgetStates = mergeWidgetEvent(current.progress.widget_states, event);
      applyState({ ...current, progress: { ...current.progress, widget_states: widgetStates } });
    },
    [applyState],
  );

  const retry = useCallback(() => setReloadTick((n) => n + 1), []);
  const clearActionError = useCallback(() => {
    failedRef.current = null;
    clearPendingTurn(sessionId);
    setActionError(null);
  }, [sessionId]);

  const retryAction = useCallback(() => {
    const failed = failedRef.current;
    if (failed === "complete") void complete();
    else if (failed === "test") void startTest();
    else if (failed) void sendTurn(failed);
    else setActionError(null);
  }, [complete, startTest, sendTurn]);

  return {
    phase, state, pendingTurn, locked, loadError, actionError, submitting, completing, startingTest,
    retry, clearActionError, retryAction, sendMessage, answerCheck, confused, continueLesson,
    jumpTo, jumpToRung, jumpToWrapUp, skipOptionalPractice, sendVisualAction,
    complete, startTest, recordWidgetEvent,
  };
}
