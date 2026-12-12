import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALCULATOR_PRESET_NAMES, WIDGET_NAMES } from "@/lib/a2ui/schemas";
import { _resetIosBridgeForTests } from "./bridge";
import {
  deriveLiveActivityState,
  LIVE_ACTIVITY_MAX_BYTES,
  mapWidgetToShortLabel,
  measureLiveActivityBytes,
  resolveNativeCourseCode,
  useLiveActivitySync,
  type LiveActivitySyncParams,
} from "./liveActivityPublisher";

function installBridgeSpy() {
  const postMessage = vi.fn().mockResolvedValue({ ok: true, data: { ok: true } });
  Object.defineProperty(window, "webkit", {
    configurable: true,
    writable: true,
    value: {
      messageHandlers: {
        diversifiedBridge: { postMessage },
      },
    },
  });
  return postMessage;
}

function clearBridgeSpy() {
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
}

function baseParams(overrides: Partial<LiveActivitySyncParams> = {}): LiveActivitySyncParams {
  return {
    active: true,
    courseSlug: "accounting",
    courseTitle: "Accounting Foundations",
    lessonId: "acc-01-financial-statements-overview",
    lessonTitle: "Financial Statements Overview",
    totalSteps: 4,
    stepIndex: 1,
    activeStepId: "acc-01--s1",
    phase: null,
    busy: false,
    hasStreamingText: false,
    activeWidgetName: null,
    activeWidgetPreset: null,
    isConfusionMode: false,
    examActive: false,
    examUnlocked: false,
    quizAnswered: null,
    quizTotal: null,
    examScorePct: null,
    mastered: false,
    streakCount: 4,
    masteredLessonsCount: 2,
    totalLessonsCount: 45,
    sessionStartedAtEpoch: 1765500000,
    ...overrides,
  };
}

beforeEach(() => {
  _resetIosBridgeForTests();
  clearBridgeSpy();
});

afterEach(() => {
  clearBridgeSpy();
  _resetIosBridgeForTests();
  vi.restoreAllMocks();
});

describe("liveActivityPublisher pure helpers", () => {
  it("maps every single one of the 17 WIDGET_NAMES and all 9 calculator presets to <= 28-char labels", () => {
    expect(mapWidgetToShortLabel(null)).toBeNull();
    expect(mapWidgetToShortLabel("   ")).toBeNull();

    for (const widgetName of WIDGET_NAMES) {
      const label = mapWidgetToShortLabel(widgetName);
      expect(label, widgetName).toBeTruthy();
      expect(label!.length, `${widgetName} -> ${label}`).toBeLessThanOrEqual(28);
    }

    for (const preset of CALCULATOR_PRESET_NAMES) {
      const label = mapWidgetToShortLabel("ValuationCalculator", preset);
      expect(label, preset).toBeTruthy();
      expect(label!.length, `${preset} -> ${label}`).toBeLessThanOrEqual(28);
    }

    expect(mapWidgetToShortLabel("ValuationCalculator", "wacc")).toBe("WACC Calc");
    expect(mapWidgetToShortLabel("ValuationCalculator", "fcff_reinvestment")).toBe("FCFF Model");
    expect(mapWidgetToShortLabel("ValuationCalculator", "unknown_preset")).toBe("Valuation Calc");
    expect(mapWidgetToShortLabel("VeryLongUnknownCustomWidgetNameBeyond28Chars")?.length).toBe(28);
  });

  it("maps all 7 course slugs and custom fallback slugs to native course codes", () => {
    expect(resolveNativeCourseCode("accounting")).toBe("ACC-101");
    expect(resolveNativeCourseCode("corporate-finance")).toBe("FIN-201");
    expect(resolveNativeCourseCode("valuation")).toBe("VAL-301");
    expect(resolveNativeCourseCode("investment-philosophies")).toBe("INV-310");
    expect(resolveNativeCourseCode("markets-and-macro")).toBe("MAC-250");
    expect(resolveNativeCourseCode("advanced-valuation")).toBe("VAL-401");
    expect(resolveNativeCourseCode("capstone")).toBe("CAP-500");
    expect(resolveNativeCourseCode("valuation", "VAL-999")).toBe("VAL-999");
    expect(resolveNativeCourseCode("derivatives")).toBe("DER-101");
    expect(resolveNativeCourseCode("123")).toBe("FIN-101");
  });

  it("derives lessonStep, tutorPhase, progressPct, and stays strictly under 1,500 bytes", () => {
    const welcome = deriveLiveActivityState(
      baseParams({ isWelcome: true, busy: true, phase: "retrieving" }),
    );
    expect(welcome.lessonStep).toBe("welcome");
    expect(welcome.tutorPhase).toBe("retrieving");
    expect(welcome.sessionStartedAtEpoch).toBe(1765500000);
    expect(measureLiveActivityBytes(welcome)).toBeLessThan(LIVE_ACTIVITY_MAX_BYTES);

    const reranking = deriveLiveActivityState(baseParams({ busy: true, phase: "reranking" }));
    expect(reranking.tutorPhase).toBe("retrieving");

    const composing = deriveLiveActivityState(
      baseParams({ busy: true, phase: "composing_ui", isConfusionMode: true }),
    );
    expect(composing.lessonStep).toBe("visual");
    expect(composing.tutorPhase).toBe("synthesizing");
    expect(composing.isConfusionMode).toBe(true);

    const preFirstDelta = deriveLiveActivityState(
      baseParams({ busy: true, phase: "generating", hasStreamingText: false }),
    );
    expect(preFirstDelta.tutorPhase).toBe("synthesizing");

    const streaming = deriveLiveActivityState(
      baseParams({ busy: true, phase: "generating", hasStreamingText: true }),
    );
    expect(streaming.tutorPhase).toBe("streaming");

    const visualWaiting = deriveLiveActivityState(
      baseParams({
        activeWidgetName: "ValuationCalculator",
        activeWidgetPreset: "wacc",
        stepStatus: "interacted",
        completedStepsCount: 2,
      }),
    );
    expect(visualWaiting.lessonStep).toBe("visual");
    expect(visualWaiting.tutorPhase).toBe("waiting_answer");
    expect(visualWaiting.activeWidgetName).toBe("WACC Calc");
    expect(visualWaiting.progressPct).toBe(40);

    const quizLoading = deriveLiveActivityState(baseParams({ examStatus: "loading" }));
    expect(quizLoading.lessonStep).toBe("quiz");
    expect(quizLoading.tutorPhase).toBe("synthesizing");

    const quizReady = deriveLiveActivityState(
      baseParams({
        examActive: true,
        examStatus: "ready",
        quizAnswered: 3,
        quizTotal: 5,
        examUnlocked: true,
        progressPct: 80,
      }),
    );
    expect(quizReady.lessonStep).toBe("quiz");
    expect(quizReady.tutorPhase).toBe("waiting_answer");
    expect(quizReady.quizAnswered).toBe(3);
    expect(quizReady.quizTotal).toBe(5);
    expect(quizReady.progressPct).toBe(80);

    const mastered = deriveLiveActivityState(
      baseParams({
        mastered: true,
        examScorePct: 92,
        courseTitle: "A".repeat(80),
        lessonTitle: "B".repeat(120),
      }),
    );
    expect(mastered.lessonStep).toBe("mastery");
    expect(mastered.tutorPhase).toBe("mastered");
    expect(mastered.progressPct).toBe(100);
    expect(mastered.examScorePct).toBe(92);
    expect(mastered.courseTitle.length).toBe(36);
    expect(mastered.lessonTitle.length).toBe(56);
    expect(measureLiveActivityBytes(mastered)).toBeLessThan(LIVE_ACTIVITY_MAX_BYTES);
  });
});

describe("useLiveActivitySync hook", () => {
  it("no-ops cleanly outside native iOS host", () => {
    const { rerender, unmount } = renderHook((p: LiveActivitySyncParams) => useLiveActivitySync(p), {
      initialProps: baseParams({ busy: true }),
    });
    rerender(baseParams({ busy: false, mastered: true }));
    unmount();
    expect(true).toBe(true);
  });

  it("strictly coalesces streaming updates (NEVER fires per answer_delta token), syncs mastery widget, and ends on leave/unmount", () => {
    const postMessage = installBridgeSpy();

    const { rerender, unmount } = renderHook((p: LiveActivitySyncParams) => useLiveActivitySync(p), {
      initialProps: baseParams({ busy: true, phase: "generating", hasStreamingText: false }),
    });

    const callsByMethod = (method: string) =>
      postMessage.mock.calls
        .map((c) => c[0] as { method: string; payload: Record<string, unknown> })
        .filter((e) => e.method === method);

    // Started once with synthesizing phase + turn active
    expect(callsByMethod("liveActivity.start")).toHaveLength(1);
    expect(callsByMethod("viewport.setTurnActive")).toHaveLength(1);
    expect(callsByMethod("liveActivity.update")).toHaveLength(0);

    // Simulate 25 consecutive answer_delta chunks arriving: must emit ONLY ONE streaming update!
    for (let i = 1; i <= 25; i += 1) {
      rerender(
        baseParams({
          busy: true,
          phase: "generating",
          hasStreamingText: true,
          // Even varying timestamp must not trigger spurious update
          sessionStartedAtEpoch: 1765500000 + i,
        }),
      );
    }

    const streamingUpdates = callsByMethod("liveActivity.update").filter(
      (c) => (c.payload.state as { tutorPhase: string }).tutorPhase === "streaming",
    );
    expect(streamingUpdates).toHaveLength(1);

    // Confusion mode transition fires an update
    rerender(
      baseParams({
        busy: false,
        hasStreamingText: true,
        isConfusionMode: true,
        activeWidgetName: "ConceptBreakdownMap",
      }),
    );
    expect(callsByMethod("liveActivity.update")).toHaveLength(2);

    // Quiz progress update
    rerender(
      baseParams({
        busy: false,
        examActive: true,
        examUnlocked: true,
        quizAnswered: 2,
        quizTotal: 5,
      }),
    );
    expect(callsByMethod("liveActivity.update")).toHaveLength(3);

    // Mastery transition fires update + widget.syncProgress
    rerender(
      baseParams({
        busy: false,
        mastered: true,
        examScorePct: 100,
        masteredLessonsCount: 3,
      }),
    );
    expect(callsByMethod("liveActivity.update")).toHaveLength(4);
    expect(callsByMethod("widget.syncProgress").length).toBeGreaterThanOrEqual(1);

    // Switching to another lesson ends old immediately & starts new
    rerender(
      baseParams({
        lessonId: "acc-02-income-statement",
        lessonTitle: "The Income Statement",
        mastered: false,
        busy: false,
      }),
    );
    expect(callsByMethod("liveActivity.end")).toHaveLength(1);
    expect(callsByMethod("liveActivity.start")).toHaveLength(2);

    // Leaving lesson (active=false) ends cleanly
    rerender(baseParams({ active: false, lessonId: "acc-02-income-statement" }));
    expect(callsByMethod("liveActivity.end")).toHaveLength(2);

    // Start again and verify unmount cleanup
    rerender(baseParams({ active: true, lessonId: "acc-03-balance-sheet", busy: true }));
    expect(callsByMethod("liveActivity.start")).toHaveLength(3);
    unmount();
    expect(callsByMethod("liveActivity.end")).toHaveLength(3);
    expect(
      callsByMethod("viewport.setTurnActive").at(-1)?.payload,
    ).toEqual({ active: false });
  });
});
