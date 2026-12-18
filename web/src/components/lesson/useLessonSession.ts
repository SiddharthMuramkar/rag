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
import type { WidgetEvent } from "@/generated/domain";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { bffPost } from "@/lib/bff";
import { isAbort, lockedFrom, plainError, type LockedInfo } from "./lessonErrors";
import { CHAT, LESSON_PAGE, READINESS, ACTIONS } from "@/copy/lesson";

export type LessonPhase = "loading" | "ready" | "locked" | "error";
export type { LockedInfo };

export interface LessonSession {
  phase: LessonPhase;
  state: LessonState | null;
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
  complete: () => Promise<void>;
  startTest: () => Promise<void>;
  /** Fold a picture change the server already recorded into local progress, so it survives a remount. */
  recordWidgetEvent: (event: WidgetEvent) => void;
}

export function lessonPath(sessionId: string, action: "start" | "turn" | "complete"): string {
  return `/api/lesson/${encodeURIComponent(sessionId)}/${action}`;
}

/** Merge one recorded picture change into saved picture states (same shape as before). */
export function mergeWidgetEvent(
  states: Record<string, Record<string, unknown>>,
  event: WidgetEvent,
): Record<string, Record<string, unknown>> {
  return {
    ...states,
    [event.widget]: {
      ...(states[event.widget] ?? {}),
      [event.control]: event.new_value,
      _last_snapshot: event.output_snapshot,
    },
  };
}

export function useLessonSession(sessionId: string, initialBeatId: string | null): LessonSession {
  const router = useRouter();
  const [phase, setPhase] = useState<LessonPhase>("loading");
  const [state, setState] = useState<LessonState | null>(null);
  const [locked, setLocked] = useState<LockedInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [startingTest, setStartingTest] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const stateRef = useRef<LessonState | null>(null);
  const busyRef = useRef(false);
  const jumpedInitialRef = useRef<string | null>(null);
  const failedRef = useRef<LessonTurnRequest | "complete" | "test" | null>(null);

  const applyState = useCallback((next: LessonState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const enterLocked = useCallback((info: LockedInfo) => {
    stateRef.current = null;
    setState(null);
    setLocked(info);
    setPhase("locked");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function start() {
      setPhase("loading");
      setLoadError(null);
      setActionError(null);
      try {
        let next = await bffPost<LessonState>(lessonPath(sessionId, "start"), undefined, { signal });
        const jumpKey = initialBeatId ? `${sessionId}:${initialBeatId}` : null;
        if (
          initialBeatId &&
          jumpKey &&
          jumpedInitialRef.current !== jumpKey &&
          next.progress.current_beat_id !== initialBeatId &&
          next.lesson.beats.some((beat) => beat.beat_id === initialBeatId)
        ) {
          jumpedInitialRef.current = jumpKey;
          try {
            const body: LessonTurnRequest = { action: "jump_beat", beat_id: initialBeatId };
            next = await bffPost<LessonState>(lessonPath(sessionId, "turn"), body, { signal });
          } catch (error) {
            if (isAbort(error)) throw error;
            // Keep the started lesson, but say the jump did not happen.
            failedRef.current = { action: "jump_beat", beat_id: initialBeatId };
            setActionError(plainError(error, CHAT.turnError));
          }
        }
        if (signal.aborted) return;
        setLocked(null);
        applyState(next);
        setPhase("ready");
      } catch (error) {
        if (signal.aborted || isAbort(error)) return;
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
    return () => controller.abort();
  }, [sessionId, initialBeatId, reloadTick, applyState, enterLocked]);

  // Reset transient navigation lock when Next.js <Activity> hides/unmounts this route,
  // and reload if the learner toggles "Unlock all lessons" from the Account menu.
  useEffect(() => {
    const off = onPreferencesChanged(() => setReloadTick((n) => n + 1));
    return () => {
      off();
      busyRef.current = false;
      setStartingTest(false);
    };
  }, []);

  const sendTurn = useCallback(
    async (payload: LessonTurnRequest) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setSubmitting(true);
      setActionError(null);
      failedRef.current = null;
      try {
        applyState(await bffPost<LessonState>(lessonPath(sessionId, "turn"), payload));
      } catch (error) {
        const info = lockedFrom(error);
        if (info) enterLocked(info);
        else {
          failedRef.current = payload;
          setActionError(plainError(error, CHAT.turnError));
        }
      } finally {
        busyRef.current = false;
        setSubmitting(false);
      }
    },
    [sessionId, applyState, enterLocked],
  );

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

  const continueLesson = useCallback(() => sendTurn({ action: "continue" }), [sendTurn]);

  const jumpTo = useCallback(
    (beatId: string) => sendTurn({ action: "jump_beat", beat_id: beatId }),
    [sendTurn],
  );

  const complete = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setCompleting(true);
    setActionError(null);
    failedRef.current = null;
    try {
      applyState(await bffPost<LessonState>(lessonPath(sessionId, "complete")));
    } catch (error) {
      failedRef.current = "complete";
      setActionError(plainError(error, READINESS.finishError));
    } finally {
      busyRef.current = false;
      setCompleting(false);
    }
  }, [sessionId, applyState]);

  const startTest = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setStartingTest(true);
    setActionError(null);
    failedRef.current = null;
    try {
      const created = await bffPost<AssessmentAttemptView>("/api/assessment/create", {
        session_id: sessionId,
        resume_existing: true,
      });
      router.push(`/test/${encodeURIComponent(created.assessment_id)}`);
    } catch (error) {
      failedRef.current = "test";
      setActionError(plainError(error, READINESS.testError));
      setStartingTest(false);
    } finally {
      busyRef.current = false;
    }
  }, [router, sessionId]);

  // The picture already saved this change on the server (widget events merge
  // into saved progress there), so this only mirrors it locally: same as before.
  const recordWidgetEvent = useCallback(
    (event: WidgetEvent) => {
      const current = stateRef.current;
      if (!current) return;
      const widgetStates = mergeWidgetEvent(current.progress.widget_states, event);
      applyState({ ...current, progress: { ...current.progress, widget_states: widgetStates } });
    },
    [applyState],
  );

  const retry = useCallback(() => setReloadTick((n) => n + 1), []);
  const clearActionError = useCallback(() => {
    failedRef.current = null;
    setActionError(null);
  }, []);

  const retryAction = useCallback(() => {
    const failed = failedRef.current;
    if (failed === "complete") void complete();
    else if (failed === "test") void startTest();
    else if (failed) void sendTurn(failed);
    else setActionError(null);
  }, [complete, startTest, sendTurn]);

  return {
    phase, state, locked, loadError, actionError, submitting, completing, startingTest,
    retry, clearActionError, retryAction, sendMessage, answerCheck, confused, continueLesson,
    jumpTo, complete, startTest, recordWidgetEvent,
  };
}
