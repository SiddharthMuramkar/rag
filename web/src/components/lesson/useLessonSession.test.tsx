import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LessonState } from "@/generated/api";
import type { WidgetEvent } from "@/generated/domain";
import { ACTIONS, CHAT, READINESS } from "@/copy/lesson";
import { BffError } from "@/lib/bff";
import {
  ACCRUAL_V2_SNAPSHOT,
  ANSWER_TURN,
  BASE_STATE,
  CLINIC_V2_SNAPSHOT,
  FIXTURE_SESSION_ID,
  makeV2LadderState,
  withState,
} from "./lessonFixtures";
import {
  detectViewport,
  lessonPath,
  mergeWidgetEvent,
  pendingTurnStorageKey,
  useLessonSession,
} from "./useLessonSession";
import type { TurnVisualContext } from "./visualState";

const bffPost = vi.fn();
const bffPostStream = vi.fn();
const push = vi.fn();

vi.mock("@/lib/bff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bff")>();
  return {
    ...actual,
    bffPost: (...args: unknown[]) => bffPost(...args),
    bffPostStream: (...args: unknown[]) => bffPostStream(...args),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

afterEach(() => {
  bffPost.mockReset();
  bffPostStream.mockReset();
  push.mockReset();
  window.sessionStorage.clear();
});

const START = lessonPath(FIXTURE_SESSION_ID, "start");
const TURN = lessonPath(FIXTURE_SESSION_ID, "turn");
const TURN_STREAM = lessonPath(FIXTURE_SESSION_ID, "turn/stream");

function mockStreamResolves(next: LessonState) {
  bffPostStream.mockImplementationOnce(
    async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
      opts.onEvent("ack", { ok: true });
      opts.onEvent("delta", { paragraphs: [{ text: "Streaming...", terms: [], source_refs: [] }] });
      opts.onEvent("final", next);
    },
  );
}
const ON_STEP_TWO = withState({ progress: { ...BASE_STATE.progress, current_beat_id: "beat.1_02_02_expenses" } });

const EVENT: WidgetEvent = {
  event_id: "wevt.1",
  user_id: "offline-learner",
  session_id: FIXTURE_SESSION_ID,
  beat_id: "beat.1_02_02_expenses",
  widget: "WaccAssembler",
  control: "debt_weight_pct",
  old_value: 18,
  new_value: 30,
  output_snapshot: { wacc_pct: 6.9 },
  recorded_at: "2026-12-16T08:05:00Z",
};

async function startedHook(initialBeatId: string | null = null) {
  const hook = renderHook(() => useLessonSession(FIXTURE_SESSION_ID, initialBeatId));
  await waitFor(() => expect(hook.result.current.phase).toBe("ready"));
  return hook;
}

describe("lessonPath", () => {
  it("encodes the lesson id into the lesson endpoints", () => {
    expect(lessonPath("session.1_02_income_statements", "turn")).toBe("/api/lesson/session.1_02_income_statements/turn");
    expect(lessonPath("a/b", "start")).toBe("/api/lesson/a%2Fb/start");
  });
});

describe("useLessonSession", () => {
  it("starts the lesson and becomes ready", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    expect(bffPost).toHaveBeenCalledWith(START, undefined, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result.current.state?.session.title).toBe(BASE_STATE.session.title);
    expect(result.current.actionError).toBeNull();
  });

  it("jumps to the ?beat= step once after starting", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE).mockResolvedValueOnce(ON_STEP_TWO);
    const { result } = await startedHook("beat.1_02_02_expenses");
    expect(bffPost).toHaveBeenNthCalledWith(
      2,
      TURN,
      { action: "jump_beat", beat_id: "beat.1_02_02_expenses", viewport: "split" },
      expect.anything(),
    );
    expect(result.current.state?.progress.current_beat_id).toBe("beat.1_02_02_expenses");
  });

  it("ignores a ?beat= step that is not in this lesson", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    await startedHook("beat.somewhere_else");
    expect(bffPost).toHaveBeenCalledTimes(1);
  });

  it("keeps the lesson open with a plain error when the first jump fails", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE).mockRejectedValueOnce(new BffError("server", 500, "boom"));
    const { result } = await startedHook("beat.1_02_02_expenses");
    expect(result.current.state?.progress.current_beat_id).toBe("beat.1_02_01_revenue");
    expect(result.current.actionError).toBe(CHAT.turnError);
  });

  it("sends each turn with the documented payload", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    bffPost.mockClear();
    bffPostStream.mockImplementation(
      async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        opts.onEvent("final", BASE_STATE);
      },
    );

    await act(() => result.current.sendMessage("  What is revenue?  "));
    await act(() => result.current.answerCheck("Over a period of time.", "Over a period of time."));
    await act(() => result.current.confused());
    await act(() => result.current.continueLesson());
    await act(() => result.current.jumpTo("beat.1_02_03_net_income"));
    await act(() => result.current.sendMessage("   "));

    expect(bffPostStream.mock.calls.map((call) => [call[0], call[1]])).toEqual([
      [TURN_STREAM, expect.objectContaining({ action: "message", message: "What is revenue?", viewport: "split", client_turn_id: expect.any(String) })],
      [TURN_STREAM, expect.objectContaining({ action: "answer_check", message: "Over a period of time.", selected_choice: "Over a period of time.", viewport: "split", client_turn_id: expect.any(String) })],
      [TURN_STREAM, expect.objectContaining({ action: "confused", message: ACTIONS.confusedMessage, viewport: "split", client_turn_id: expect.any(String) })],
      [TURN_STREAM, expect.objectContaining({ action: "continue", viewport: "split", client_turn_id: expect.any(String) })],
      [TURN_STREAM, expect.objectContaining({ action: "jump_beat", beat_id: "beat.1_02_03_net_income", viewport: "split", client_turn_id: expect.any(String) })],
    ]);
  });

  it("shows optimistic pendingTurn + streaming deltas and blocks a second turn in flight", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    let emitEvent: (event: string, data: unknown) => void = () => {};
    let finishStream: () => void = () => {};
    bffPostStream.mockImplementationOnce(
      (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        emitEvent = opts.onEvent;
        return new Promise<void>((resolve) => {
          finishStream = resolve;
        });
      },
    );

    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.sendMessage("Why does profit differ from cash?");
    });
    await waitFor(() => expect(result.current.submitting).toBe(true));
    expect(result.current.pendingTurn?.userMessage).toBe("Why does profit differ from cash?");
    expect(result.current.pendingTurn?.streamingParagraphs).toEqual([]);

    // Blocked while in flight
    await act(() => result.current.continueLesson());
    expect(bffPostStream).toHaveBeenCalledTimes(1);

    // Progressive delta updates pendingTurn immediately
    act(() => {
      emitEvent("delta", { paragraphs: [{ text: "Because sales count before cash arrives.", terms: [], source_refs: [] }] });
    });
    expect(result.current.pendingTurn?.streamingParagraphs[0]?.text).toBe("Because sales count before cash arrives.");

    await act(async () => {
      emitEvent("final", withState({ turns: [...BASE_STATE.turns, ANSWER_TURN] }));
      finishStream();
      await first;
    });
    expect(result.current.submitting).toBe(false);
    expect(result.current.pendingTurn).toBeNull();
    expect(result.current.state?.turns).toHaveLength(2);
  });

  it("shows the locked state when the lesson is not open yet (403)", async () => {
    bffPost.mockRejectedValueOnce(
      new BffError("lesson_locked", 403, { locked_reason: "prerequisites", missing_prerequisites: ["session.1_01"] }),
    );
    const { result } = renderHook(() => useLessonSession(FIXTURE_SESSION_ID, null));
    await waitFor(() => expect(result.current.phase).toBe("locked"));
    expect(result.current.locked).toEqual({ reason: "prerequisites", missing: ["session.1_01"] });
    expect(result.current.state).toBeNull();
  });

  it("moves to the locked state when a turn comes back locked", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    bffPostStream.mockRejectedValueOnce(new BffError("lesson_locked", 403, {}));
    await act(() => result.current.continueLesson());
    expect(result.current.phase).toBe("locked");
  });

  it("shows a plain load error and starts again on retry", async () => {
    bffPost.mockRejectedValueOnce(new BffError("server", 500, "boom"));
    const { result } = renderHook(() => useLessonSession(FIXTURE_SESSION_ID, null));
    await waitFor(() => expect(result.current.phase).toBe("error"));
    expect(result.current.loadError).toBeTruthy();
    bffPost.mockResolvedValueOnce(BASE_STATE);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.phase).toBe("ready"));
  });

  it("retries a failed turn with the exact same payload and client_turn_id (B6)", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    bffPostStream.mockRejectedValueOnce(new BffError("server", 500, "boom"));
    await act(() => result.current.sendMessage("Why?"));
    expect(result.current.actionError).toBe(CHAT.turnError);
    const firstClientId = (bffPostStream.mock.calls[0]?.[1] as { client_turn_id?: string })?.client_turn_id;
    expect(firstClientId).toBeTruthy();
    mockStreamResolves(BASE_STATE);
    await act(async () => result.current.retryAction());
    await waitFor(() => expect(result.current.actionError).toBeNull());
    expect(bffPostStream).toHaveBeenLastCalledWith(
      TURN_STREAM,
      { action: "message", message: "Why?", viewport: "split", client_turn_id: firstClientId },
      expect.objectContaining({ onEvent: expect.any(Function) }),
    );
  });

  it("auto-resumes an interrupted pending turn from sessionStorage and skips already-persisted ones (B6)", async () => {
    const storageKey = pendingTurnStorageKey(FIXTURE_SESSION_ID);
    const pendingPayload = {
      action: "answer_check" as const,
      message: "Revenue is earned over time.",
      selected_choice: "Revenue is earned over time.",
      viewport: "split" as const,
      client_turn_id: "cid-resume-1",
    };
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({ client_turn_id: "cid-resume-1", payload: pendingPayload }),
    );

    // 1. Server hasn't persisted cid-resume-1 yet -> hook auto-resumes with the exact same client_turn_id.
    bffPost.mockResolvedValueOnce(BASE_STATE);
    mockStreamResolves(withState({ turns: [...BASE_STATE.turns, { ...ANSWER_TURN, client_turn_id: "cid-resume-1" }] }));
    await startedHook();
    await waitFor(() => expect(bffPostStream).toHaveBeenCalledTimes(1));
    expect(bffPostStream).toHaveBeenCalledWith(
      TURN_STREAM,
      pendingPayload,
      expect.objectContaining({ onEvent: expect.any(Function) }),
    );
    expect(window.sessionStorage.getItem(storageKey)).toBeNull();

    // 2. Server ALREADY persisted cid-done-2 before reload -> hook clears storage with zero extra stream calls.
    bffPost.mockReset();
    bffPostStream.mockReset();
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        client_turn_id: "cid-done-2",
        payload: { ...pendingPayload, client_turn_id: "cid-done-2" },
      }),
    );
    bffPost.mockResolvedValueOnce(
      withState({ turns: [...BASE_STATE.turns, { ...ANSWER_TURN, client_turn_id: "cid-done-2" }] }),
    );
    await startedHook();
    expect(bffPostStream).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(storageKey)).toBeNull();
  });

  it("merges a recorded picture change into saved picture states", async () => {
    bffPost.mockResolvedValueOnce(
      withState({ progress: { ...BASE_STATE.progress, widget_states: { WaccAssembler: { beta: 0.8 } } } }),
    );
    const { result } = await startedHook();
    act(() => result.current.recordWidgetEvent(EVENT));
    expect(result.current.state?.progress.widget_states).toEqual({
      WaccAssembler: { beta: 0.8, debt_weight_pct: 30, _last_snapshot: { wacc_pct: 6.9 } },
    });
    expect(mergeWidgetEvent({}, EVENT)).toEqual({
      WaccAssembler: { debt_weight_pct: 30, _last_snapshot: { wacc_pct: 6.9 } },
    });
  });

  it("drops prior ValuationModel overrides when merging a preset switch", () => {
    const presetEvent = {
      ...EVENT,
      widget: "ValuationModel" as const,
      control: "preset_id",
      new_value: "nvda_fy2025",
      output_snapshot: { value_per_share: 115 },
    };
    expect(
      mergeWidgetEvent({ ValuationModel: { preset_id: "ko_fy2024", debt: 500 } }, presetEvent),
    ).toEqual({
      ValuationModel: { preset_id: "nvda_fy2025", _last_snapshot: { value_per_share: 115 } },
    });
  });

  it("finishes a lesson and reports a plain error if finishing fails", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    bffPost.mockResolvedValueOnce(withState({ session_completed: true }));
    await act(() => result.current.complete());
    expect(bffPost).toHaveBeenLastCalledWith(lessonPath(FIXTURE_SESSION_ID, "complete"));
    expect(result.current.state?.session_completed).toBe(true);

    bffPost.mockRejectedValueOnce(new BffError("server", 500, "boom"));
    await act(() => result.current.complete());
    expect(result.current.actionError).toBe(READINESS.finishError);
  });

  it("creates the short test and opens it", async () => {
    bffPost.mockResolvedValueOnce(withState({ ready_for_assessment: true }));
    const { result } = await startedHook();
    bffPost.mockResolvedValueOnce({ assessment_id: "assess.42" });
    await act(() => result.current.startTest());
    expect(bffPost).toHaveBeenLastCalledWith("/api/assessment/create", {
      session_id: FIXTURE_SESSION_ID,
      resume_existing: true,
    });
    expect(push).toHaveBeenCalledWith("/test/assess.42");
  });

  it("says plainly when the short test cannot open", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();
    bffPost.mockRejectedValueOnce(new BffError("server", 500, "boom"));
    await act(() => result.current.startTest());
    expect(result.current.actionError).toBe(READINESS.testError);
    expect(result.current.startingTest).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });

  it("detects split vs stacked viewport from matchMedia (T5)", () => {
    const origMatchMedia = window.matchMedia;
    try {
      window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
      expect(detectViewport()).toBe("stacked");
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
      expect(detectViewport()).toBe("split");
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("does not let a stale preference-reload start() overwrite newer completed lesson state", async () => {
    const { dispatchPreferencesChanged } = await import("@/components/chrome/preferencesEvent");
    const staleStart = Promise.withResolvers<LessonState>();
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();

    // Preference toggle triggers a reload POST /start that hangs in flight
    bffPost.mockReturnValueOnce(staleStart.promise);
    act(() => {
      dispatchPreferencesChanged({ unlock_all: true });
    });

    // Meanwhile learner completes the lesson (or finishes a turn) with newer state
    const completedState = withState({ session_completed: true });
    bffPost.mockResolvedValueOnce(completedState);
    await act(() => result.current.complete());
    expect(result.current.state?.session_completed).toBe(true);

    // Late stale /start resolves with old session_completed: false — must NOT roll back
    await act(async () => {
      staleStart.resolve(BASE_STATE);
      await staleStart.promise;
    });
    expect(result.current.state?.session_completed).toBe(true);
  });

  it("aborts/ignores in-flight turn and startTest after unmount so storage and router are not clobbered", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result, unmount } = await startedHook();

    const startTestDeferred = Promise.withResolvers<{ assessment_id: string }>();
    bffPost.mockReturnValueOnce(startTestDeferred.promise);

    let startPromise: Promise<void> = Promise.resolve();
    act(() => {
      startPromise = result.current.startTest();
    });

    // Unmount before startTest resolves
    unmount();

    await act(async () => {
      startTestDeferred.resolve({ assessment_id: "assess.late" });
      await startPromise;
    });
    expect(push).not.toHaveBeenCalled();

    // Now test in-flight stream finishing after unmount does not clear a newer sessionStorage entry
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const hook2 = await startedHook();
    let emitLate: (event: string, data: unknown) => void = () => {};
    let capturedSignal: AbortSignal | undefined;
    const finishLate = Promise.withResolvers<void>();
    bffPostStream.mockImplementationOnce(
      (_path: string, _body: unknown, opts: { signal?: AbortSignal; onEvent: (event: string, data: unknown) => void }) => {
        emitLate = opts.onEvent;
        capturedSignal = opts.signal;
        return finishLate.promise;
      },
    );

    let turnPromise: Promise<void> = Promise.resolve();
    act(() => {
      turnPromise = hook2.result.current.sendMessage("Old question");
    });
    await waitFor(() => expect(hook2.result.current.submitting).toBe(true));

    // Unmount aborts the in-flight stream
    hook2.unmount();
    expect(capturedSignal?.aborted).toBe(true);

    // Simulate a newer session writing a newer pending turn into sessionStorage
    const storageKey = pendingTurnStorageKey(FIXTURE_SESSION_ID);
    const newerEntry = JSON.stringify({
      client_turn_id: "cid-newer",
      payload: { action: "continue", viewport: "split", client_turn_id: "cid-newer" },
    });
    window.sessionStorage.setItem(storageKey, newerEntry);

    // Stale stream emits final after unmount — must NOT wipe newerEntry
    await act(async () => {
      emitLate("final", BASE_STATE);
      finishLate.resolve();
      await turnPromise;
    });
    expect(window.sessionStorage.getItem(storageKey)).toBe(newerEntry);
  });

  it("handles the full 7-frame SSE contract (ack, status, visual, delta, reset, final, error)", async () => {
    bffPost.mockResolvedValueOnce(BASE_STATE);
    const { result } = await startedHook();

    let emit!: (event: string, data: unknown) => void;
    const deferred = Promise.withResolvers<void>();
    bffPostStream.mockImplementationOnce(
      (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        emit = opts.onEvent;
        return deferred.promise;
      },
    );

    let turnPromise: Promise<void> = Promise.resolve();
    act(() => {
      turnPromise = result.current.sendMessage("Walk me through WACC.");
    });
    await waitFor(() => expect(result.current.pendingTurn).not.toBeNull());

    act(() => {
      emit("ack", { session_id: FIXTURE_SESSION_ID, beat_id: "beat.1_02_02_expenses", action: "message" });
      emit("status", { message: "Checking the course notes…" });
      emit("visual", {
        mounts: [
          {
            widget: "WaccAssembler",
            props: {},
            anchor: "inline",
            interactive: true,
            report_events: true,
          },
        ],
      });
    });
    expect(result.current.pendingTurn?.statusText).toBe("Checking the course notes…");
    expect(result.current.pendingTurn?.visualMounts).toHaveLength(1);
    expect(result.current.pendingTurn?.visualMounts[0]?.widget).toBe("WaccAssembler");

    act(() => {
      emit("delta", { paragraphs: [{ text: "Draft paragraph before reset.", terms: [], source_refs: [] }] });
    });
    expect(result.current.pendingTurn?.streamingParagraphs).toHaveLength(1);

    // Hard semantic rejection emits reset: clears buffered paragraphs and shows refinement status
    act(() => {
      emit("reset", { reason: "Refining the explanation…" });
    });
    expect(result.current.pendingTurn?.streamingParagraphs).toEqual([]);
    expect(result.current.pendingTurn?.statusText).toBe("Refining the explanation…");

    act(() => {
      emit("delta", { paragraphs: [{ text: "Clean replacement paragraph.", terms: [], source_refs: [] }] });
    });
    expect(result.current.pendingTurn?.streamingParagraphs[0]?.text).toBe("Clean replacement paragraph.");

    const finalState = withState({ turns: [...BASE_STATE.turns, ANSWER_TURN] });
    await act(async () => {
      emit("final", finalState);
      deferred.resolve();
      await turnPromise;
    });
    expect(result.current.pendingTurn).toBeNull();
    expect(result.current.state?.turns).toHaveLength(2);
    expect(result.current.actionError).toBeNull();

    // Error frame exposes retryable actionError without leaking internal call_id
    bffPostStream.mockImplementationOnce(
      async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        opts.onEvent("ack", { session_id: FIXTURE_SESSION_ID, beat_id: "beat.1_02_01_revenue", action: "message" });
        opts.onEvent("error", {
          error: "model_execution_failed",
          call_id: "mcall.fail999",
          message: "The tutor had trouble replying right now. Please try again in a moment.",
          retryable: true,
        });
      },
    );
    await act(() => result.current.sendMessage("Try again"));
    expect(result.current.pendingTurn).toBeNull();
    expect(result.current.actionError).toBeTruthy();
    expect(result.current.actionError).not.toContain("mcall.fail999");
  });

  it("handles v2 SSE visual frames (snapshot & envelopes) before prose delta arrives", async () => {
    const v2State = makeV2LadderState();
    bffPost.mockResolvedValueOnce(v2State);
    const { result } = await startedHook();

    let emit!: (event: string, data: unknown) => void;
    const deferred = Promise.withResolvers<void>();
    bffPostStream.mockImplementationOnce(
      (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        emit = opts.onEvent;
        return deferred.promise;
      },
    );

    let turnPromise: Promise<void> = Promise.resolve();
    act(() => {
      turnPromise = result.current.sendMessage("Show me accrual vs cash.");
    });
    await waitFor(() => expect(result.current.pendingTurn).not.toBeNull());

    act(() => {
      emit("visual", { snapshot: ACCRUAL_V2_SNAPSHOT });
    });
    expect(result.current.pendingTurn?.visualSurface?.surface_id).toBe("surf.accrual_vs_cash");

    act(() => {
      emit("visual", {
        envelopes: [
          {
            kind: "updateDataModel",
            surface_id: "surf.accrual_vs_cash",
            entries: [{ path: "/computed/q1_net_income", value: 15000 }],
          },
        ],
      });
    });
    expect(result.current.pendingTurn?.visualEnvelopes).toHaveLength(1);
    const updatedMetric = result.current.pendingTurn?.visualSurface?.data_model.find(
      (entry) => entry.path === "/computed/q1_net_income",
    );
    expect(updatedMetric?.value).toBe(15000);

    await act(async () => {
      emit("final", v2State);
      deferred.resolve();
      await turnPromise;
    });
    expect(result.current.pendingTurn).toBeNull();
  });

  it("awaits visual checkpoint flush before /turn/stream, attaches visual_context deltas, and sends v2_ladder commands", async () => {
    const v2State = makeV2LadderState();
    const onVisualSent = vi.fn();
    const order: string[] = [];
    const flushCheckpoint = vi.fn(async () => {
      order.push("flush:start");
      await Promise.resolve();
      order.push("flush:done");
    });
    const getVisualContext = vi.fn<() => TurnVisualContext | null>(() => ({
      surface_id: "surf.clinic_scenario",
      send_data_model: true as const,
      changed_inputs: [{ path: "/inputs/collect_invoice", value: true }],
      data_model: CLINIC_V2_SNAPSHOT.data_model,
    }));

    bffPost.mockResolvedValueOnce(v2State);
    const { result } = renderHook(() =>
      useLessonSession(FIXTURE_SESSION_ID, null, {
        getTurnVisualContext: getVisualContext,
        flushVisualCheckpoint: flushCheckpoint,
        onTurnVisualContextSent: onVisualSent,
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));

    bffPostStream.mockImplementation(
      async (_path: string, _body: unknown, opts: { onEvent: (event: string, data: unknown) => void }) => {
        order.push("stream:start");
        opts.onEvent("final", v2State);
      },
    );

    await act(() => result.current.sendMessage("Why did cash jump?"));
    expect(flushCheckpoint).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["flush:start", "flush:done", "stream:start"]);
    expect(bffPostStream).toHaveBeenLastCalledWith(
      TURN_STREAM,
      expect.objectContaining({
        action: "message",
        message: "Why did cash jump?",
        visual_context: {
          surface_id: "surf.clinic_scenario",
          send_data_model: true,
          changed_inputs: [{ path: "/inputs/collect_invoice", value: true }],
        },
      }),
      expect.any(Object),
    );
    expect(onVisualSent).toHaveBeenCalledTimes(1);

    await act(() => result.current.jumpToRung(3));
    expect(bffPostStream).toHaveBeenLastCalledWith(
      TURN_STREAM,
      expect.objectContaining({
        action: "jump_beat",
        rung: 3,
      }),
      expect.any(Object),
    );

    await act(() => result.current.jumpToWrapUp());
    expect(bffPostStream).toHaveBeenLastCalledWith(
      TURN_STREAM,
      expect.objectContaining({
        action: "jump_beat",
        rung: 3,
        ladder_command: "wrap_up",
      }),
      expect.any(Object),
    );

    await act(() => result.current.skipOptionalPractice());
    expect(bffPostStream).toHaveBeenLastCalledWith(
      TURN_STREAM,
      expect.objectContaining({
        action: "continue",
        ladder_command: "skip_practice",
      }),
      expect.any(Object),
    );

    getVisualContext.mockReturnValueOnce({
      surface_id: "surf.clinic_scenario",
      send_data_model: true as const,
      changed_inputs: [{ path: "/inputs/verdict", value: "Cash lags accrual profit" }],
      data_model: CLINIC_V2_SNAPSHOT.data_model,
    });
    await act(() =>
      result.current.sendVisualAction(
        {
          kind: "action",
          action_name: "commit_call",
          surface_id: "surf.clinic_scenario",
          component_id: "prompt_clinic",
          send_data_model: true,
          changed_inputs: [{ path: "/inputs/verdict", value: "Cash lags accrual profit" }],
        },
        CLINIC_V2_SNAPSHOT,
      ),
    );
    expect(flushCheckpoint).toHaveBeenCalledTimes(3);
    expect(bffPostStream).toHaveBeenLastCalledWith(
      TURN_STREAM,
      expect.objectContaining({
        action: "message",
        message: 'My call is "Cash lags accrual profit".',
        visual_context: {
          surface_id: "surf.clinic_scenario",
          send_data_model: true,
          changed_inputs: [{ path: "/inputs/verdict", value: "Cash lags accrual profit" }],
        },
      }),
      expect.any(Object),
    );
  });

  it("deep-links to ?concept= and ?rung= on v2_ladder lessons after start and forwards concept_id", async () => {
    const baseV2 = makeV2LadderState();
    const started = makeV2LadderState({ progress: { ...baseV2.progress, active_rung: 1 } });
    const jumped = makeV2LadderState({ progress: { ...baseV2.progress, active_rung: 2 } });
    bffPost.mockResolvedValueOnce(started).mockResolvedValueOnce(jumped);

    const { result } = renderHook(() =>
      useLessonSession(FIXTURE_SESSION_ID, null, {
        initialConceptId: "concept.accrual_accounting",
        initialRung: 2,
      }),
    );
    await waitFor(() => expect(result.current.phase).toBe("ready"));
    expect(bffPost).toHaveBeenNthCalledWith(
      2,
      TURN,
      expect.objectContaining({
        action: "jump_beat",
        rung: 2,
        concept_id: "concept.accrual_accounting",
      }),
      expect.anything(),
    );
    expect(result.current.state?.progress.active_rung).toBe(2);
  });
});
