// The lesson session against a fake course API behind fetch (v2 SPEC 7.2, 9.2): the welcome that starts a lesson,
// asked for exactly once whatever React does to the effect that asks; the answer's text as it streams; the
// server's refusal of a locked lesson; and "I don't understand".

import { Activity, StrictMode, createElement, useEffect, type ActivityProps, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AssessmentGradeResponseSchema,
  CUSTOM_CATALOG_ID,
  FOCUS_CONCEPT_MAX_CHARS,
  LessonTurnRequestSchema,
  SHOWN_WIDGETS_MAX,
  WIDGETS_SURFACE_ID,
  type CourseJourneySummary,
  type LearnerCourseState,
  type LessonProgress,
} from "@/lib/a2ui/schemas";
import fixtures from "@/test/fixtures/course-api-responses.json";
import type { LearnerStateStore } from "./types";
import { lockReasonOf, shownWidgetsOf, turnLabel, useCourseSession, type SessionLesson } from "./useCourseSession";

const LESSON: SessionLesson = {
  id: "fin-05-equity-and-option-basics",
  courseSlug: "foundations-of-finance",
  title: "Equity & Option Basics",
  stepIds: ["fin-05-equity-and-option-basics--s1", "fin-05-equity-and-option-basics--s2"],
  stepTitles: {
    "fin-05-equity-and-option-basics--s1": "Dividend Discount Intuition",
    "fin-05-equity-and-option-basics--s2": "Earnings Growth & Intrinsic Value",
  },
  stepWidgets: {
    "fin-05-equity-and-option-basics--s1": "CashFlowTimelineChart",
    "fin-05-equity-and-option-basics--s2": "ValuationCalculator",
  },
  examStepId: "fin-05-equity-and-option-basics--exam",
};
const [STEP_1, STEP_2] = LESSON.stepIds as [string, string];
const TURN_URL = `/api/rag/api/course/lessons/${LESSON.id}/turn`;
const ASSESSMENT_URL = "/api/rag/api/course/assessment";
const WELCOME_TEXT = "Welcome. Tutor explains Dividend Discount Intuition.";

const ANSWER = {
  refusal: false,
  model: "offline",
  prompt_version: "v1",
  used_indices: [],
  usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_tokens: 0, cost_usd: null },
  key_takeaway: "Value is the present value of expected cash flows.",
  next_action_hint: "Try the widget.",
  ready_to_advance: false,
};

type Frame = [event: string, data: unknown];
type Call = { url: string; body: Record<string, unknown> | null; signal: AbortSignal | null };

function emptyState(): LearnerCourseState {
  return {
    schema_version: 1,
    learner_id: "default",
    lessons: {},
    last_lesson_id: null,
    unlock_all_mode: false,
    world_context: "",
    weak_concepts: {},
    active_detour: null,
  };
}

/** The learner state with the lesson started on `activeStepId`. */
function startedState(activeStepId: string = STEP_1): LearnerCourseState {
  const lesson: LessonProgress = {
    lesson_id: LESSON.id,
    status: "in_progress",
    active_step_id: activeStepId,
    steps: Object.fromEntries(
      LESSON.stepIds.map((id) => [
        id,
        {
          status: id === activeStepId ? ("active" as const) : ("locked" as const),
          interaction_count: 0,
          visited: id === activeStepId,
          misconception_tags: [],
          check_status: "pending" as const,
          attempt_count: 0,
          revealed_answer: false,
        },
      ]),
    ),
    exam_unlocked: false,
    attempts: 0,
    best_score: 0,
    last_score: null,
    mastered: false,
    remediation_step_ids: [],
    remediation_summary: "",
    warmup_completed: false,
    seen_question_ids: [],
  };
  return { ...emptyState(), lessons: { [LESSON.id]: lesson }, last_lesson_id: LESSON.id };
}

function lessonStateFrame(activeStepId: string = STEP_1): Frame {
  return [
    "lesson_state",
    {
      lesson_id: LESSON.id,
      active_step_id: activeStepId,
      lesson_status: "in_progress",
      step_statuses: Object.fromEntries(LESSON.stepIds.map((id) => [id, id === activeStepId ? "active" : "locked"])),
      can_advance: true,
      exam_unlocked: false,
      next_step_id: null,
      guided_experiment: null,
      key_takeaway: null,
      world_context: "",
      active_detour: null,
      active_step_check_status: "pending",
      warmup_pending: false,
      state: startedState(activeStepId),
    },
  ];
}

/** A whole turn as the server streams it: the text in pieces, the lesson's state, the answer, done. */
function turnFrames(text: string, activeStepId: string = STEP_1): Frame[] {
  return [
    ["phase", { phase: "generating" }],
    ...(text.match(/\S+\s*/g) ?? []).map((delta): Frame => ["answer_delta", { delta }]),
    lessonStateFrame(activeStepId),
    ["answer", { ...ANSWER, text }],
    ["done", {}],
  ];
}

/** The widgets surface of a turn: the frame that puts a widget on the stage. */
function widgetFrame(widget: "CashFlowTimelineChart" | "ValuationCalculator" = "CashFlowTimelineChart", paired = false): Frame {
  const primary = widget === "CashFlowTimelineChart" ? {
    component: widget,
    title: "Timeline",
    subtitle: "Two forecast years",
    unit: "$m",
    discountRate: 10,
    terminalGrowth: 2,
    initialOutflow: 500,
    periods: [
      { year: 1, label: "Year 1", cashFlow: 100 },
      { year: 2, label: "Year 2", cashFlow: 110, isTerminal: true },
    ],
    experimentPrompt: "Raise the discount rate.",
    sourceChunkIds: ["chunk-dcf-1"],
  } : {
    component: widget,
    preset: "wacc",
    title: "Discount rate",
    subtitle: "How financing changes value",
    formulaLatex: "WACC",
    inputs: [],
    outputs: [],
    assumptionsNote: "Same cash flows.",
    sourceChunkIds: ["chunk-dcf-1"],
  };
  return [
    "a2ui",
    {
      surfaceId: WIDGETS_SURFACE_ID,
      messages: [
        { version: "1.0", createSurface: { surfaceId: WIDGETS_SURFACE_ID, catalogId: CUSTOM_CATALOG_ID } },
        {
          version: "1.0",
          updateComponents: {
            surfaceId: WIDGETS_SURFACE_ID,
            components: paired ? [
              { id: "root", component: "Column", children: ["primary", "check"] },
              { id: "primary", ...primary },
              { id: "check", component: "PredictCheckCard", title: "Try it", prompt: "What changes?" },
            ] : [{ id: "root", ...primary }],
          },
        },
      ],
    },
  ];
}

/** The adaptive_widget frame of a turn that shows `widget` to a learner who was looking at `previous`. */
function adaptiveFrame(previous: string, widget: string): Frame {
  return [
    "adaptive_widget",
    {
      triggered: true,
      reason: "A simpler picture of the same idea.",
      simplification_angle: "formula_parts",
      previous_widget: previous,
      widget,
      focus_concept: "Dividend Discount Intuition",
    },
  ];
}

function sse(frames: Frame[], wait?: Promise<void>, rest: Frame[] = []): Response {
  const encoder = new TextEncoder();
  const encode = ([event, data]: Frame) => encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const frame of frames) controller.enqueue(encode(frame));
        if (wait) {
          await wait;
          for (const frame of rest) controller.enqueue(encode(frame));
        }
        controller.close();
      } catch {
        // The session cancelled the request.
      }
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

/**
 * Fakes fetch: lesson turns are answered by `turn` (by default a whole turn for the action asked), the lesson's
 * blueprint is unknown (the session works without it), and widget actions by `action`.
 */
function installApi(
  handlers: {
    turn?: (body: Record<string, unknown>, index: number) => Response;
    action?: (body: Record<string, unknown>) => unknown;
    /** Answers POST /api/course/assessment/generate and /grade (`path` is the part after /assessment). */
    assessment?: (path: string, body: Record<string, unknown>) => unknown;
  } = {},
) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const index = calls.filter((call) => call.url === TURN_URL).length;
    calls.push({ url, body, signal: init?.signal ?? null });
    if (url === TURN_URL) {
      if (handlers.turn) return handlers.turn(body ?? {}, index);
      const text = body?.action === "welcome_lesson" ? WELCOME_TEXT : `Answer to ${String(body?.action)}.`;
      return sse(turnFrames(text));
    }
    if (url.startsWith(ASSESSMENT_URL) && handlers.assessment) {
      return new Response(JSON.stringify(handlers.assessment(url.slice(ASSESSMENT_URL.length), body ?? {})), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url === "/api/rag/api/a2ui/action") {
      return new Response(JSON.stringify(handlers.action?.(body ?? {}) ?? {}), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ detail: "Unknown lesson" }), {
      status: 404,
      headers: { "content-type": "application/json" },
    });
  });
  return {
    calls,
    turns: () => calls.filter((call) => call.url === TURN_URL),
    details: () => calls.filter((call) => call.url === `/api/rag/api/course/lessons/${LESSON.id}`),
  };
}

function memoryStore(initial: LearnerCourseState = emptyState()): LearnerStateStore {
  let state = initial;
  return {
    get: () => state,
    set: (next) => {
      state = next;
    },
  };
}

/** The session with the lesson open, as the studio opens it. */
function renderSession(store: LearnerStateStore = memoryStore()) {
  const hook = renderHook(() => useCourseSession({ store }));
  act(() => hook.result.current.open(LESSON));
  return hook;
}

function latch(): { wait: Promise<void>; open(): void } {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("welcome", () => {
  it("starts the lesson: one welcome_lesson turn to the lesson's route, naming no lesson or step in its body", async () => {
    const api = installApi();
    const { result } = renderSession();
    act(() => result.current.welcome());

    // In the thread at once, labelled as the concept it opens.
    expect(result.current.turns).toHaveLength(1);
    expect(result.current.turns[0]).toMatchObject({
      kind: "welcome_lesson",
      status: "streaming",
      question: "Step 1 of 2: Dividend Discount Intuition",
      streamingText: "",
      adaptiveWidget: null,
      focusConcept: null,
    });
    expect(result.current.busy).toBe(true);

    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns[0]?.answer?.text).toBe(WELCOME_TEXT);
    expect(result.current.turns[0]?.streamingText).toBe("");
    expect(result.current.view?.active_step_id).toBe(STEP_1);
    expect(result.current.busy).toBe(false);
    expect(api.turns()).toHaveLength(1);
    expect(api.turns()[0]?.body).toEqual({
      action: "welcome_lesson",
      session_state: emptyState(),
      history: [],
      session_filters: { module: "foundations-of-finance" },
    });
  });

  it("is asked for once, and answered, when React runs the effect that asks twice (StrictMode's mount, cleanup, mount)", async () => {
    const api = installApi();
    const store = memoryStore();
    let effectRuns = 0;
    const { result } = renderHook(
      () => {
        const session = useCourseSession({ store });
        const { open, welcome } = session;
        // The worst case for "exactly once": the lesson is opened and welcomed by a mount effect, which React's
        // development mode runs, tears down (the session cancels its requests) and runs again.
        useEffect(() => {
          effectRuns += 1;
          open(LESSON);
          welcome();
        }, [open, welcome]);
        return session;
      },
      { wrapper: StrictMode },
    );

    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(effectRuns).toBe(2);
    // One request reached the server, and it is the one that was answered: not zero (the first run's request
    // cancelled, the second run skipped), not two.
    expect(api.turns()).toHaveLength(1);
    expect(api.turns()[0]?.signal?.aborted).toBe(false);
    expect(result.current.turns).toHaveLength(1);
    expect(result.current.turns[0]?.answer?.text).toBe(WELCOME_TEXT);
    expect(result.current.busy).toBe(false);
    // The lesson's blueprint was asked for once, too.
    expect(api.details()).toHaveLength(1);
  });

  it("welcomes only an empty thread, and only the lesson that is open", async () => {
    const api = installApi();
    const { result } = renderSession();
    act(() => result.current.welcome("another-lesson"));
    expect(result.current.turns).toHaveLength(0);

    act(() => {
      result.current.welcome(LESSON.id);
      result.current.welcome(LESSON.id);
      result.current.welcome();
    });
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    act(() => result.current.welcome());
    expect(result.current.turns).toHaveLength(1);
    expect(api.turns()).toHaveLength(1);
  });

  it("cancels its requests when the studio unmounts", async () => {
    const held = latch();
    const api = installApi({ turn: () => sse([["phase", { phase: "generating" }]], held.wait, []) });
    const { result, unmount } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(api.turns()).toHaveLength(1));
    expect(result.current.busy).toBe(true);

    unmount();
    expect(api.turns()[0]?.signal?.aborted).toBe(true);
    held.open();
  });

  it("takes back a turn that a hidden page cancelled, and welcomes again when the page is shown", async () => {
    // Next keeps a page it navigates away from (cacheComponents): hidden in an <Activity>, its effects torn down
    // and its state kept, then set up again when the learner comes back.
    const held = latch();
    const api = installApi({
      turn: (_body, index) =>
        index === 0
          ? sse([["phase", { phase: "generating" }], ["answer_delta", { delta: "Welcome. " }]], held.wait, [])
          : sse(turnFrames(WELCOME_TEXT)),
    });
    const store = memoryStore();
    let mode: "visible" | "hidden" = "visible";
    const { result, rerender } = renderHook(() => useCourseSession({ store }), {
      // (This file has no JSX: the children go in as createElement's argument, which the props' type cannot see.)
      wrapper: ({ children }: { children: ReactNode }) => createElement(Activity, { mode } as ActivityProps, children),
    });
    act(() => {
      result.current.open(LESSON);
      result.current.welcome();
    });
    await waitFor(() => expect(result.current.turns[0]?.streamingText).toBe("Welcome. "));

    mode = "hidden";
    rerender();
    expect(api.turns()[0]?.signal?.aborted).toBe(true);
    await act(async () => held.open());

    mode = "visible";
    rerender();
    // Back on the page (React draws a hidden page's state when it is shown): the cancelled turn did not stay
    // "streaming" for ever with no request behind it. The thread is empty again.
    expect(result.current.turns).toHaveLength(0);
    expect(result.current.busy).toBe(false);
    // What the studio's effects do when they are set up again: open the lesson shown, welcome it if not started.
    act(() => {
      result.current.open(LESSON);
      result.current.welcome();
    });
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns).toHaveLength(1);
    expect(result.current.turns[0]?.answer?.text).toBe(WELCOME_TEXT);
    expect(api.turns()).toHaveLength(2);
    // The blueprint the departure cancelled is asked for again.
    expect(api.details()).toHaveLength(2);
  });

  it("starts an unstarted lesson with the welcome whichever control asks: a step, or a question", async () => {
    const api = installApi();
    const { result } = renderSession();

    // "Start Lesson" and the first step's pill open no step before the lesson has begun: they welcome.
    act(() => result.current.startStep(STEP_1));
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(api.turns().map((call) => call.body?.action)).toEqual(["welcome_lesson"]);

    // Once begun, a step opens as a step.
    act(() => result.current.startStep(STEP_1));
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    expect(api.turns()[1]?.body).toMatchObject({ action: "start_step", step_id: STEP_1 });
  });

  it("welcomes first, then asks, when a question comes before the lesson has begun", async () => {
    const api = installApi();
    const { result } = renderSession();
    act(() => result.current.ask("  What is a dividend?  "));
    await waitFor(() => expect(result.current.turns).toHaveLength(2));
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    expect(api.turns().map((call) => [call.body?.action, call.body?.step_id, call.body?.message])).toEqual([
      ["welcome_lesson", undefined, undefined],
      ["user_message", STEP_1, "What is a dividend?"],
    ]);
    // The question's request carries the welcome as history.
    expect(api.turns()[1]?.body?.history).toEqual([
      { question: "Step 1 of 2: Dividend Discount Intuition", answer: WELCOME_TEXT },
    ]);
  });

  it("follows the step the server chose to teach when the lesson was further along than this browser knew", async () => {
    installApi({ turn: () => sse(turnFrames(WELCOME_TEXT, STEP_2)) });
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns[0]).toMatchObject({
      stepId: STEP_2,
      focusStepId: STEP_2,
      question: "Step 2 of 2: Earnings Growth & Intrinsic Value",
    });
  });
});

describe("a locked lesson", () => {
  it("reads the reason out of the server's refusal", () => {
    expect(lockReasonOf(`lesson ${LESSON.id} is locked. Pass 'Bonds' (>= 75%) or enable Unlock All.`, LESSON.id)).toBe(
      "Pass 'Bonds' (>= 75%) or enable Unlock All.",
    );
    // Another wording is shown as it is, and an empty one still says something.
    expect(lockReasonOf("Finish Course 2 first.", LESSON.id)).toBe("Finish Course 2 first.");
    expect(lockReasonOf(`lesson ${LESSON.id} is locked.`, LESSON.id)).toBe("This lesson is locked.");
  });

  it("keeps the refused welcome out of the thread and gives the reason, until the lesson is welcomed anew", async () => {
    let unlocked = false;
    const api = installApi({
      turn: () =>
        unlocked
          ? sse(turnFrames(WELCOME_TEXT))
          : new Response(JSON.stringify({ detail: `lesson ${LESSON.id} is locked. Pass 'Bonds' first.` }), {
              status: 409,
              headers: { "content-type": "application/json" },
            }),
    });
    const { result } = renderSession();
    expect(result.current.lockedReason).toBeNull();

    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.lockedReason).toBe("Pass 'Bonds' first."));
    // Not a failed turn: the lesson has not begun.
    expect(result.current.turns).toHaveLength(0);
    expect(result.current.busy).toBe(false);
    expect(result.current.view).toBeNull();
    expect(api.turns()).toHaveLength(1);

    unlocked = true;
    act(() => result.current.welcome());
    expect(result.current.lockedReason).toBeNull();
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(api.turns()).toHaveLength(2);
  });

  it("shows any other failure of the welcome as a failed turn, and a 409 of another action too", async () => {
    installApi({
      turn: (body) =>
        new Response(JSON.stringify({ detail: "The tutor is unavailable." }), {
          status: body.action === "welcome_lesson" ? 503 : 409,
          headers: { "content-type": "application/json" },
        }),
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("error"));
    expect(result.current.lockedReason).toBeNull();

    act(() => result.current.startStep(STEP_1));
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("error"));
    expect(result.current.turns[1]?.error?.message).toBe("The tutor is unavailable.");
    expect(result.current.lockedReason).toBeNull();
  });
});

describe("the answer as it streams", () => {
  it("holds the text so far on the turn until the answer frame replaces it", async () => {
    const held = latch();
    const frames = turnFrames(WELCOME_TEXT);
    installApi({ turn: () => sse(frames.slice(0, 4), held.wait, frames.slice(4)) });
    const { result } = renderSession();
    act(() => result.current.welcome());

    // Three pieces arrived: they are the text so far, and there is no answer yet.
    await waitFor(() => expect(result.current.turns[0]?.streamingText).toBe("Welcome. Tutor explains "));
    expect(result.current.turns[0]).toMatchObject({ status: "streaming", answer: null });

    await act(async () => held.open());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns[0]?.answer?.text).toBe(WELCOME_TEXT);
    expect(result.current.turns[0]?.streamingText).toBe("");
  });

  it("keeps what was streamed when the stream ends before the answer, and skips pieces that are not text", async () => {
    installApi({
      turn: () =>
        sse([
          ["answer_delta", { delta: "Half an " }],
          ["answer_delta", { text: "ignored" }],
          ["answer_delta", { delta: 7 }],
          ["answer_delta", { delta: "answer" }],
        ]),
    });
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("error"));
    expect(result.current.turns[0]).toMatchObject({ answer: null, streamingText: "Half an answer" });
    expect(result.current.turns[0]?.error).toMatchObject({ retryable: true });
  });
});

describe("\"I don't understand\"", () => {
  it("asks for a simpler visual of the active step and keeps the turn's adaptive_widget frame", async () => {
    const adaptive = {
      triggered: true,
      reason: "A formula breakdown names every part in plain words.",
      simplification_angle: "formula_parts",
      previous_widget: "CashFlowTimelineChart",
      widget: "FormulaBreakdownCard",
      focus_concept: "Dividend Discount Intuition",
    };
    const api = installApi({
      turn: () => {
        const frames = turnFrames("One part at a time.");
        return sse([...frames.slice(0, -1), ["adaptive_widget", adaptive], ["done", {}]]);
      },
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.stillConfused());

    expect(result.current.turns[0]).toMatchObject({
      kind: "still_confused",
      stepId: STEP_1,
      question: "Can you explain Dividend Discount Intuition more simply?",
    });
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns[0]?.adaptiveWidget).toEqual(adaptive);
    expect(api.turns()[0]?.body).toMatchObject({ action: "still_confused", step_id: STEP_1 });
    expect(api.turns()[0]?.body).not.toHaveProperty("focus_concept");
    expect(api.turns()[0]?.body).not.toHaveProperty("message");
  });

  it("sends the concept it is asked about, tidied and within the server's limit", async () => {
    const api = installApi();
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.stillConfused("  the   growth\nrate g  "));
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(api.turns()[0]?.body).toMatchObject({ action: "still_confused", focus_concept: "the growth rate g" });
    expect(result.current.turns[0]?.question).toBe("Can you explain the growth rate g more simply?");

    act(() => result.current.stillConfused("x".repeat(FOCUS_CONCEPT_MAX_CHARS + 50)));
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    expect(String(api.turns()[1]?.body?.focus_concept)).toHaveLength(FOCUS_CONCEPT_MAX_CHARS);
  });

  it("asks about the same concept again when a failed turn is retried", async () => {
    const api = installApi({
      turn: (_body, index) =>
        index === 0
          ? new Response(JSON.stringify({ detail: "The tutor is unavailable." }), {
              status: 503,
              headers: { "content-type": "application/json" },
            })
          : sse(turnFrames("One part at a time.")),
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.stillConfused("the growth rate g"));
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("error"));
    expect(result.current.turns[0]?.focusConcept).toBe("the growth rate g");

    const failed = result.current.turns[0]?.id ?? "";
    act(() => result.current.retry(failed));
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    expect(api.turns()[1]?.body).toMatchObject({
      action: "still_confused",
      step_id: STEP_1,
      focus_concept: "the growth rate g",
    });
  });

  it("has nothing to simplify before the lesson has begun", () => {
    const api = installApi();
    const { result } = renderSession();
    act(() => result.current.stillConfused());
    expect(result.current.turns).toHaveLength(0);
    expect(api.turns()).toHaveLength(0);
  });

  it("costs the pill, not the turn, when the adaptive_widget frame is of another shape", async () => {
    installApi({
      turn: () => {
        const frames = turnFrames("One part at a time.");
        return sse([...frames.slice(0, -1), ["adaptive_widget", { triggered: "yes" }], ["done", {}]]);
      },
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.stillConfused());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns[0]?.adaptiveWidget).toBeNull();
    expect(result.current.turns[0]?.error).toBeNull();
  });
});

describe("turnLabel", () => {
  it("names what the learner did not understand: the concept, else the step", () => {
    expect(turnLabel(LESSON, "still_confused", STEP_2)).toBe(
      "Can you explain Earnings Growth & Intrinsic Value more simply?",
    );
    expect(turnLabel(LESSON, "still_confused", STEP_2, { focusConcept: "the payout ratio" })).toBe(
      "Can you explain the payout ratio more simply?",
    );
    expect(turnLabel(LESSON, "welcome_lesson", STEP_1)).toBe("Step 1 of 2: Dividend Discount Intuition");
  });
});

describe("the widgets a step has shown", () => {
  const drawn = (focusStepId: string, widget?: string) => ({
    focusStepId,
    surfaceIds: [WIDGETS_SURFACE_ID],
    adaptiveWidget: widget
      ? {
          triggered: true,
          reason: "",
          simplification_angle: "formula_parts" as const,
          previous_widget: "CashFlowTimelineChart" as const,
          widget: widget as "FormulaBreakdownCard",
          focus_concept: "",
        }
      : null,
  });

  it("starts with the step's own widget, before any turn drew one", () => {
    expect(shownWidgetsOf([], LESSON, STEP_1)).toEqual(["CashFlowTimelineChart"]);
    expect(shownWidgetsOf([], LESSON, "no-such-step")).toEqual([]);
    // A turn that failed before its widget was drawn has shown nothing.
    expect(shownWidgetsOf([{ ...drawn(STEP_1, "FormulaBreakdownCard"), surfaceIds: [] }], LESSON, STEP_1)).toEqual([
      "CashFlowTimelineChart",
    ]);
  });

  it("orders them by when each was last shown, without duplicates", () => {
    const turns = [drawn(STEP_1), drawn(STEP_1, "FormulaBreakdownCard"), drawn(STEP_1, "ConceptBreakdownMap")];
    expect(shownWidgetsOf(turns, LESSON, STEP_1)).toEqual([
      "CashFlowTimelineChart",
      "FormulaBreakdownCard",
      "ConceptBreakdownMap",
    ]);
    // The rotation wrapped around: the widget shown again moves to the end.
    expect(shownWidgetsOf([...turns, drawn(STEP_1, "FormulaBreakdownCard")], LESSON, STEP_1)).toEqual([
      "CashFlowTimelineChart",
      "ConceptBreakdownMap",
      "FormulaBreakdownCard",
    ]);
    // An ordinary turn puts the step's own widget back on the stage.
    expect(shownWidgetsOf([...turns, drawn(STEP_1)], LESSON, STEP_1)).toEqual([
      "FormulaBreakdownCard",
      "ConceptBreakdownMap",
      "CashFlowTimelineChart",
    ]);
  });

  it("remembers the actual primary visual without counting its accompanying practice card", async () => {
    const api = installApi({
      turn: () => sse([...turnFrames("Try it.").slice(0, -1), widgetFrame("ValuationCalculator", true), ["done", {}]]),
    });
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    act(() => result.current.stillConfused());
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    expect(api.turns()[1]?.body?.shown_widgets).toEqual(["CashFlowTimelineChart", "ValuationCalculator"]);
  });

  it("counts only the turns since the thread last turned to the step, within the server's limit", () => {
    const turns = [drawn(STEP_1), drawn(STEP_1, "FormulaBreakdownCard"), drawn(STEP_2), drawn(STEP_2, "ConceptQuizCard")];
    expect(shownWidgetsOf(turns, LESSON, STEP_2)).toEqual(["ValuationCalculator", "ConceptQuizCard"]);
    // Back on the first step (a review): what it showed before the lesson moved on is forgotten.
    expect(shownWidgetsOf([...turns, drawn(STEP_1)], LESSON, STEP_1)).toEqual(["CashFlowTimelineChart"]);
    expect(shownWidgetsOf(turns, LESSON, STEP_1)).toEqual(["CashFlowTimelineChart"]);
    const many = Array.from({ length: SHOWN_WIDGETS_MAX + 5 }, (_, index) => drawn(STEP_1, `Widget${index}`));
    const listed = shownWidgetsOf(many, LESSON, STEP_1);
    expect(listed).toHaveLength(SHOWN_WIDGETS_MAX);
    expect(listed.at(-1)).toBe(`Widget${SHOWN_WIDGETS_MAX + 4}`);
  });

  /** A course API whose still_confused turns show `simpler[n]` on the nth press, and draw a widget on every turn. */
  function installRotation(simpler: readonly string[]) {
    let presses = 0;
    return installApi({
      turn: (body) => {
        const active = body.action === "advance_step" ? STEP_2 : String(body.step_id ?? STEP_1);
        const frames = turnFrames(`Answer to ${String(body.action)}.`, active).slice(0, -1);
        if (body.action !== "still_confused") {
          return sse([...frames, widgetFrame(active === STEP_2 ? "ValuationCalculator" : "CashFlowTimelineChart"), ["done", {}]]);
        }
        const shown = (body.shown_widgets ?? []) as string[];
        const widget = simpler[presses++ % simpler.length] ?? "";
        return sse([...frames, adaptiveFrame(shown.at(-1) ?? "", widget), widgetFrame(), ["done", {}]]);
      },
    });
  }

  it("sends them with every \"I don't understand\", so two presses in a row ask for different visuals", async () => {
    const api = installRotation(["FormulaBreakdownCard", "ConceptBreakdownMap"]);
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    for (const index of [1, 2, 3]) {
      act(() => result.current.stillConfused());
      await waitFor(() => expect(result.current.turns[index]?.status).toBe("done"));
    }

    expect(api.turns()[1]?.body?.shown_widgets).toEqual(["CashFlowTimelineChart"]);
    expect(api.turns()[2]?.body?.shown_widgets).toEqual(["CashFlowTimelineChart", "FormulaBreakdownCard"]);
    // The third press follows a wrapped rotation: the widget shown again is the most recent one.
    expect(api.turns()[3]?.body?.shown_widgets).toEqual([
      "CashFlowTimelineChart",
      "FormulaBreakdownCard",
      "ConceptBreakdownMap",
    ]);
    for (const call of api.turns()) expect(LessonTurnRequestSchema.safeParse(call.body).success).toBe(true);
    // Only a still_confused turn carries the list.
    expect(api.turns()[0]?.body).not.toHaveProperty("shown_widgets");
    act(() => result.current.ask("Why discount at all?"));
    await waitFor(() => expect(result.current.turns[4]?.status).toBe("done"));
    expect(api.turns()[4]?.body).not.toHaveProperty("shown_widgets");
  });

  it("starts the list again when the step changes", async () => {
    const api = installRotation(["FormulaBreakdownCard"]);
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    act(() => result.current.stillConfused());
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    act(() => result.current.advance());
    await waitFor(() => expect(result.current.turns[2]?.status).toBe("done"));
    expect(result.current.view?.active_step_id).toBe(STEP_2);

    act(() => result.current.stillConfused());
    await waitFor(() => expect(result.current.turns[3]?.status).toBe("done"));
    expect(api.turns()[3]?.body).toMatchObject({ step_id: STEP_2, shown_widgets: ["ValuationCalculator"] });
    act(() => result.current.stillConfused());
    await waitFor(() => expect(result.current.turns[4]?.status).toBe("done"));
    expect(api.turns()[4]?.body?.shown_widgets).toEqual(["ValuationCalculator", "FormulaBreakdownCard"]);
  });

  it("does not count a press whose turn failed: the retry asks with the same list", async () => {
    const api = installApi({
      turn: (body, index) =>
        index === 1
          ? new Response(JSON.stringify({ detail: "The tutor is unavailable." }), { status: 503 })
          : sse([...turnFrames(`Answer to ${String(body.action)}.`).slice(0, -1), widgetFrame(), ["done", {}]]),
    });
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    act(() => result.current.stillConfused());
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("error"));
    act(() => result.current.retry(result.current.turns[1]?.id ?? ""));
    await waitFor(() => expect(result.current.turns[2]?.status).toBe("done"));
    expect(api.turns()[2]?.body?.shown_widgets).toEqual(api.turns()[1]?.body?.shown_widgets);
    expect(api.turns()[2]?.body?.shown_widgets).toEqual(["CashFlowTimelineChart"]);
  });
});

describe("a piece that takes back the text so far", () => {
  it("starts the streamed text again from the piece that says so", async () => {
    const held = latch();
    installApi({
      turn: () =>
        sse(
          [
            ["answer_delta", { delta: "Bad" }],
            ["answer_delta", { delta: " first" }],
            ["answer_delta", { delta: "", reset: true }],
            ["answer_delta", { delta: "Good" }],
          ],
          held.wait,
          [
            ["answer_delta", { delta: "Better ", reset: true }],
            ["answer_delta", { delta: "answer" }],
          ],
        ),
    });
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.streamingText).toBe("Good"));

    await act(async () => held.open());
    // The stream ends before its answer: what is kept is the text since the last reset, nothing before it.
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("error"));
    expect(result.current.turns[0]?.streamingText).toBe("Better answer");
  });

  it("still gives way to the answer frame's text in one step", async () => {
    installApi({
      turn: () => {
        const frames = turnFrames("The accepted answer.");
        return sse([["answer_delta", { delta: "A rejected attempt." }], ["answer_delta", { delta: "", reset: true }], ...frames]);
      },
    });
    const { result } = renderSession();
    act(() => result.current.welcome());
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(result.current.turns[0]).toMatchObject({ streamingText: "", answer: { text: "The accepted answer." } });
  });
});

describe("a graded mastery test", () => {
  const ASSESSMENT_ID = fixtures.assessment_generate.assessment.assessment_id;
  const JOURNEY = fixtures.journey_get.journey as CourseJourneySummary;

  /** The session with the lesson's test generated, over a store that records what it is told to keep. */
  async function readyExam(grade: Record<string, unknown>) {
    const api = installApi({
      assessment: (path) => (path === "/generate" ? fixtures.assessment_generate : grade),
    });
    const kept: { args: unknown[]; examStatus: string | undefined }[] = [];
    const mastered = vi.fn();
    const store: LearnerStateStore = {
      get: () => startedState(),
      set: (...args) => {
        kept.push({ args, examStatus: hook.result.current.exam?.status });
      },
    };
    const hook = renderHook(() => useCourseSession({ store, onLessonMastered: mastered }));
    act(() => hook.result.current.open(LESSON));
    act(() => hook.result.current.startExam());
    await waitFor(() => expect(hook.result.current.exam?.status).toBe("ready"));
    return { api, kept, mastered, result: hook.result };
  }

  it("pauses a test for the question's practice step and replaces its form on return", async () => {
    const question = fixtures.assessment_generate.assessment.questions[0]!;
    const api = installApi({
      turn: () => sse(turnFrames("Practice with different numbers.", STEP_2)),
      assessment: (_path, body) => ({
        ...fixtures.assessment_generate,
        assessment: {
          ...fixtures.assessment_generate.assessment,
          assessment_id: body.replaces_assessment_id ? "fresh-form" : ASSESSMENT_ID,
          questions: [{ ...question, remediation_step_id: STEP_2 }],
        },
      }),
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.startExam());
    await waitFor(() => expect(result.current.exam?.status).toBe("ready"));

    act(() => result.current.practiceAssessmentQuestion(question.id));
    expect(result.current.exam).toBeNull();
    expect(result.current.assessmentPractice).toEqual({ assessmentId: ASSESSMENT_ID, stepId: STEP_2 });
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("done"));
    expect(api.turns()[0]?.body).toMatchObject({ action: "start_step", step_id: STEP_2 });

    act(() => result.current.startExam());
    await waitFor(() => expect(result.current.exam?.assessment?.assessment_id).toBe("fresh-form"));
    expect(result.current.assessmentPractice).toBeNull();
    expect(api.calls.filter((call) => call.url === `${ASSESSMENT_URL}/generate`).at(-1)?.body)
      .toMatchObject({ lesson_id: LESSON.id, replaces_assessment_id: ASSESSMENT_ID });
  });

  it("keeps the state and the journey the server stored before the result shows, as already saved", async () => {
    const grade = { ...fixtures.assessment_grade, journey: JOURNEY, persisted: true };
    const { kept, mastered, result } = await readyExam(grade);
    act(() => result.current.submitExam(ASSESSMENT_ID, []));
    await waitFor(() => expect(result.current.exam?.status).toBe("graded"));

    const parsed = AssessmentGradeResponseSchema.parse(grade);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.args).toEqual([parsed.updated_state, parsed.journey, { persisted: true }]);
    // The store had the journey while the test was still being graded: the result never shows without it.
    expect(kept[0]?.examStatus).toBe("grading");
    expect(result.current.exam?.result).toEqual(parsed.result);
    expect(mastered).toHaveBeenCalledTimes(parsed.result.passed ? 1 : 0);
  });

  it("leaves the saving to the store when the server does not say it stored the result", async () => {
    // A server that predates the two fields, whatever the captured response carries.
    const older = Object.fromEntries(
      Object.entries(fixtures.assessment_grade).filter(([key]) => key !== "journey" && key !== "persisted"),
    );
    const { kept, result } = await readyExam(older);
    act(() => result.current.submitExam(ASSESSMENT_ID, []));
    await waitFor(() => expect(result.current.exam?.status).toBe("graded"));
    expect(kept).toHaveLength(1);
    expect(kept[0]?.args).toEqual([
      AssessmentGradeResponseSchema.parse(older).updated_state,
      undefined,
      { persisted: false },
    ]);
  });

  it("reads a server that keeps no progress (persisted false) the same way", async () => {
    const { kept, result } = await readyExam({ ...fixtures.assessment_grade, journey: JOURNEY, persisted: false });
    act(() => result.current.submitExam(ASSESSMENT_ID, []));
    await waitFor(() => expect(result.current.exam?.status).toBe("graded"));
    expect(kept[0]?.args.slice(1)).toEqual([JOURNEY, { persisted: false }]);
  });
});

describe("retrying a shared experiment", () => {
  const interaction = {
    widget_name: "CashFlowTimelineChart" as const,
    interaction_type: "slider_change" as const,
    summary: "Raised the discount rate to 12%.",
    inputs: { discountRate: 12 },
    outputs: { npv: 41.2 },
    baseline_outputs: { npv: 58.9 },
    lesson_id: LESSON.id,
    step_id: STEP_1,
  };

  it("sends the same experiment again when the turn that carried it failed", async () => {
    const api = installApi({
      turn: (body, index) =>
        index === 0
          ? new Response(JSON.stringify({ detail: "The tutor is unavailable." }), { status: 503 })
          : sse(turnFrames(`Answer to ${String(body.action)}.`)),
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.reportInteraction(STEP_1, interaction));
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("error"));

    act(() => result.current.retry(result.current.turns[0]?.id ?? ""));
    await waitFor(() => expect(result.current.turns[1]?.status).toBe("done"));
    expect(result.current.turns[1]).toMatchObject({ kind: "widget_interaction", question: interaction.summary });
    expect(api.turns()[1]?.body).toMatchObject({ action: "widget_interaction", step_id: STEP_1, widget_interaction: interaction });
    expect(api.turns()[1]?.body?.widget_interaction).toEqual(api.turns()[0]?.body?.widget_interaction);
  });

  it("forgets the experiments of a lesson that was closed, and retries nothing for a turn it does not know", async () => {
    const api = installApi({
      turn: () => new Response(JSON.stringify({ detail: "The tutor is unavailable." }), { status: 503 }),
    });
    const { result } = renderSession(memoryStore(startedState()));
    act(() => result.current.reportInteraction(STEP_1, interaction));
    await waitFor(() => expect(result.current.turns[0]?.status).toBe("error"));
    const failed = result.current.turns[0]?.id ?? "";
    act(() => result.current.close());
    act(() => result.current.open(LESSON));
    act(() => result.current.retry(failed));
    expect(result.current.turns).toHaveLength(0);
    expect(api.turns()).toHaveLength(1);
  });
});
