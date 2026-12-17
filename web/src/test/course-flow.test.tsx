// Lesson Flow integration tests (SPEC M7; v2 SPEC 9.2): the real studio, hooks, A2UI surfaces and widgets against
// a fake course backend behind fetch. The fake keeps a small lesson state machine shaped like ragbot/course/fsm.py
// and the journey's locks, so every request the studio makes is answered the way the course API would: a lesson
// turn streams its answer in pieces, the welcome of a locked lesson is refused, a confused learner gets a simpler
// widget.

import { Activity, StrictMode } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSplitRatioMemoryCache } from "@/components/studio/ResizableSplitPane";
import { RagWorkspace } from "@/components/workspace/RagWorkspace";
import { ProgressTestAuth, PROGRESS_TEST_USER_ID } from "./progressAuth";
import {
  CUSTOM_CATALOG_ID,
  LessonTurnRequestSchema,
  WIDGETS_SURFACE_ID,
  type AssessmentAnswer,
  type AssessmentResult,
  type CourseJourneySummary,
  type LearnerCourseState,
  type LessonProgress,
} from "@/lib/a2ui/schemas";
import { COURSE_MODULES, findLesson } from "@/lib/curriculum/curriculum";
import {
  LEGACY_PROGRESS_STORAGE_KEY,
  progressStorageKey,
  learnerStateOf,
  PROGRESS_SYNC_DELAY_MS,
  resetProgressMemoryCache,
  useCourseProgress,
} from "@/lib/curriculum/useCourseProgress";
import fixtures from "./fixtures/course-api-responses.json";

// Course 3, Lesson 5 (the lesson web/src/test/fixtures/course-api-responses.json was captured for): a
// CashFlowTimelineChart opens it, as the mocked widget below.
const USER_KEY = progressStorageKey(PROGRESS_TEST_USER_ID);
const LESSON = "fin-05-equity-and-option-basics";
const NEXT_LESSON = "fin-06-inflation-rates-currencies";
const STEPS = [1, 2, 3, 4].map((n) => `${LESSON}--s${n}`);
const EXAM = `${LESSON}--exam`;
const STEP_TITLES = [
  "Dividend Discount Intuition",
  "Earnings Growth & Intrinsic Value",
  "Calls, Puts & Asymmetric Upside",
  "Equity as an Option",
];
const EXPERIMENT = "Push the discount rate to 14% and watch the terminal value shrink.";
const TAKEAWAY = "Value is the present value of expected cash flows.";
const ASSESSMENT_ID = fixtures.assessment_generate.assessment.assessment_id;
/** Why the journey keeps a lesson locked, as the server words it. */
const LOCK_REASON = "Pass 'Bonds, Yields & Credit Spreads' (>= 75%) or enable Unlock All to start this lesson.";
const NEXT_LOCK_REASON = "Pass 'Equity & Option Basics' (>= 75%) or enable Unlock All to start this lesson.";
/** The simpler widget the tutor swaps in for a confused learner, and the concept its own button asks about. */
const SIMPLER_TITLE = "The dividend formula, one part at a time";
const SIMPLER_BUTTON = "Still stuck? Show one part at a time";
const WIDGET_FOCUS = "Why a higher growth rate lowers the divisor";

// ── The fake course backend ────────────────────────────────────────────────

type Request = { url: string; method: string; body: Record<string, unknown> | null };

type ServerOptions = {
  /** The server keeps progress (and `serverState` is the learner's). */
  persisted?: boolean;
  serverState?: LearnerCourseState;
  /** Lessons the journey keeps locked until Unlock All is on. */
  locked?: string[];
  /** GET /course/journey fails: the studio cannot learn which lessons are locked. */
  journeyDown?: boolean;
  /** GET /course/journey waits for `releaseJourney()`. */
  holdJourney?: boolean;
  /** POST /course/preferences fails. */
  preferencesDown?: boolean;
  /** POST /course/assessment/grade stores the graded state itself: it answers `journey` and `persisted: true`. */
  gradePersists?: boolean;
};

type FakeServer = {
  requests: Request[];
  /** Every request to one path (the part after /api/rag/api), in order. */
  calls(path: string): Request[];
  persisted: boolean;
  /** Answers the journey that `holdJourney` kept waiting. */
  releaseJourney(): void;
  /**
   * Makes every lesson turn asked for from now on stop mid-answer (half of its text streamed, nothing else yet)
   * until the returned function is called.
   */
  holdTurns(): () => void;
};

/** A promise to wait on, and the function that ends the wait. */
function latch(): { wait: Promise<void>; open(): void } {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

function stepsOf(lessonId: string): string[] {
  return findLesson(lessonId)?.unit.steps.map((step) => step.id) ?? [];
}

function examOf(lessonId: string): string {
  return findLesson(lessonId)?.unit.examStepId ?? `${lessonId}--exam`;
}

function stepTitle(lessonId: string, stepId: string): string {
  return findLesson(lessonId)?.unit.steps.find((step) => step.id === stepId)?.title ?? stepId;
}

function newLesson(lessonId: string = LESSON): LessonProgress {
  return {
    lesson_id: lessonId,
    status: "not_started",
    active_step_id: null,
    steps: Object.fromEntries(
      stepsOf(lessonId).map((id) => [
        id,
        {
          status: "locked",
          interaction_count: 0,
          visited: false,
          misconception_tags: [],
          check_status: "pending",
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
}

function lessonOf(state: LearnerCourseState, lessonId: string = LESSON): LessonProgress {
  return structuredClone(state.lessons[lessonId] ?? newLesson(lessonId));
}

function withLesson(state: LearnerCourseState, lesson: LessonProgress): LearnerCourseState {
  return { ...state, lessons: { ...state.lessons, [lesson.lesson_id]: lesson }, last_lesson_id: lesson.lesson_id };
}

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

/**
 * Why a lesson is locked for a state, or null when it is open, like the journey's unlock policy: Unlock All opens
 * everything, the next lesson opens once this one is mastered, and `locked` lessons wait for Unlock All.
 */
function lockReasonFor(state: LearnerCourseState, lessonId: string, locked: ReadonlySet<string>): string | null {
  if (state.unlock_all_mode) return null;
  if (lessonId === NEXT_LESSON) return state.lessons[LESSON]?.mastered ? null : NEXT_LOCK_REASON;
  return locked.has(lessonId) ? LOCK_REASON : null;
}

/**
 * The journey the server works out from a state: the captured one, with the state's Unlock All and mastery count,
 * and the course of the lesson under test (the captured journey lists Courses 1 and 2 only).
 */
function journeyOf(state: LearnerCourseState, locked: ReadonlySet<string>): CourseJourneySummary {
  const captured = fixtures.journey_get.journey as CourseJourneySummary;
  const mastered = Object.values(state.lessons).filter((lesson) => lesson.mastered).length;
  const lessons = [LESSON, NEXT_LESSON].map((lessonId, index) => {
    const reason = lockReasonFor(state, lessonId, locked);
    const saved = state.lessons[lessonId];
    return {
      lesson_id: lessonId,
      course_slug: "foundations-of-finance",
      order: 5 + index,
      unlocked: reason === null,
      mastered: saved?.mastered ?? false,
      status: saved?.status ?? ("not_started" as const),
      lock_reason: reason,
    };
  });
  return {
    ...captured,
    learner_id: state.learner_id,
    unlock_all_mode: state.unlock_all_mode,
    mastered_lessons: mastered,
    courses: [
      ...captured.courses,
      {
        slug: "foundations-of-finance",
        code: "FIN-103",
        title: "Foundations of Finance",
        order: 3,
        unlocked: true,
        completed: false,
        mastered_lessons: lessons.filter((lesson) => lesson.mastered).length,
        total_lessons: lessons.length,
        next_lesson_id: lessons.find((lesson) => !lesson.mastered)?.lesson_id ?? null,
        lock_reason: null,
        lessons,
      },
    ],
  };
}

/**
 * The lesson after a turn action, like LessonFSM: the welcome starts it (once), then start, explore, advance (the
 * last unlocks the exam), review. "I don't understand" changes nothing.
 */
function applyTurn(lesson: LessonProgress, action: string, stepId: string): LessonProgress {
  const steps = stepsOf(lesson.lesson_id);
  const step = lesson.steps[stepId];
  if (!step) return lesson;
  switch (action) {
    case "welcome_lesson":
    case "start_step":
      if (lesson.status === "not_started") lesson.status = "in_progress";
      if (step.status === "locked") step.status = "active";
      step.visited = true;
      lesson.active_step_id = stepId;
      break;
    case "widget_interaction":
      if (step.status === "active") step.status = "interacted";
      step.interaction_count += 1;
      break;
    case "advance_step": {
      step.status = "completed";
      const next = steps[steps.indexOf(stepId) + 1];
      const nextStep = next ? lesson.steps[next] : undefined;
      if (next && nextStep) {
        if (nextStep.status === "locked") nextStep.status = "active";
        nextStep.visited = true;
        lesson.active_step_id = next;
      } else {
        lesson.active_step_id = examOf(lesson.lesson_id);
        lesson.exam_unlocked = true;
        lesson.status = "ready_for_exam";
      }
      break;
    }
    case "remediate":
      step.status = "active";
      lesson.active_step_id = stepId;
      break;
    default:
      break;
  }
  return lesson;
}

function lessonStateFrame(state: LearnerCourseState, lessonId: string, locked: ReadonlySet<string>) {
  const lesson = lessonOf(state, lessonId);
  const steps = stepsOf(lessonId);
  const exam = examOf(lessonId);
  const active = lesson.active_step_id;
  const activeStatus = active ? lesson.steps[active]?.status : undefined;
  const index = active ? steps.indexOf(active) : -1;
  return {
    lesson_id: lessonId,
    active_step_id: active,
    lesson_status: lesson.status,
    step_statuses: {
      ...Object.fromEntries(steps.map((id) => [id, lesson.steps[id]?.status ?? "locked"])),
      [exam]: lesson.exam_unlocked ? "active" : "locked",
    },
    can_advance: index >= 0,
    exam_unlocked: lesson.exam_unlocked,
    next_step_id: index >= 0 ? (steps[index + 1] ?? exam) : null,
    guided_experiment: activeStatus === "active" ? EXPERIMENT : null,
    key_takeaway: TAKEAWAY,
    world_context: "",
    active_detour: null,
    active_step_check_status: "pending",
    warmup_pending: false,
    state,
    journey: journeyOf(state, locked),
  };
}

/** The step's widget: a CashFlowTimelineChart with a Discount rate slider and "Share with Tutor". */
function widgetMessages(stepId: string) {
  return [
    { version: "1.0", createSurface: { surfaceId: WIDGETS_SURFACE_ID, catalogId: CUSTOM_CATALOG_ID } },
    {
      version: "1.0",
      updateComponents: {
        surfaceId: WIDGETS_SURFACE_ID,
        components: [
          {
            id: "root",
            component: "CashFlowTimelineChart",
            title: `Timeline for ${stepId}`,
            subtitle: "Two forecast years and a terminal value",
            unit: "$m",
            discountRate: 10,
            terminalGrowth: 2,
            initialOutflow: 500,
            periods: [
              { year: 1, label: "Year 1", cashFlow: 100 },
              { year: 2, label: "Year 2", cashFlow: 110 },
              { year: 3, label: "Year 3", cashFlow: 120, isTerminal: true },
            ],
            experimentPrompt: EXPERIMENT,
            sourceChunkIds: ["chunk-dcf-1"],
          },
        ],
      },
    },
  ];
}

/**
 * The widget a confused learner gets in the step's place: a FormulaBreakdownCard, and a button that asks for a
 * simpler one still (the request_simpler_widget action).
 */
function simplerWidgetMessages(lessonId: string, stepId: string) {
  return [
    { version: "1.0", createSurface: { surfaceId: WIDGETS_SURFACE_ID, catalogId: CUSTOM_CATALOG_ID } },
    {
      version: "1.0",
      updateComponents: {
        surfaceId: WIDGETS_SURFACE_ID,
        components: [
          { id: "root", component: "Column", children: ["formula", "simpler"] },
          {
            id: "formula",
            component: "FormulaBreakdownCard",
            title: SIMPLER_TITLE,
            latex: "P_0 = \\frac{D_1}{r - g}",
            plainSummary: "Next year's dividend, divided by what the return asks for beyond growth.",
            variables: [
              { symbol: "D_1", name: "Next dividend", meaning: "The cash paid next year", unit: "$", exampleValue: 4.08 },
            ],
            workedExample: "",
            sourceChunkIds: ["chunk-dcf-1"],
          },
          {
            id: "simpler",
            component: "Button",
            child: "simpler_label",
            variant: "primary",
            action: { event: { name: "request_simpler_widget", context: { lessonId, stepId } } },
          },
          { id: "simpler_label", component: "Text", text: SIMPLER_BUTTON },
        ],
      },
    },
  ];
}

/** The pieces a tutor's answer streams in (answer_delta): word by word, as the offline tutor sends it. */
function wordChunks(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [];
}

/**
 * An SSE response of `frames`. With `hold`, the frames from `holdAt` on wait for it, so a test can look at the
 * studio mid-stream.
 */
function sseResponse(frames: Array<[string, unknown]>, hold?: { at: number; wait: Promise<void> }): Response {
  const encoder = new TextEncoder();
  const encode = ([event, data]: [string, unknown]) =>
    encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const first = hold ? frames.slice(0, hold.at) : frames;
        for (const frame of first) controller.enqueue(encode(frame));
        if (hold) {
          await hold.wait;
          for (const frame of frames.slice(hold.at)) controller.enqueue(encode(frame));
        }
        controller.close();
      } catch {
        // The studio stopped reading (it cancelled the request): nothing more to send.
      }
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** A graded test: a pass when question 1 is answered "d" (the fixture's correct option), else a review of step 1. */
function gradeOf(answers: AssessmentAnswer[]): AssessmentResult {
  const base = fixtures.assessment_grade.result as AssessmentResult;
  const passed = answers.find((answer) => answer.question_id === "q1")?.selected_option_id === "d";
  return {
    ...base,
    score: passed ? 1 : 0.2,
    passed,
    correct_count: passed ? 5 : 1,
    total_count: 5,
    question_results: base.question_results.map((item) => ({ ...item, correct: passed || item.question_id === "q2" })),
    remediation_step_ids: passed ? [] : [STEPS[0] ?? ""],
    remediation_summary: passed ? "" : "Revisit how the discount rate must match the cash flow.",
  };
}

const CHAT_ANSWER = {
  text: "Open Q&A answer about the cost of capital.",
  refusal: false,
  model: "offline",
  prompt_version: "v1",
  used_indices: [],
  usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1, reasoning_tokens: 0, cost_usd: null },
};

const TURN_PATH = /^\/course\/lessons\/([^/]+)\/turn$/;

let seededServerState: LearnerCourseState | undefined;

function installServer(options: ServerOptions = {}): FakeServer {
  const journeyLatch = options.holdJourney ? latch() : null;
  let turnHold: Promise<void> | null = null;
  const server: FakeServer = {
    requests: [],
    calls: (path) => server.requests.filter((request) => request.url.split("?")[0] === `/api/rag/api${path}`),
    persisted: options.persisted ?? false,
    releaseJourney: () => journeyLatch?.open(),
    holdTurns: () => {
      const held = latch();
      turnHold = held.wait;
      return () => {
        turnHold = null;
        held.open();
      };
    },
  };
  const serverState = () => options.serverState ?? seededServerState ?? emptyState();
  const locked: ReadonlySet<string> = new Set(options.locked ?? []);

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    server.requests.push({ url, method, body });
    const path = url.split("?")[0]?.replace("/api/rag/api", "") ?? "";

    if (path === "/course/journey") {
      if (journeyLatch) await journeyLatch.wait;
      if (options.journeyDown) return jsonResponse({ detail: "The course journey is unavailable." }, 503);
      return jsonResponse({
        journey: journeyOf(serverState(), locked),
        state: serverState(),
        persisted: server.persisted,
        storage_backend: server.persisted ? "sqlite" : "none",
      });
    }
    if (path === "/course/progress") {
      const state = method === "POST" ? (body?.state as LearnerCourseState) : serverState();
      return jsonResponse({ persisted: server.persisted, state, journey: journeyOf(state, locked) });
    }
    if (path === "/course/preferences") {
      if (options.preferencesDown) return jsonResponse({ detail: "Preferences are unavailable." }, 503);
      const state = {
        ...((body?.session_state as LearnerCourseState | undefined) ?? serverState()),
        unlock_all_mode: body?.unlock_all_mode === true,
      };
      return jsonResponse({ state, journey: journeyOf(state, locked), persisted: server.persisted });
    }

    // POST /api/course/lessons/{id}/turn: the lesson is in the path, and the body allows nothing it does not know
    // (LessonTurnRequest forbids extra fields, so a stray lesson_id is a 422).
    const turn = TURN_PATH.exec(path);
    if (turn && method === "POST") {
      const lessonId = decodeURIComponent(turn[1] ?? "");
      const parsed = LessonTurnRequestSchema.safeParse(body);
      if (!parsed.success || stepsOf(lessonId).length === 0) {
        return jsonResponse({ detail: "The turn request is not valid." }, 422);
      }
      const request = parsed.data;
      const state = request.session_state ?? serverState();
      const before = lessonOf(state, lessonId);
      if (request.action === "welcome_lesson") {
        // The one action checked against the journey's locks, with the state the request carries.
        const reason = lockReasonFor(state, lessonId, locked);
        if (reason) return jsonResponse({ detail: `lesson ${lessonId} is locked. ${reason}` }, 409);
      } else if (!request.step_id) {
        return jsonResponse({ detail: "step_id is required for this action." }, 422);
      }
      const stepId = request.step_id ?? before.active_step_id ?? stepsOf(lessonId)[0] ?? "";
      const next = withLesson(state, applyTurn(before, request.action, stepId));
      const view = lessonStateFrame(next, lessonId, locked);
      const title = stepTitle(lessonId, stepId);
      // A confused learner: the button's own action, or a question the tutor reads confusion in.
      const adapting =
        request.action === "still_confused" ||
        (request.action === "user_message" && /confus|don't understand/i.test(request.message ?? ""));
      const focus = request.focus_concept || title;
      const text = adapting
        ? `A simpler look at ${focus}: one ingredient at a time.`
        : request.action === "widget_interaction"
          ? `You moved the discount rate in ${title}: distant cash flows lose the most value.`
          : request.action === "user_message"
            ? `Patient answer to "${String(request.message)}".`
            : `Tutor explains ${title}.`;
      const pieces = wordChunks(text);
      const widgetStep = view.active_step_id && view.active_step_id !== examOf(lessonId) ? view.active_step_id : stepId;
      const frames: Array<[string, unknown]> = [
        ["phase", { phase: "retrieving" }],
        ["phase", { phase: "generating" }],
        ...pieces.map((delta): [string, unknown] => ["answer_delta", { delta }]),
        // An adaptive turn suggests no experiment: the simpler widget is the whole point.
        ["lesson_state", adapting ? { ...view, guided_experiment: null } : view],
        [
          "answer",
          {
            ...fixtures.answer,
            text,
            key_takeaway: TAKEAWAY,
            next_action_hint: "Try the widget, then share what you found.",
            confusion_detected: adapting,
          },
        ],
        ["phase", { phase: "composing_ui" }],
        ...(adapting
          ? ([["adaptive_widget", { ...fixtures.adaptive_widget, focus_concept: focus }]] as Array<[string, unknown]>)
          : []),
        [
          "a2ui",
          {
            surfaceId: WIDGETS_SURFACE_ID,
            messages: adapting ? simplerWidgetMessages(lessonId, stepId) : widgetMessages(widgetStep),
          },
        ],
        ["done", {}],
      ];
      // Held: the two phases and the first half of the text, then nothing until the test lets go.
      return sseResponse(frames, turnHold ? { at: 2 + Math.ceil(pieces.length / 2), wait: turnHold } : undefined);
    }

    if (path === `/course/lessons/${LESSON}`) return jsonResponse(fixtures.lesson_detail);
    if (path.startsWith("/course/lessons/")) return jsonResponse({ detail: "Unknown lesson" }, 404);
    if (path === "/corpus/facets") return jsonResponse({ modules: [], source_kinds: ["slide", "transcript", "image"] });

    if (path === "/a2ui/action") {
      const action = (body?.action ?? {}) as { name: string; context: Record<string, unknown> };
      const context = action.context;
      const lessonId = String(context.lessonId);
      const courseAction = (() => {
        switch (action.name) {
          case "report_widget_interaction":
            return {
              type: "report_widget_interaction",
              lesson_id: lessonId,
              step_id: String(context.stepId),
              widget_interaction: {
                widget_name: context.widget,
                interaction_type: context.interactionType,
                summary: context.summary,
                inputs: context.inputs,
                outputs: context.outputs,
                baseline_outputs: context.baselineOutputs ?? {},
              },
            };
          case "submit_lesson_assessment":
            return {
              type: "submit_lesson_assessment",
              lesson_id: lessonId,
              assessment_id: String(context.assessmentId),
              answers: (context.answers as Array<Record<string, unknown>>).map((answer) => ({
                question_id: answer.questionId,
                selected_option_id: answer.selectedOptionId ?? null,
                numeric_value: answer.numericValue ?? null,
              })),
            };
          case "request_simpler_widget":
            // v2 SPEC 7.3: it comes back as the turn action it is, with the concept to simplify.
            return {
              type: "still_confused",
              lesson_id: lessonId,
              step_id: String(context.stepId),
              focus_concept: WIDGET_FOCUS,
            };
          case "remediate_concept":
          case "advance_lesson_step":
            return { type: action.name, lesson_id: lessonId, step_id: String(context.stepId) };
          case "start_lesson_assessment":
            return { type: action.name, lesson_id: lessonId };
          default:
            return null;
        }
      })();
      return jsonResponse({ messages: [], follow_up_question: null, filter: null, course_action: courseAction });
    }

    if (path === "/course/assessment/generate") {
      const lesson = lessonOf((body?.session_state as LearnerCourseState | undefined) ?? serverState());
      if (!lesson.exam_unlocked) return jsonResponse({ detail: "Finish every concept step first." }, 409);
      return jsonResponse(fixtures.assessment_generate);
    }

    if (path === "/course/assessment/grade") {
      const state = (body?.session_state as LearnerCourseState | undefined) ?? serverState();
      const result = gradeOf(body?.answers as AssessmentAnswer[]);
      const lesson = lessonOf(state);
      lesson.attempts += 1;
      lesson.last_score = result.score;
      lesson.best_score = Math.max(lesson.best_score, result.score);
      if (result.passed) {
        lesson.mastered = true;
        lesson.status = "passed";
        lesson.remediation_step_ids = [];
        for (const id of STEPS) {
          const step = lesson.steps[id];
          if (step) step.status = "completed";
        }
      } else {
        lesson.status = "needs_remediation";
        lesson.remediation_step_ids = result.remediation_step_ids;
        lesson.remediation_summary = result.remediation_summary;
        const weak = lesson.steps[STEPS[0] ?? ""];
        if (weak) weak.status = "needs_review";
      }
      const updated = withLesson(state, lesson);
      // A server that keeps progress stores the graded state before it answers, and sends the journey after it.
      // One that keeps none (or predates that) answers the graded state alone: the journey follows the next save.
      return jsonResponse({
        result,
        updated_state: updated,
        next_lesson_id: result.passed ? NEXT_LESSON : null,
        ...(options.gradePersists ? { journey: journeyOf(updated, locked), persisted: true } : {}),
      });
    }

    if (path === "/chat/stream") {
      return sseResponse([
        ["phase", { phase: "retrieving" }],
        ["answer", CHAT_ANSWER],
        ["done", {}],
      ]);
    }
    return jsonResponse({ detail: `No fake route for ${path}` }, 404);
  });
  return server;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function stepTrigger(): HTMLElement {
  return screen.getByTestId("lesson-step-trigger");
}

function openStepPopover() {
  const trigger = stepTrigger();
  if (trigger.getAttribute("aria-expanded") !== "true") {
    fireEvent.click(trigger);
  }
  const popoverId = trigger.getAttribute("aria-controls");
  const dialogEl = popoverId ? document.getElementById(popoverId) : null;
  if (!dialogEl) throw new Error("LessonStepPopover dialog is not rendered");
  return {
    dialog: within(dialogEl),
    nav: within(within(dialogEl).getByRole("navigation", { name: "Lesson steps" })),
  };
}

function closeStepPopover() {
  const trigger = screen.queryByTestId("lesson-step-trigger");
  if (trigger?.getAttribute("aria-expanded") === "true") {
    fireEvent.click(trigger);
  }
}

/** Opens the LessonStepPopover, inspects `nav[aria-label="Lesson steps"]`, and closes it cleanly. */
function withStepNav<T>(
  fn: (nav: ReturnType<typeof within>, dialog: ReturnType<typeof within>) => T,
): T {
  const { nav, dialog } = openStepPopover();
  try {
    return fn(nav, dialog);
  } finally {
    closeStepPopover();
  }
}

function stepItem(nav: ReturnType<typeof within>, index: number): HTMLElement {
  return nav.getByRole("button", { name: new RegExp(`^Step ${index + 1}: `) });
}

/** The primary conversational progression CTA (`[data-cta]`) in LessonStage. */
function primaryCta(expectedName?: string | RegExp): HTMLButtonElement {
  const cta = document.querySelector<HTMLButtonElement>("[data-cta]");
  if (!cta) throw new Error("Expected primary [data-cta] button to be rendered");
  if (expectedName !== undefined) {
    expect(cta).toHaveAccessibleName(expectedName);
  }
  return cta;
}

/** Waits for a step turn heading (`<h2>{title}</h2>` + `"Concept N of 4"` eyebrow) in the conversation. */
async function findStepHeading(index: number, options: { review?: boolean } = {}) {
  const heading = await screen.findByRole("heading", { name: STEP_TITLES[index] });
  const article = heading.closest("article");
  expect(article).not.toBeNull();
  const eyebrow = options.review
    ? `Review · Concept ${index + 1} of 4`
    : `Concept ${index + 1} of 4`;
  expect(within(article!).getByText(eyebrow)).toBeInTheDocument();
  return heading;
}

/** The right-hand pane's stage, where a turn's visual is. */
function stage() {
  return within(screen.getByRole("region", { name: "Visual" }));
}

/** Waits until no turn is streaming and no auto-welcome is pending (`data-busy="false"`). */
async function settled() {
  await waitFor(() => {
    expect(screen.getByRole("main", { name: "Conversation" })).toHaveAttribute("data-busy", "false");
  });
}

/** Lets everything already on its way (answered requests, their renders, a late request) happen. */
async function idle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
}

/**
 * Every lesson turn the studio asked for (POST /course/lessons/{id}/turn), in order: its body, with `lesson_id`
 * taken from the path that carries it. The body itself must not name the lesson: the fake refuses one that does.
 */
function turnBodies(server: FakeServer): Array<Record<string, unknown>> {
  return server.requests.flatMap((request) => {
    const match = TURN_PATH.exec((request.url.split("?")[0] ?? "").replace("/api/rag/api", ""));
    if (!match || request.method !== "POST") return [];
    return [{ ...(request.body ?? {}), lesson_id: decodeURIComponent(match[1] ?? "") }];
  });
}

function seedProgress(lesson: Partial<LessonProgress>, completed: string[] = []) {
  const state = {
    version: 2,
    completedUnitIds: completed,
    lastVisited: { moduleSlug: "foundations-of-finance", unitId: LESSON },
    lessonStates: { [LESSON]: { ...newLesson(), ...lesson } },
  };
  window.localStorage.setItem(USER_KEY, JSON.stringify({ ...state, userId: PROGRESS_TEST_USER_ID }));
  seededServerState = learnerStateOf({
    ...state,
    version: 2,
    unlockAllMode: false,
    worldContext: "",
    weakConcepts: {},
    activeDetour: null,
  });
}

function savedProgress(): { completedUnitIds: string[]; lessonStates: Record<string, LessonProgress> } {
  return JSON.parse(window.localStorage.getItem(USER_KEY) ?? "{}");
}

/** Answers the mastery test: question 1 decides the grade in the fake ("d" passes). */
function answerTest(q1: string) {
  const form = screen.getByRole("form", { name: fixtures.assessment_generate.assessment.title });
  const fieldsets = Array.from(form.querySelectorAll("fieldset"));
  fieldsets.forEach((fieldset, index) => {
    const radio = fieldset.querySelector<HTMLInputElement>(`input[type="radio"][value="${index === 0 ? q1 : "a"}"]`);
    if (radio) fireEvent.click(radio);
    const number = fieldset.querySelector<HTMLInputElement>('input[type="number"]');
    if (number) fireEvent.change(number, { target: { value: "7.5" } });
  });
  fireEvent.click(within(form).getByRole("button", { name: "Submit Lesson Test" }));
}

function renderLesson() {
  return render(<RagWorkspace initialModule="foundations-of-finance" initialLessonId={LESSON} />, { wrapper: ProgressTestAuth });
}

/** The studio as React's development mode runs it: every effect set up, torn down and set up again at mount. */
function renderLessonStrict() {
  return render(
    <StrictMode>
      <RagWorkspace initialModule="foundations-of-finance" initialLessonId={LESSON} />
    </StrictMode>,
    { wrapper: ProgressTestAuth },
  );
}

/** The lesson open on its first concept, welcomed by the tutor, with nothing streaming. */
async function openLesson(server: FakeServer) {
  renderLesson();
  await screen.findByRole("heading", { name: `Timeline for ${STEPS[0]}` });
  await settled();
  expect(turnBodies(server)).toHaveLength(1);
}

function setUp() {
  window.localStorage.clear();
  seededServerState = undefined;
  resetProgressMemoryCache();
  resetSplitRatioMemoryCache();
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("Lesson Flow studio", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof originalScrollIntoView;
    setUp();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("advances an anonymous offline lesson with ephemeral turn state only", async () => {
    const server = installServer();
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    render(<RagWorkspace initialModule="foundations-of-finance" initialLessonId={LESSON} />);
    await findStepHeading(0);
    await settled();

    fireEvent.click(primaryCta(`Continue to: ${STEP_TITLES[1]}`));
    await findStepHeading(1);
    await settled();
    expect(turnBodies(server)[1]).toMatchObject({
      action: "advance_step",
      session_state: { lessons: { [LESSON]: { active_step_id: STEPS[0], status: "in_progress" } } },
    });
    expect(storageWrite.mock.calls.map(([key]) => key).filter((key) => key.startsWith("course-progress:"))).toEqual([]);
    expect(server.calls("/course/progress")).toHaveLength(0);
  });

  it("opens the lesson with its step popover, welcomes it by itself and flows through every concept into the mastery test", async () => {
    const server = installServer({ holdJourney: true });
    renderLesson();

    // The header breadcrumb and step popover list the four concepts, then the locked Mastery Test.
    expect(screen.getByTestId("lesson-breadcrumb-trigger")).toHaveTextContent(
      `Foundations of Finance · Lesson 5: ${findLesson(LESSON)?.unit.title}`,
    );
    expect(stepTrigger()).toHaveTextContent("1 / 4");
    withStepNav((nav, dialog) => {
      STEP_TITLES.forEach((title, index) =>
        expect(stepItem(nav, index)).toHaveAccessibleName(`Step ${index + 1}: ${title} (locked)`),
      );
      expect(nav.getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
      expect(dialog.getByRole("button", { name: "Start this lesson" })).toBeDisabled();
    });
    // Opening state suppresses the single-tick LessonIntro flash and marks the conversation busy.
    expect(screen.getByRole("main", { name: "Conversation" })).toHaveAttribute("data-busy", "true");
    expect(screen.queryByRole("region", { name: "Lesson overview" })).toBeNull();
    expect(screen.getByRole("status", { name: "Opening lesson" })).toHaveTextContent(
      "Opening your lesson…",
    );

    // Until the server's journey says the lesson is open, nothing starts it: not the studio, not a click.
    await idle();
    expect(turnBodies(server)).toHaveLength(0);
    withStepNav((_nav, dialog) => {
      expect(dialog.getByRole("button", { name: "Start this lesson" })).toBeDisabled();
    });

    // The journey answers: the tutor welcomes the learner to the first concept, with no click.
    server.releaseJourney();
    await findStepHeading(0);
    await settled();
    expect(screen.queryByRole("status", { name: "Opening lesson" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Lesson overview" })).toBeNull();

    // Step 1: tutor explanation, the visual on stage, the experiment banner, and the objective (in the step popover only, never duplicated under the step heading).
    expect(screen.getByText(`Tutor explains ${STEP_TITLES[0]}.`)).toBeInTheDocument();
    // (An A2UI surface draws its widget an effect after the turn's last frame, hence findBy for what is in it.)
    expect(await screen.findByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();
    expect(screen.getByTestId("experiment-banner")).toHaveTextContent(EXPERIMENT);
    const step1Objective = fixtures.lesson_detail.lesson.steps[0]?.learning_objective ?? "";
    expect(screen.queryByText(step1Objective)).toBeNull();
    expect(screen.getByTestId("key-takeaway")).toHaveTextContent(TAKEAWAY);
    withStepNav((nav) => {
      expect(stepItem(nav, 0)).toHaveAttribute("title", expect.stringContaining(step1Objective));
      expect(stepItem(nav, 0)).toHaveAttribute("aria-current", "step");
    });
    // The welcome goes to the lesson's own route and names no step: the server teaches the lesson's active one.
    expect(turnBodies(server)[0]).toMatchObject({
      lesson_id: LESSON,
      action: "welcome_lesson",
      session_filters: { module: "foundations-of-finance" },
    });
    expect(turnBodies(server)[0]).not.toHaveProperty("step_id");
    expect(server.requests.find((request) => request.url.endsWith("/turn"))?.url).toBe(
      `/api/rag/api/course/lessons/${LESSON}/turn`,
    );

    // Steps 2 to 4 through the conversational primary CTA in LessonStage.
    for (const index of [1, 2, 3]) {
      const nextBtn = primaryCta(`Continue to: ${STEP_TITLES[index]}`);
      expect(nextBtn).toHaveAttribute("data-cta", "next");
      fireEvent.click(nextBtn);
      await findStepHeading(index);
      await settled();
      expect(stepTrigger()).toHaveTextContent(`${index + 1} / 4`);
      withStepNav((nav) => {
        expect(stepItem(nav, index - 1)).toHaveAttribute("data-step-status", "completed");
        expect(stepItem(nav, index)).toHaveAttribute("aria-current", "step");
      });
      expect(await screen.findByRole("heading", { name: `Timeline for ${STEPS[index]}` })).toBeInTheDocument();
    }
    expect(turnBodies(server).map((body) => [body.action, body.step_id])).toEqual([
      ["welcome_lesson", undefined],
      ["advance_step", STEPS[0]],
      ["advance_step", STEPS[1]],
      ["advance_step", STEPS[2]],
    ]);

    // The last concept offers the test: advancing unlocks it, then it is generated on the stage.
    fireEvent.click(primaryCta("Take Mastery Test"));
    expect(await screen.findByRole("form", { name: fixtures.assessment_generate.assessment.title })).toBeInTheDocument();
    expect(stepTrigger()).toHaveTextContent("Mastery");
    withStepNav((nav) => {
      expect(nav.getByRole("button", { name: "Mastery Test (unlocked)" })).toHaveAttribute(
        "aria-current",
        "step",
      );
      expect(stepItem(nav, 3)).toHaveAttribute("data-step-status", "completed");
    });
    const generate = server.calls("/course/assessment/generate");
    expect(generate).toHaveLength(1);
    expect(generate[0]?.body).toMatchObject({ lesson_id: LESSON });
    expect((generate[0]?.body?.session_state as LearnerCourseState).lessons[LESSON]?.exam_unlocked).toBe(true);

    // The state was kept: a reload resumes the lesson where it is.
    expect(savedProgress().lessonStates[LESSON]?.exam_unlocked).toBe(true);
  });

  it("sends a widget experiment to the tutor and shows the learner's chip in the thread", async () => {
    const server = installServer();
    await openLesson(server);

    // Outside a share nothing reaches the tutor; moving the slider offers "Share with Tutor".
    fireEvent.change(screen.getByRole("slider", { name: "Discount rate" }), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));

    await waitFor(() => expect(turnBodies(server)).toHaveLength(2));
    const envelope = server.calls("/a2ui/action")[0]?.body as { action: { name: string; context: Record<string, unknown> } };
    expect(envelope.action.name).toBe("report_widget_interaction");
    expect(envelope.action.context).toMatchObject({
      lessonId: LESSON,
      stepId: STEPS[0],
      widget: "CashFlowTimelineChart",
      interactionType: "slider_change",
      inputs: { discountRate: 12, terminalGrowth: 2 },
    });

    const turn = turnBodies(server)[1] ?? {};
    expect(turn).toMatchObject({ action: "widget_interaction", step_id: STEPS[0], lesson_id: LESSON });
    const interaction = turn.widget_interaction as Record<string, unknown>;
    expect(interaction).toMatchObject({ widget_name: "CashFlowTimelineChart", lesson_id: LESSON, step_id: STEPS[0] });
    expect(String(interaction.summary)).toMatch(/12/);
    // The history carries the finished step turn for the tutor's context.
    expect(turn.history).toEqual([{ question: `Step 1 of 4: ${STEP_TITLES[0]}`, answer: expect.any(String) }]);

    // The thread shows the learner's experiment as a chip, then the tutor's reply to it.
    const chip = await screen.findByRole("heading", { name: String(interaction.summary) });
    expect(chip.closest("article")).toHaveAttribute("data-turn-tone", "interaction");
    expect(await screen.findByText(/You moved the discount rate in Dividend Discount Intuition/)).toBeInTheDocument();
    await settled();

    // The step was explored: the experiment banner is gone and the step popover marks it.
    expect(screen.queryByTestId("experiment-banner")).toBeNull();
    withStepNav((nav) => expect(stepItem(nav, 0)).toHaveAttribute("data-step-status", "interacted"));
    expect(savedProgress().lessonStates[LESSON]?.steps[STEPS[0] ?? ""]?.interaction_count).toBe(1);

    // A free question goes to the same step through the composer and follow-up chips.
    fireEvent.click(
      within(screen.getByRole("group", { name: "Follow-up questions" })).getByRole("button", {
        name: "Walk me through a numeric example",
      }),
    );
    expect(
      await screen.findByText('Patient answer to "Walk me through a numeric example".'),
    ).toBeInTheDocument();
    expect(turnBodies(server)[2]).toMatchObject({
      action: "user_message",
      step_id: STEPS[0],
      message: "Walk me through a numeric example",
    });
  });

  it("keeps a passed test the server stored, with its journey, at once and posts nothing back for it", async () => {
    const ready = {
      status: "ready_for_exam" as const,
      active_step_id: EXAM,
      exam_unlocked: true,
      steps: Object.fromEntries(
        STEPS.map((id) => [
          id,
          {
            status: "completed" as const,
            interaction_count: 1,
            visited: true,
            misconception_tags: [],
            check_status: "passed" as const,
            attempt_count: 1,
            revealed_answer: false,
          },
        ]),
      ),
    };
    const server = installServer({ persisted: true, gradePersists: true });
    seedProgress(ready);
    renderLesson();
    const posts = () => server.calls("/course/progress").filter((call) => call.method === "POST");
    // The first sync only loads current server progress.
    await waitFor(() => expect(server.calls("/course/journey")).toHaveLength(1));
    expect(posts()).toHaveLength(0);

    fireEvent.click(primaryCta("Take Mastery Test"));
    await screen.findByRole("form", { name: fixtures.assessment_generate.assessment.title });
    const timers = vi.spyOn(globalThis, "setTimeout");
    answerTest("d");
    const passed = await screen.findByRole("region", { name: "Test result" });
    await waitFor(() => expect(passed).toHaveAttribute("data-result", "passed"));
    // Deduplicated mastery result: no duplicate LessonMasteryBanner stacked above ResultPanel.
    expect(screen.queryByRole("region", { name: "Mastery result" })).toBeNull();

    // The mastery is in this browser's storage the moment the result shows: a reload right now finds it.
    expect(savedProgress().lessonStates[LESSON]).toMatchObject({ mastered: true, status: "passed", attempts: 1 });
    expect(savedProgress().completedUnitIds).toContain(LESSON);
    // The server stored the result itself, so no save was scheduled for it and none was sent.
    expect(timers.mock.calls.filter(([, delay]) => delay === PROGRESS_SYNC_DELAY_MS)).toHaveLength(0);
    expect(posts()).toHaveLength(0);
    expect(server.calls("/course/journey")).toHaveLength(1);
  });

  it("fails the mastery test, reviews the weak concept, then passes the retake and keeps the mastery", async () => {
    const server = installServer();
    seedProgress({
      status: "ready_for_exam",
      active_step_id: EXAM,
      exam_unlocked: true,
      steps: Object.fromEntries(
        STEPS.map((id) => [
          id,
          {
            status: "completed",
            interaction_count: 1,
            visited: true,
            misconception_tags: [],
            check_status: "passed",
            attempt_count: 1,
            revealed_answer: false,
          },
        ]),
      ),
    });
    renderLesson();

    withStepNav((nav) =>
      expect(nav.getByRole("button", { name: "Mastery Test (unlocked)" })).toBeEnabled(),
    );
    fireEvent.click(primaryCta("Take Mastery Test"));
    await screen.findByRole("form", { name: fixtures.assessment_generate.assessment.title });

    // A wrong answer: below 75%, the single ResultPanel sends the learner back to the weak concept.
    answerTest("a");
    const review = await screen.findByRole("region", { name: "Test result" });
    expect(review).toHaveAttribute("data-result", "review");
    expect(screen.queryByRole("region", { name: "Mastery result" })).toBeNull();
    expect(review).toHaveTextContent("Not yet: 1 of 5 right (20%). You need 75% to pass.");
    expect(review).toHaveTextContent("Revisit how the discount rate must match the cash flow.");
    const grade = server.calls("/course/assessment/grade")[0]?.body ?? {};
    expect(grade).toMatchObject({ lesson_id: LESSON, assessment_id: ASSESSMENT_ID });
    expect((grade.answers as AssessmentAnswer[])[0]).toEqual({ question_id: "q1", selected_option_id: "a", numeric_value: null });
    expect(savedProgress().lessonStates[LESSON]).toMatchObject({ status: "needs_remediation", attempts: 1, mastered: false });

    fireEvent.click(within(review).getByRole("button", { name: /Review weak concept/i }));
    await findStepHeading(0, { review: true });
    await settled();
    expect(turnBodies(server).at(-1)).toMatchObject({ action: "remediate", step_id: STEPS[0] });
    expect(screen.queryByRole("form", { name: fixtures.assessment_generate.assessment.title })).toBeNull();
    expect(await screen.findByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();

    // While reviewing, the retake is one click away in the Post-Reply Action Row; it generates a fresh test.
    fireEvent.click(primaryCta("Retake Mastery Test"));
    await waitFor(() => expect(server.calls("/course/assessment/generate")).toHaveLength(2));
    await screen.findByRole("button", { name: "Submit Lesson Test" });
    expect(turnBodies(server).filter((body) => body.action === "advance_step")).toHaveLength(0);
    answerTest("d");
    const passed = await screen.findByRole("region", { name: "Test result" });
    await waitFor(() => expect(passed).toHaveAttribute("data-result", "passed"));
    expect(passed).toHaveTextContent("Mastery reached: 5 of 5 right (100%).");
    expect(screen.getAllByRole("img", { name: "Score 100%, pass mark 75%: passed" })).toHaveLength(1);

    // Mastery is saved, counts as a completed lesson, and shows in the syllabus.
    const saved = savedProgress();
    expect(saved.lessonStates[LESSON]).toMatchObject({ mastered: true, status: "passed", attempts: 2, best_score: 1 });
    expect(saved.completedUnitIds).toContain(LESSON);
    expect(stepTrigger()).toHaveTextContent("Done");
    withStepNav((nav) =>
      expect(nav.getByRole("button", { name: "Mastery Test (mastered)" })).toBeInTheDocument(),
    );
    // Dismiss celebration modal first so syllabus and stage actions are unobstructed.
    const celebrationModal = screen.queryByTestId("course-completion-modal");
    if (celebrationModal) {
      fireEvent.click(within(celebrationModal).getByRole("button", { name: "Close" }));
    }
    fireEvent.click(screen.getByTestId("lesson-breadcrumb-trigger"));
    const syllabus = within(screen.getByRole("complementary", { name: "Course syllabus" }));
    expect(syllabus.getByText("Mastered 100%")).toBeInTheDocument();
    expect(syllabus.getByText("Review lesson")).toBeInTheDocument();
    fireEvent.click(syllabus.getByRole("button", { name: "Close syllabus" }));

    // The next lesson opens from ResultPanel and welcomes itself.
    fireEvent.click(within(passed).getByRole("button", { name: /Continue to Next Lesson/i }));
    await waitFor(() => expect(turnBodies(server).at(-1)).toMatchObject({ lesson_id: NEXT_LESSON, action: "welcome_lesson" }));
    withStepNav((nav) =>
      expect(stepItem(nav, 0)).toHaveAccessibleName(/^Step 1: Nominal vs\. Real Cash Flows/),
    );
    await settled();
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
    expect(turnBodies(server).filter((body) => body.lesson_id === NEXT_LESSON)).toHaveLength(1);
  });

  it("exports the progress as JSON and imports a file back, refusing one that is not progress", async () => {
    installServer();
    seedProgress({ status: "passed", mastered: true, best_score: 0.9, attempts: 1, exam_unlocked: true }, [LESSON]);
    let exported: Blob | null = null;
    const createObjectURL = vi.fn((blob: Blob) => {
      exported = blob;
      return "blob:progress";
    });
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderLesson();
    fireEvent.click(screen.getByTestId("lesson-more-menu"));
    const menu = within(screen.getByRole("menu", { name: "Lesson options" }));

    fireEvent.click(menu.getByRole("button", { name: "Export progress" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(menu.getByRole("status")).toHaveTextContent("Progress exported.");
    const file = JSON.parse(await (exported as unknown as Blob).text());
    expect(file).toMatchObject({ format: "diversified-progress", version: 2 });
    expect(file.progress.completedUnitIds).toEqual([LESSON]);
    expect(file.progress.lessonStates[LESSON]).toMatchObject({ mastered: true, best_score: 0.9 });

    // Start over, then import the exported file.
    act(() => {
      window.localStorage.clear();
    });
    const input = menu.getByLabelText("Import progress") as HTMLInputElement;
    const upload = async (text: string) => {
      await act(async () => {
        fireEvent.change(input, { target: { files: [new File([text], "progress.json", { type: "application/json" })] } });
      });
    };

    await upload("{ not json");
    expect(await menu.findByRole("alert")).toBeInTheDocument();

    await upload(JSON.stringify(file));
    expect(await menu.findByRole("status")).toHaveTextContent("Progress restored for 1 lesson.");
    expect(savedProgress().lessonStates[LESSON]?.mastered).toBe(true);

    // Verify imported mastery is reflected in the SyllabusDrawer.
    fireEvent.click(screen.getByTestId("lesson-breadcrumb-trigger"));
    const syllabus = within(screen.getByRole("complementary", { name: "Course syllabus" }));
    expect(syllabus.getByText("Mastered 90%")).toBeInTheDocument();
  });

  it("deletes unscoped v1 progress without applying it to the signed-in learner", async () => {
    const server = installServer();
    window.localStorage.setItem(
      LEGACY_PROGRESS_STORAGE_KEY,
      JSON.stringify({ completedUnitIds: ["accounting-01-identity"], lastVisited: null }),
    );
    render(<RagWorkspace initialModule="accounting" />, { wrapper: ProgressTestAuth });
    await waitFor(() => expect(window.localStorage.getItem(LEGACY_PROGRESS_STORAGE_KEY)).toBeNull());
    fireEvent.click(screen.getByTestId("lesson-breadcrumb-trigger"));
    const syllabus = within(screen.getByRole("complementary", { name: "Course syllabus" }));
    expect(syllabus.getByText("0 / 47 lessons")).toBeInTheDocument();
    expect(syllabus.getByText("0/8 mastered")).toBeInTheDocument();
    expect(server.calls("/course/progress")).toHaveLength(0);
  });

  it("hydrates from a persisted server state without writing a cached copy back", async () => {
    const serverState = withLesson(emptyState(), {
      ...newLesson(),
      status: "passed",
      mastered: true,
      best_score: 0.8,
      attempts: 1,
    });
    const server = installServer({ persisted: true, serverState });
    renderLesson();
    await waitFor(() => expect(stepTrigger()).toHaveTextContent("Done"));
    withStepNav((nav) =>
      expect(nav.getByRole("button", { name: "Mastery Test (mastered)" })).toBeInTheDocument(),
    );
    // The stored copy comes with the learner's journey (the BFF names the learner, so the URL carries no id).
    expect(server.calls("/course/journey")).toHaveLength(1);
    expect(server.calls("/course/journey")[0]).toMatchObject({ method: "GET", url: "/api/rag/api/course/journey" });
    expect(server.calls("/course/progress")).toHaveLength(0);
    // This browser held no progress, yet the lesson the server knows as mastered was not welcomed again: the
    // studio waited for the server before starting anything.
    expect(turnBodies(server)).toHaveLength(0);
    expect(screen.getByRole("region", { name: "Lesson overview" })).toHaveTextContent("Mastered 80%");
  });

  it("switches to Open Q&A via the overflow menu, streams free questions through /api/chat/stream, and returns to the lesson", async () => {
    const server = installServer();
    renderLesson();
    fireEvent.click(screen.getByTestId("lesson-more-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: /Ask anything \(Open Q&A\)/i }));
    expect(screen.queryByTestId("lesson-step-trigger")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Lesson steps" })).toBeNull();
    expect(document.querySelector("[data-cta]")).toBeNull();
    expect(screen.getByTestId("lesson-breadcrumb-trigger")).toHaveTextContent("Open Q&A");

    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "What is the cost of capital?" } });
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    expect(await screen.findByText("Open Q&A answer about the cost of capital.")).toBeInTheDocument();
    expect(server.calls("/chat/stream")).toHaveLength(1);
    // Open Q&A shows no lesson, so none was welcomed, and "I don't understand" is a lesson's button.
    await idle();
    expect(turnBodies(server)).toHaveLength(0);
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();

    // And back to the lesson: it was never started, so now that Lesson Flow shows it the tutor welcomes it.
    fireEvent.click(screen.getByRole("button", { name: "Back to lesson" }));
    await findStepHeading(0);
    await settled();
    expect(turnBodies(server).map((body) => body.action)).toEqual(["welcome_lesson"]);
    expect(server.calls("/chat/stream")).toHaveLength(1);
  });

  it("opens Open Q&A for a ?prompt= link", () => {
    installServer();
    render(<RagWorkspace initialModule="foundations-of-finance" initialPrompt="Explain WACC" />, { wrapper: ProgressTestAuth });
    expect(screen.queryByTestId("lesson-step-trigger")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Lesson steps" })).toBeNull();
    expect(document.querySelector("[data-cta]")).toBeNull();
    expect(screen.getByTestId("lesson-breadcrumb-trigger")).toHaveTextContent("Open Q&A");
    expect(screen.getByRole("textbox")).toHaveValue("Explain WACC");
  });
});

describe("Lesson auto-welcome (v2 SPEC 9.2)", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof originalScrollIntoView;
    setUp();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  /** One welcome was asked for, it was answered, and the thread holds it once. */
  async function expectOneWelcome(server: FakeServer) {
    await findStepHeading(0);
    await settled();
    await idle();
    expect(turnBodies(server)).toHaveLength(1);
    expect(turnBodies(server)[0]).toMatchObject({ lesson_id: LESSON, action: "welcome_lesson" });
    expect(screen.getAllByRole("heading", { name: STEP_TITLES[0] })).toHaveLength(1);
    expect(screen.getAllByText(`Tutor explains ${STEP_TITLES[0]}.`)).toHaveLength(1);
    expect(await screen.findByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();
    withStepNav((nav) => expect(stepItem(nav, 0)).toHaveAttribute("aria-current", "step"));
  }

  it("welcomes a lesson not started exactly once under StrictMode's mount, cleanup, mount", async () => {
    const server = installServer();
    renderLessonStrict();
    await expectOneWelcome(server);
    // The double effect asked for the lesson's blueprint twice at most, and the first ask was cancelled unsent.
    expect(server.calls(`/course/lessons/${LESSON}`)).toHaveLength(1);
  });

  it("welcomes exactly once under StrictMode when the journey was known before the studio mounted", async () => {
    const server = installServer();
    // The learner comes from the journey map: the journey is ready the moment the studio mounts.
    const journeyPage = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    await waitFor(() => expect(journeyPage.result.current.journeyStatus).toBe("ready"));
    journeyPage.unmount();

    renderLessonStrict();
    await expectOneWelcome(server);
  });

  it("welcomes the lesson when the journey cannot be had: the server decides", async () => {
    const server = installServer({ journeyDown: true });
    renderLesson();
    await expectOneWelcome(server);
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
  });

  it("takes the welcome up again when the page is hidden mid-welcome and shown again", async () => {
    // Next keeps a page it navigates away from (cacheComponents): hidden in an <Activity>, effects torn down, state
    // kept. The welcome that was streaming is cancelled; back on the page the lesson is still not started.
    const server = installServer();
    const release = server.holdTurns();
    const page = (hidden: boolean) => (
      <Activity mode={hidden ? "hidden" : "visible"}>
        <RagWorkspace initialModule="foundations-of-finance" initialLessonId={LESSON} />
      </Activity>
    );
    const view = render(page(false), { wrapper: ProgressTestAuth });
    await screen.findByTestId("streaming-answer");
    expect(turnBodies(server)).toHaveLength(1);

    view.rerender(page(true));
    release();
    await idle();
    // Hidden, the studio asks for nothing.
    expect(turnBodies(server)).toHaveLength(1);

    view.rerender(page(false));
    await findStepHeading(0);
    await settled();
    await idle();
    // Nothing was left half-written: one welcome in the thread, answered, by the one request made on return.
    expect(turnBodies(server).map((body) => body.action)).toEqual(["welcome_lesson", "welcome_lesson"]);
    expect(screen.getAllByRole("heading", { name: STEP_TITLES[0] })).toHaveLength(1);
    expect(screen.getAllByText(`Tutor explains ${STEP_TITLES[0]}.`)).toHaveLength(1);
    expect(screen.queryByTestId("streaming-answer")).toBeNull();
    expect(await screen.findByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();
  });

  it("does not welcome a lesson already started: its overview offers to resume it", async () => {
    const server = installServer();
    seedProgress({
      status: "in_progress",
      active_step_id: STEPS[1] ?? null,
      steps: {
        ...newLesson().steps,
        [STEPS[0] ?? ""]: {
          status: "completed",
          interaction_count: 1,
          visited: true,
          misconception_tags: [],
          check_status: "passed",
          attempt_count: 1,
          revealed_answer: false,
        },
        [STEPS[1] ?? ""]: {
          status: "active",
          interaction_count: 0,
          visited: true,
          misconception_tags: [],
          check_status: "pending",
          attempt_count: 0,
          revealed_answer: false,
        },
      },
    });
    renderLesson();
    await waitFor(() => expect(server.calls("/course/journey")).toHaveLength(1));
    await idle();
    expect(turnBodies(server)).toHaveLength(0);
    const overview = screen.getByRole("region", { name: "Lesson overview" });
    const resumeBtn = within(overview).getByRole("button", { name: /^Resume lesson$/i });
    expect(resumeBtn).toBeEnabled();
    expect(resumeBtn).toHaveAttribute("data-cta", "resume");

    // Resuming is the learner's click, and opens the concept they were on.
    fireEvent.click(resumeBtn);
    await findStepHeading(1);
    await settled();
    expect(turnBodies(server).map((body) => [body.action, body.step_id])).toEqual([["start_step", STEPS[1]]]);
  });

  it("does not welcome a mastered lesson: its overview shows the score", async () => {
    const server = installServer();
    seedProgress({ status: "passed", mastered: true, best_score: 1, attempts: 1, exam_unlocked: true }, [LESSON]);
    renderLesson();
    await waitFor(() => expect(server.calls("/course/journey")).toHaveLength(1));
    await idle();
    expect(turnBodies(server)).toHaveLength(0);
    expect(screen.getByRole("region", { name: "Lesson overview" })).toHaveTextContent("Mastered 100%");
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
  });

  it("shows why a locked lesson is locked and sends no turn, then welcomes it once Unlock All is on", async () => {
    const server = installServer({ locked: [LESSON] });
    renderLesson();

    const panel = await screen.findByTestId("lesson-locked");
    expect(panel).toHaveAccessibleName("Lesson locked");
    expect(within(panel).getByTestId("lesson-lock-reason")).toHaveTextContent(LOCK_REASON);
    expect(within(panel).getByRole("link", { name: "Back to your lessons" })).toHaveAttribute("href", "/learn");
    expect(screen.queryByRole("region", { name: "Lesson overview" })).toBeNull();

    // Nothing around the panel starts the lesson either: no call to action, no step, no question.
    expect(document.querySelector("[data-cta]")).toBeNull();
    withStepNav((nav) => {
      expect(stepItem(nav, 0)).toBeDisabled();
      expect(nav.getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
    });
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();
    expect(screen.queryByTestId("composer-still-confused-btn")).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Teach me anyway" } });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    expect(screen.getByRole("textbox")).toHaveAccessibleDescription("This lesson is locked");
    await idle();
    expect(turnBodies(server)).toHaveLength(0);

    // Unlock All from the panel: the preference is saved, the journey opens the lesson, the tutor welcomes it.
    fireEvent.click(within(panel).getByTestId("locked-lesson-unlock-all"));
    await findStepHeading(0);
    await settled();
    expect(server.calls("/course/preferences")).toHaveLength(1);
    expect(server.calls("/course/preferences")[0]?.body).toMatchObject({ unlock_all_mode: true });
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
    await idle();
    expect(turnBodies(server)).toHaveLength(1);
    expect(turnBodies(server)[0]).toMatchObject({ lesson_id: LESSON, action: "welcome_lesson" });
    expect((turnBodies(server)[0]?.session_state as LearnerCourseState).unlock_all_mode).toBe(true);
    expect(savedProgress()).toMatchObject({ unlockAllMode: true });
  });

  it("keeps a locked lesson locked, and says so, when Unlock All cannot be saved", async () => {
    const server = installServer({ locked: [LESSON], preferencesDown: true });
    renderLesson();
    const panel = await screen.findByTestId("lesson-locked");
    fireEvent.click(within(panel).getByTestId("locked-lesson-unlock-all"));
    expect(await within(panel).findByRole("alert")).toHaveTextContent(
      /Couldn't update your lesson preference right now/i,
    );
    expect(within(panel).getByTestId("locked-lesson-unlock-all")).toBeEnabled();
    await idle();
    expect(turnBodies(server)).toHaveLength(0);
    expect(screen.getByTestId("lesson-locked")).toBeInTheDocument();
  });

  it("shows the server's refusal of the welcome as the same locked panel when the journey is unavailable", async () => {
    const server = installServer({ journeyDown: true, locked: [LESSON] });
    renderLesson();

    // The journey could not say the lesson is locked, so the welcome was sent, and the server refused it (409).
    const panel = await screen.findByTestId("lesson-locked");
    expect(within(panel).getByTestId("lesson-lock-reason")).toHaveTextContent(LOCK_REASON);
    expect(within(panel).getByTestId("lesson-lock-reason")).not.toHaveTextContent(LESSON);
    await idle();
    // Refused once, and not asked again; the refused turn is no failed turn in the thread.
    expect(turnBodies(server)).toHaveLength(1);
    expect(turnBodies(server)[0]).toMatchObject({ lesson_id: LESSON, action: "welcome_lesson" });
    expect(screen.queryByRole("heading", { name: STEP_TITLES[0] })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelector("[data-cta]")).toBeNull();

    // The panel's Unlock All still opens the lesson.
    fireEvent.click(within(panel).getByTestId("locked-lesson-unlock-all"));
    await findStepHeading(0);
    await settled();
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
    expect(turnBodies(server)).toHaveLength(2);
    expect((turnBodies(server)[1]?.session_state as LearnerCourseState).unlock_all_mode).toBe(true);
  });
});

describe("Streaming tutor answers (v2 SPEC 7.2)", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof originalScrollIntoView;
    setUp();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("shows the tutor's text as it streams, then the final answer in its place", async () => {
    const server = installServer();
    const release = server.holdTurns();
    renderLesson();

    // Mid-stream: the first half of the answer is on screen, with the typing cursor, before any answer frame.
    const live = await screen.findByTestId("streaming-answer");
    await waitFor(() => expect(live).toHaveTextContent("Tutor explains Dividend"));
    expect(live).not.toHaveTextContent("Intuition");
    expect(live).toHaveAccessibleName("Answer");
    expect(live).toHaveAttribute("aria-busy", "true");
    // Not a live region: a screen reader is not read every piece as it lands.
    expect(live).not.toHaveAttribute("aria-live");
    expect(live.closest("[aria-live]")).toBeNull();
    const cursor = within(live).getByTestId("streaming-cursor");
    expect(cursor).toHaveAttribute("aria-hidden", "true");
    expect(cursor).toHaveClass("animate-caret");
    expect(screen.queryByTestId("key-takeaway")).toBeNull();

    // The answer frame lands: the same element now holds the final text, once, and the cursor is gone.
    release();
    await settled();
    expect(screen.queryByTestId("streaming-answer")).toBeNull();
    expect(screen.queryByTestId("streaming-cursor")).toBeNull();
    expect(live.isConnected).toBe(true);
    expect(live).toHaveTextContent(`Tutor explains ${STEP_TITLES[0]}.`);
    expect(live).not.toHaveAttribute("aria-busy");
    expect(screen.getAllByText(`Tutor explains ${STEP_TITLES[0]}.`)).toHaveLength(1);
    expect(screen.getAllByRole("region", { name: "Answer" })).toHaveLength(1);
    expect(screen.getByTestId("key-takeaway")).toHaveTextContent(TAKEAWAY);
    expect(turnBodies(server)).toHaveLength(1);
  });

  it("streams every later turn the same way and keeps the turns above it as they were", async () => {
    const server = installServer();
    await openLesson(server);

    const release = server.holdTurns();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Why discount at all?" } });
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    const live = await screen.findByTestId("streaming-answer");
    await waitFor(() => expect(live).toHaveTextContent("Patient answer to"));
    expect(live).not.toHaveTextContent("all?");
    expect(screen.getAllByTestId("streaming-answer")).toHaveLength(1);
    expect(screen.getByText(`Tutor explains ${STEP_TITLES[0]}.`)).toBeInTheDocument();

    release();
    expect(await screen.findByText('Patient answer to "Why discount at all?".')).toBeInTheDocument();
    await settled();
    expect(screen.queryByTestId("streaming-answer")).toBeNull();
    expect(turnBodies(server)[1]).toMatchObject({ action: "user_message", step_id: STEPS[0], message: "Why discount at all?" });
  });
});

describe("\"I don't understand\" (v2 SPEC 9.2)", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof originalScrollIntoView;
    setUp();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("swaps in a simpler visual in one click under the tutor's message, with the calm Simpler view note", async () => {
    const server = installServer();
    await openLesson(server);

    const button = screen.getByTestId("still-confused-btn");
    expect(button).toHaveAccessibleName("I don't understand — show a simpler visual");
    expect(button).toHaveTextContent("I don't understand");
    expect(button).toBeEnabled();
    expect(screen.queryByTestId("composer-still-confused-btn")).toBeNull();
    // In the unified Post-Reply Action Row beneath the answer and key takeaway.
    const answer = screen.getByRole("region", { name: "Answer" });
    const takeaway = screen.getByTestId("key-takeaway");
    expect(answer.compareDocumentPosition(takeaway) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(takeaway.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("adaptive-widget-badge")).toBeNull();

    const release = server.holdTurns();
    fireEvent.click(button);

    // While the tutor composes the simpler visual: the action row is hidden while busy, and the stage keeps
    // the visual the learner was looking at instead of emptying.
    await screen.findByTestId("streaming-answer");
    expect(screen.getByRole("main", { name: "Conversation" })).toHaveAttribute("data-busy", "true");
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();
    expect(stage().getByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();
    expect(stage().getByTestId("simpler-visual-pending")).toBeInTheDocument();
    expect(screen.queryByTestId("adaptive-widget-badge")).toBeNull();

    release();
    const badge = await screen.findByTestId("adaptive-widget-badge");
    await settled();

    // One still_confused turn, on the active step, and the lesson did not move.
    expect(turnBodies(server)).toHaveLength(2);
    expect(turnBodies(server)[1]).toMatchObject({ lesson_id: LESSON, action: "still_confused", step_id: STEPS[0] });
    expect(turnBodies(server)[1]).not.toHaveProperty("focus_concept");
    expect(turnBodies(server)[1]).not.toHaveProperty("message");
    withStepNav((nav) => expect(stepItem(nav, 0)).toHaveAttribute("aria-current", "step"));
    expect(
      screen.getByRole("heading", { name: `Can you explain ${STEP_TITLES[0]} more simply?` }),
    ).toBeInTheDocument();
    expect(screen.getByText(`A simpler look at ${STEP_TITLES[0]}: one ingredient at a time.`)).toBeInTheDocument();

    // The pill and its reason sit in the visual pane, with the simpler visual that took the timeline's place.
    expect(badge).toHaveTextContent("Simpler view");
    expect(badge).toHaveTextContent(fixtures.adaptive_widget.reason);
    expect(screen.getAllByTestId("adaptive-widget-badge")).toHaveLength(1);
    expect(stage().getByTestId("adaptive-widget-badge")).toBe(badge);
    expect(await stage().findByRole("heading", { name: SIMPLER_TITLE })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeNull();
    expect(screen.queryByTestId("simpler-visual-pending")).toBeNull();

    // The single button moved under the latest message, and is enabled again.
    expect(screen.getAllByTestId("still-confused-btn")).toHaveLength(1);
    expect(screen.getByTestId("still-confused-btn")).toBeEnabled();

    // Clicking the earlier turn restores its visual on the stage, without the newer turn's Simpler view badge.
    const firstTurnArticle = screen
      .getByRole("heading", { name: STEP_TITLES[0] })
      .closest("article");
    expect(firstTurnArticle).not.toBeNull();
    fireEvent.click(firstTurnArticle!);
    expect(await stage().findByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();
    expect(screen.queryByTestId("adaptive-widget-badge")).toBeNull();
    expect(screen.queryByRole("heading", { name: SIMPLER_TITLE })).toBeNull();
  });

  it("keeps strictly one confusion button and leaves any typed composer draft untouched", async () => {
    const server = installServer();
    await openLesson(server);

    expect(screen.queryByTestId("composer-still-confused-btn")).toBeNull();
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "My half-typed thought" } });

    fireEvent.click(screen.getByTestId("still-confused-btn"));

    const badge = await screen.findByTestId("adaptive-widget-badge");
    await settled();
    expect(badge).toHaveTextContent(fixtures.adaptive_widget.reason);
    expect(turnBodies(server)).toHaveLength(2);
    expect(turnBodies(server)[1]).toMatchObject({ lesson_id: LESSON, action: "still_confused", step_id: STEPS[0] });
    expect(await stage().findByRole("heading", { name: SIMPLER_TITLE })).toBeInTheDocument();
    // The draft is the learner's own: the button sends no typed question and leaves the box alone.
    expect(box).toHaveValue("My half-typed thought");
  });

  it("carries a widget's own request for a simpler visual to the tutor with its focus concept", async () => {
    const server = installServer();
    await openLesson(server);
    fireEvent.click(screen.getByTestId("still-confused-btn"));
    await stage().findByRole("heading", { name: SIMPLER_TITLE });
    await settled();

    // The simpler widget's own button: request_simpler_widget goes to the action bridge, and comes back as a
    // still_confused turn on its step, with the concept to simplify.
    const label = await stage().findByText(SIMPLER_BUTTON);
    const widgetButton = label.closest("button");
    if (!widgetButton) throw new Error("the widget's button was not rendered");
    fireEvent.click(widgetButton);

    await waitFor(() => expect(turnBodies(server)).toHaveLength(3));
    const action = server.calls("/a2ui/action").at(-1)?.body as { action: { name: string; context: Record<string, unknown> } };
    expect(action.action.name).toBe("request_simpler_widget");
    expect(action.action.context).toMatchObject({ lessonId: LESSON, stepId: STEPS[0] });
    expect(turnBodies(server)[2]).toMatchObject({
      lesson_id: LESSON,
      action: "still_confused",
      step_id: STEPS[0],
      focus_concept: WIDGET_FOCUS,
    });
    expect(
      await screen.findByRole("heading", { name: `Can you explain ${WIDGET_FOCUS} more simply?` }),
    ).toBeInTheDocument();
    expect(await screen.findByText(`A simpler look at ${WIDGET_FOCUS}: one ingredient at a time.`)).toBeInTheDocument();
    await settled();
    expect(screen.getAllByTestId("adaptive-widget-badge")).toHaveLength(1);
  });

  it("shows the Simpler view note on an ordinary turn the tutor adapted, too", async () => {
    const server = installServer();
    await openLesson(server);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "I'm confused by the growth rate" } });
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    const badge = await screen.findByTestId("adaptive-widget-badge");
    await settled();
    expect(badge).toHaveTextContent("Simpler view");
    expect(turnBodies(server)[1]).toMatchObject({ action: "user_message", step_id: STEPS[0] });
    expect(await stage().findByRole("heading", { name: SIMPLER_TITLE })).toBeInTheDocument();
  });

  it("hides the confusion trigger while any turn streams and restores it enabled once settled", async () => {
    const server = installServer();
    await openLesson(server);

    const release = server.holdTurns();
    fireEvent.click(primaryCta(`Continue to: ${STEP_TITLES[1]}`));
    await screen.findByTestId("streaming-answer");
    expect(screen.getByRole("main", { name: "Conversation" })).toHaveAttribute("data-busy", "true");
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();

    release();
    await screen.findByRole("heading", { name: `Timeline for ${STEPS[1]}` });
    await settled();
    expect(screen.getByTestId("still-confused-btn")).toBeEnabled();
    expect(turnBodies(server).map((body) => body.action)).toEqual(["welcome_lesson", "advance_step"]);
  });

  it("is not offered during the Mastery Test", async () => {
    installServer();
    seedProgress({
      status: "ready_for_exam",
      active_step_id: EXAM,
      exam_unlocked: true,
      steps: Object.fromEntries(
        STEPS.map((id) => [
          id,
          {
            status: "completed",
            interaction_count: 1,
            visited: true,
            misconception_tags: [],
            check_status: "passed",
            attempt_count: 1,
            revealed_answer: false,
          },
        ]),
      ),
    });
    renderLesson();

    fireEvent.click(primaryCta("Take Mastery Test"));
    await screen.findByRole("form", { name: fixtures.assessment_generate.assessment.title });
    expect(screen.queryByTestId("still-confused-btn")).toBeNull();
    expect(screen.queryByTestId("composer-still-confused-btn")).toBeNull();
  });
});

describe("Mastery celebration (v2 SPEC 9.3)", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  /** Every concept done: the Mastery Test is one click away. */
  const READY_FOR_TEST: Partial<LessonProgress> = {
    status: "ready_for_exam",
    active_step_id: EXAM,
    exam_unlocked: true,
    steps: Object.fromEntries(
      STEPS.map((id) => [
        id,
        {
          status: "completed",
          interaction_count: 1,
          visited: true,
          misconception_tags: [],
          check_status: "passed",
          attempt_count: 1,
          revealed_answer: false,
        },
      ]),
    ),
  };

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof originalScrollIntoView;
    setUp();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  /** Takes the Mastery Test from the primary CTA: question 1 decides the grade in the fake ("d" passes). */
  async function takeTest(q1: string) {
    fireEvent.click(primaryCta(/^(Take|Retake) Mastery Test$/));
    await screen.findByRole("button", { name: "Submit Lesson Test" });
    answerTest(q1);
  }

  it("celebrates a passed test with its score and the lesson it unlocked, and opens that lesson from the dialog", async () => {
    const server = installServer();
    seedProgress(READY_FOR_TEST);
    renderLesson();
    await takeTest("d");

    const modal = await screen.findByTestId("course-completion-modal");
    expect(modal).toHaveAttribute("data-kind", "lesson");
    expect(modal).toHaveAccessibleName(`You mastered "${findLesson(LESSON)?.unit.title}"`);
    expect(within(modal).getByTestId("completion-score")).toHaveTextContent("100%");
    expect(within(modal).getByTestId("completion-next")).toHaveTextContent(
      `Lesson 6: ${findLesson(NEXT_LESSON)?.unit.title}`,
    );
    expect(within(modal).getByTestId("completion-totals")).toHaveTextContent("1 of 47 lessons mastered");
    // The way on has the focus, so Enter moves the learner along.
    const onward = within(modal).getByRole("button", { name: "Next Lesson →" });
    expect(onward).toHaveFocus();

    fireEvent.click(onward);
    await waitFor(() => expect(screen.queryByTestId("course-completion-modal")).toBeNull());
    await waitFor(() =>
      expect(turnBodies(server).at(-1)).toMatchObject({ lesson_id: NEXT_LESSON, action: "welcome_lesson" }),
    );
    await settled();
    expect(screen.queryByTestId("lesson-locked")).toBeNull();
    // The celebration belonged to that test: the next lesson's studio does not show it again.
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();
  });

  it("is not shown for a failed test; a passed retake is celebrated, and closing it leaves the single test result panel", async () => {
    installServer();
    seedProgress(READY_FOR_TEST);
    renderLesson();
    await takeTest("a");
    const review = await screen.findByRole("region", { name: "Test result" });
    expect(review).toHaveAttribute("data-result", "review");
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();

    fireEvent.click(within(review).getByRole("button", { name: "Retake test" }));
    await screen.findByRole("button", { name: "Submit Lesson Test" });
    answerTest("d");
    const modal = await screen.findByTestId("course-completion-modal");
    expect(modal).toHaveAttribute("data-kind", "lesson");

    fireEvent.click(within(modal).getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();
    const passed = screen.getByRole("region", { name: "Test result" });
    expect(passed).toHaveAttribute("data-result", "passed");
    expect(passed).toHaveTextContent("Mastery reached");
    expect(screen.queryByRole("region", { name: "Mastery result" })).toBeNull();
    // Closed is closed: the saved progress arriving afterwards does not bring it back.
    await idle();
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();
    expect(savedProgress().lessonStates[LESSON]).toMatchObject({ mastered: true, attempts: 2 });
  });

  it("celebrates the whole journey after the last lesson left to master, and goes back to the journey map", async () => {
    installServer();
    // Every other lesson of the 7 courses is mastered already; this one is ready for its test.
    const others = COURSE_MODULES.flatMap((course) => course.units)
      .filter((unit) => unit.id !== LESSON)
      .map((unit) => unit.id);
    const mastered = (id: string): LessonProgress => ({
      ...newLesson(),
      lesson_id: id,
      status: "passed",
      active_step_id: `${id}--exam`,
      steps: {},
      exam_unlocked: true,
      attempts: 1,
      best_score: 0.8,
      last_score: 0.8,
      mastered: true,
    });
    seededServerState = {
      ...emptyState(),
      last_lesson_id: LESSON,
      lessons: {
        ...Object.fromEntries(others.map((id) => [id, mastered(id)])),
        [LESSON]: { ...newLesson(), ...READY_FOR_TEST },
      },
    };
    const onOpenJourney = vi.fn();
    render(
      <RagWorkspace initialModule="foundations-of-finance" initialLessonId={LESSON} onOpenJourney={onOpenJourney} />,
      { wrapper: ProgressTestAuth },
    );
    await waitFor(() => expect(primaryCta("Take Mastery Test")).toBeEnabled());
    await takeTest("d");

    const modal = await screen.findByTestId("course-completion-modal");
    expect(modal).toHaveAttribute("data-kind", "journey");
    expect(modal).toHaveAccessibleName("All 7 classes complete!");
    // The journey's totals are two figures side by side, each over its label.
    expect(within(modal).getByTestId("completion-totals")).toHaveTextContent(/47 of 47\s*lessons mastered/);
    expect(within(modal).getByTestId("completion-totals")).toHaveTextContent(/7 of 7\s*courses complete/);

    fireEvent.click(within(modal).getByRole("button", { name: "Back to your journey" }));
    expect(onOpenJourney).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("course-completion-modal")).toBeNull();
  });
});
