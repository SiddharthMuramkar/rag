// Lesson Flow integration tests (SPEC M7): the real studio, hooks, A2UI surfaces and widgets against a fake course
// backend behind fetch. The fake keeps a small lesson state machine shaped like ragbot/course/fsm.py, so every
// request the studio makes is answered the way the course API would.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetSplitRatioMemoryCache } from "@/components/studio/ResizableSplitPane";
import { RagWorkspace } from "@/components/workspace/RagWorkspace";
import {
  CUSTOM_CATALOG_ID,
  WIDGETS_SURFACE_ID,
  type AssessmentAnswer,
  type AssessmentResult,
  type CourseJourneySummary,
  type LearnerCourseState,
  type LessonProgress,
} from "@/lib/a2ui/schemas";
import {
  LEGACY_PROGRESS_STORAGE_KEY,
  PROGRESS_STORAGE_KEY,
  resetProgressMemoryCache,
} from "@/lib/curriculum/useCourseProgress";
import fixtures from "./fixtures/course-api-responses.json";

// Course 3, Lesson 5 (the lesson web/src/test/fixtures/course-api-responses.json was captured for): a
// CashFlowTimelineChart opens it, as the mocked widget below.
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

// ── The fake course backend ────────────────────────────────────────────────

type Request = { url: string; method: string; body: Record<string, unknown> | null };

type FakeServer = {
  requests: Request[];
  /** Every request to one path (the part after /api/rag/api), in order. */
  calls(path: string): Request[];
  persisted: boolean;
};

function newLesson(): LessonProgress {
  return {
    lesson_id: LESSON,
    status: "not_started",
    active_step_id: null,
    steps: Object.fromEntries(STEPS.map((id) => [id, { status: "locked", interaction_count: 0, visited: false }])),
    exam_unlocked: false,
    attempts: 0,
    best_score: 0,
    last_score: null,
    mastered: false,
    remediation_step_ids: [],
    remediation_summary: "",
  };
}

function lessonOf(state: LearnerCourseState): LessonProgress {
  return structuredClone(state.lessons[LESSON] ?? newLesson());
}

function withLesson(state: LearnerCourseState, lesson: LessonProgress): LearnerCourseState {
  return { ...state, lessons: { ...state.lessons, [LESSON]: lesson }, last_lesson_id: LESSON };
}

function emptyState(): LearnerCourseState {
  return { schema_version: 1, learner_id: "default", lessons: {}, last_lesson_id: null, unlock_all_mode: false };
}

/** The journey the server works out from a state: the captured one, with the state's Unlock All and mastery count. */
function journeyOf(state: LearnerCourseState): CourseJourneySummary {
  const mastered = Object.values(state.lessons).filter((lesson) => lesson.mastered).length;
  return {
    ...(fixtures.journey_get.journey as CourseJourneySummary),
    learner_id: state.learner_id,
    unlock_all_mode: state.unlock_all_mode,
    mastered_lessons: mastered,
  };
}

/** The lesson after a turn action, like LessonFSM: start, explore, advance (the last unlocks the exam), review. */
function applyTurn(lesson: LessonProgress, action: string, stepId: string): LessonProgress {
  const step = lesson.steps[stepId];
  if (!step) return lesson;
  switch (action) {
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
      const next = STEPS[STEPS.indexOf(stepId) + 1];
      const nextStep = next ? lesson.steps[next] : undefined;
      if (next && nextStep) {
        if (nextStep.status === "locked") nextStep.status = "active";
        nextStep.visited = true;
        lesson.active_step_id = next;
      } else {
        lesson.active_step_id = EXAM;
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

function lessonStateFrame(state: LearnerCourseState) {
  const lesson = lessonOf(state);
  const active = lesson.active_step_id;
  const activeStatus = active ? lesson.steps[active]?.status : undefined;
  const index = active ? STEPS.indexOf(active) : -1;
  return {
    lesson_id: LESSON,
    active_step_id: active,
    lesson_status: lesson.status,
    step_statuses: {
      ...Object.fromEntries(STEPS.map((id) => [id, lesson.steps[id]?.status ?? "locked"])),
      [EXAM]: lesson.exam_unlocked ? "active" : "locked",
    },
    can_advance: index >= 0,
    exam_unlocked: lesson.exam_unlocked,
    next_step_id: index >= 0 ? (STEPS[index + 1] ?? EXAM) : null,
    guided_experiment: activeStatus === "active" ? EXPERIMENT : null,
    key_takeaway: TAKEAWAY,
    state,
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

function sseResponse(frames: Array<[string, unknown]>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const [event, data] of frames) {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      }
      controller.close();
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

function installServer(options: { persisted?: boolean; serverState?: LearnerCourseState } = {}): FakeServer {
  const server: FakeServer = {
    requests: [],
    calls: (path) => server.requests.filter((request) => request.url.split("?")[0] === `/api/rag/api${path}`),
    persisted: options.persisted ?? false,
  };
  const serverState = options.serverState ?? emptyState();

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    server.requests.push({ url, method, body });
    const path = url.split("?")[0]?.replace("/api/rag/api", "") ?? "";

    if (path === "/course/journey") {
      return jsonResponse({
        journey: journeyOf(serverState),
        state: serverState,
        persisted: server.persisted,
        storage_backend: server.persisted ? "sqlite" : "none",
      });
    }
    if (path === "/course/progress") {
      const state = method === "POST" ? (body?.state as LearnerCourseState) : serverState;
      return jsonResponse({ persisted: server.persisted, state, journey: journeyOf(state) });
    }
    if (path === "/course/preferences") {
      const state = {
        ...((body?.session_state as LearnerCourseState | undefined) ?? serverState),
        unlock_all_mode: body?.unlock_all_mode === true,
      };
      return jsonResponse({ state, journey: journeyOf(state), persisted: server.persisted });
    }
    if (path === `/course/lessons/${LESSON}`) return jsonResponse(fixtures.lesson_detail);
    if (path.startsWith("/course/lessons/")) return jsonResponse({ detail: "Unknown lesson" }, 404);
    if (path === "/corpus/facets") return jsonResponse({ modules: [], source_kinds: ["slide", "transcript", "image"] });

    if (path === "/course/turn/stream") {
      const action = String(body?.action);
      const stepId = String(body?.step_id);
      const state = (body?.session_state as LearnerCourseState | undefined) ?? emptyState();
      const next = withLesson(state, applyTurn(lessonOf(state), action, stepId));
      const title = STEP_TITLES[STEPS.indexOf(stepId)] ?? stepId;
      const text =
        action === "widget_interaction"
          ? `You moved the discount rate in ${title}: distant cash flows lose the most value.`
          : action === "user_message"
            ? `Patient answer to "${String(body?.message)}".`
            : `Tutor explains ${title}.`;
      return sseResponse([
        ["phase", { phase: "retrieving" }],
        ["lesson_state", lessonStateFrame(next)],
        [
          "answer",
          {
            ...fixtures.answer,
            text,
            key_takeaway: TAKEAWAY,
            next_action_hint: "Try the widget, then share what you found.",
          },
        ],
        ["phase", { phase: "composing_ui" }],
        ["a2ui", { surfaceId: WIDGETS_SURFACE_ID, messages: widgetMessages(lessonStateFrame(next).active_step_id ?? stepId) }],
        ["done", {}],
      ]);
    }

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
      const lesson = lessonOf((body?.session_state as LearnerCourseState | undefined) ?? emptyState());
      if (!lesson.exam_unlocked) return jsonResponse({ detail: "Finish every concept step first." }, 409);
      return jsonResponse(fixtures.assessment_generate);
    }

    if (path === "/course/assessment/grade") {
      const state = (body?.session_state as LearnerCourseState | undefined) ?? emptyState();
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
      return jsonResponse({
        result,
        updated_state: withLesson(state, lesson),
        next_lesson_id: result.passed ? NEXT_LESSON : null,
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

function rail() {
  return within(screen.getByRole("navigation", { name: "Lesson steps" }));
}

function stepPill(index: number): HTMLElement {
  return rail().getByRole("button", { name: new RegExp(`^Step ${index + 1}: `) });
}

/** Waits until no turn is streaming: the rail's call to action is enabled again. */
async function settled() {
  await waitFor(() => {
    const cta = document.querySelector<HTMLButtonElement>("[data-cta]");
    expect(cta?.disabled ?? false).toBe(false);
  });
}

function turnBodies(server: FakeServer) {
  return server.calls("/course/turn/stream").map((request) => request.body ?? {});
}

function seedProgress(lesson: Partial<LessonProgress>, completed: string[] = []) {
  const state = {
    version: 2,
    completedUnitIds: completed,
    lastVisited: { moduleSlug: "foundations-of-finance", unitId: LESSON },
    lessonStates: { [LESSON]: { ...newLesson(), ...lesson } },
  };
  window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
}

function savedProgress(): { completedUnitIds: string[]; lessonStates: Record<string, LessonProgress> } {
  return JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? "{}");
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
  return render(<RagWorkspace initialModule="foundations-of-finance" initialLessonId={LESSON} />);
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("Lesson Flow studio", () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    resetSplitRatioMemoryCache();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
    window.localStorage.clear();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("opens the lesson on its rail and flows through every concept into the mastery test", async () => {
    const server = installServer();
    renderLesson();

    // The rail lists the four concepts, then the locked Mastery Test.
    expect(screen.getByRole("tab", { name: "Lesson Flow", selected: true })).toBeInTheDocument();
    STEP_TITLES.forEach((title, index) => expect(stepPill(index)).toHaveAccessibleName(`Step ${index + 1}: ${title} (locked)`));
    expect(rail().getByRole("button", { name: "Mastery Test (locked)" })).toBeDisabled();
    expect(screen.getByRole("region", { name: "Lesson overview" })).toHaveTextContent(STEP_TITLES[0] ?? "");
    await waitFor(() => expect(screen.getByTestId("lesson-coverage")).toBeInTheDocument());

    fireEvent.click(rail().getByRole("button", { name: "Start Lesson" }));
    expect(await screen.findByRole("heading", { name: `Step 1 of 4: ${STEP_TITLES[0]}` })).toBeInTheDocument();
    await settled();

    // Step 1: tutor explanation, the widget on stage, the experiment banner and the objective.
    expect(screen.getByText(`Tutor explains ${STEP_TITLES[0]}.`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();
    expect(screen.getByTestId("experiment-banner")).toHaveTextContent(EXPERIMENT);
    expect(screen.getByTestId("lesson-objective")).toHaveTextContent(
      fixtures.lesson_detail.lesson.steps[0]?.learning_objective ?? "",
    );
    expect(screen.getByTestId("key-takeaway")).toHaveTextContent(TAKEAWAY);
    expect(stepPill(0)).toHaveAttribute("aria-current", "step");
    expect(turnBodies(server)[0]).toMatchObject({
      lesson_id: LESSON,
      step_id: STEPS[0],
      action: "start_step",
      session_filters: { module: "foundations-of-finance" },
    });

    // Steps 2 to 4 through "Next Concept".
    for (const index of [1, 2, 3]) {
      fireEvent.click(rail().getByRole("button", { name: "Next Concept" }));
      expect(
        await screen.findByRole("heading", { name: `Step ${index + 1} of 4: ${STEP_TITLES[index]}` }),
      ).toBeInTheDocument();
      await settled();
      expect(stepPill(index - 1)).toHaveAttribute("data-step-status", "completed");
      expect(stepPill(index)).toHaveAttribute("aria-current", "step");
      expect(screen.getByRole("heading", { name: `Timeline for ${STEPS[index]}` })).toBeInTheDocument();
    }
    expect(turnBodies(server).map((body) => [body.action, body.step_id])).toEqual([
      ["start_step", STEPS[0]],
      ["advance_step", STEPS[0]],
      ["advance_step", STEPS[1]],
      ["advance_step", STEPS[2]],
    ]);

    // The last concept offers the test: advancing unlocks it, then it is generated on the stage.
    fireEvent.click(rail().getByRole("button", { name: "Start Mastery Test" }));
    expect(await screen.findByRole("form", { name: fixtures.assessment_generate.assessment.title })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mastery Test" })).toBeInTheDocument();
    expect(rail().getByRole("button", { name: "Mastery Test (unlocked)" })).toHaveAttribute("aria-current", "step");
    expect(stepPill(3)).toHaveAttribute("data-step-status", "completed");
    const generate = server.calls("/course/assessment/generate");
    expect(generate).toHaveLength(1);
    expect(generate[0]?.body).toMatchObject({ lesson_id: LESSON });
    expect((generate[0]?.body?.session_state as LearnerCourseState).lessons[LESSON]?.exam_unlocked).toBe(true);

    // The state was kept: a reload resumes the lesson where it is.
    expect(savedProgress().lessonStates[LESSON]?.exam_unlocked).toBe(true);
  });

  it("sends a widget experiment to the tutor and shows the learner's chip in the thread", async () => {
    const server = installServer();
    renderLesson();
    fireEvent.click(rail().getByRole("button", { name: "Start Lesson" }));
    await screen.findByRole("heading", { name: `Timeline for ${STEPS[0]}` });
    await settled();

    // Outside a share nothing reaches the tutor; moving the slider offers "Share with Tutor".
    fireEvent.change(screen.getByRole("slider", { name: "Discount rate" }), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Share with Tutor" }));

    await waitFor(() => expect(server.calls("/course/turn/stream")).toHaveLength(2));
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

    // The step was explored: the experiment banner is gone and the rail marks it.
    expect(screen.queryByTestId("experiment-banner")).toBeNull();
    expect(stepPill(0)).toHaveAttribute("data-step-status", "interacted");
    expect(savedProgress().lessonStates[LESSON]?.steps[STEPS[0] ?? ""]?.interaction_count).toBe(1);

    // A free question goes to the same step through the composer and follow-up chips.
    fireEvent.click(within(screen.getByRole("group", { name: "Follow-up questions" })).getByRole("button", { name: "Explain that more simply" }));
    expect(await screen.findByText('Patient answer to "Explain that more simply".')).toBeInTheDocument();
    expect(turnBodies(server)[2]).toMatchObject({ action: "user_message", step_id: STEPS[0], message: "Explain that more simply" });
  });

  it("fails the mastery test, reviews the weak concept, then passes the retake and keeps the mastery", async () => {
    const server = installServer();
    seedProgress({
      status: "ready_for_exam",
      active_step_id: EXAM,
      exam_unlocked: true,
      steps: Object.fromEntries(STEPS.map((id) => [id, { status: "completed", interaction_count: 1, visited: true }])),
    });
    renderLesson();

    expect(rail().getByRole("button", { name: "Mastery Test (unlocked)" })).toBeEnabled();
    fireEvent.click(rail().getByRole("button", { name: "Start Mastery Test" }));
    await screen.findByRole("form", { name: fixtures.assessment_generate.assessment.title });

    // A wrong answer: below 75%, the banner sends the learner back to the weak concept.
    answerTest("a");
    const review = await screen.findByRole("region", { name: "Mastery result" });
    expect(review).toHaveAttribute("data-mastery", "review");
    expect(review).toHaveTextContent("1 of 5 right (20%): the pass mark is 75%.");
    expect(review).toHaveTextContent("Revisit how the discount rate must match the cash flow.");
    const grade = server.calls("/course/assessment/grade")[0]?.body ?? {};
    expect(grade).toMatchObject({ lesson_id: LESSON, assessment_id: ASSESSMENT_ID });
    expect((grade.answers as AssessmentAnswer[])[0]).toEqual({ question_id: "q1", selected_option_id: "a", numeric_value: null });
    expect(savedProgress().lessonStates[LESSON]).toMatchObject({ status: "needs_remediation", attempts: 1, mastered: false });

    fireEvent.click(within(review).getByRole("button", { name: `Review concept: ${STEP_TITLES[0]}` }));
    expect(await screen.findByRole("heading", { name: `Review Step 1 of 4: ${STEP_TITLES[0]}` })).toBeInTheDocument();
    await settled();
    expect(turnBodies(server).at(-1)).toMatchObject({ action: "remediate", step_id: STEPS[0] });
    expect(screen.queryByRole("form", { name: fixtures.assessment_generate.assessment.title })).toBeNull();
    expect(screen.getByRole("heading", { name: `Timeline for ${STEPS[0]}` })).toBeInTheDocument();

    // While reviewing, the retake is one click away on the rail; it generates a fresh test.
    fireEvent.click(rail().getByRole("button", { name: "Retake Mastery Test" }));
    await waitFor(() => expect(server.calls("/course/assessment/generate")).toHaveLength(2));
    await screen.findByRole("button", { name: "Submit Lesson Test" });
    expect(turnBodies(server).filter((body) => body.action === "advance_step")).toHaveLength(0);
    answerTest("d");
    const passed = await screen.findByRole("region", { name: "Mastery result" });
    await waitFor(() => expect(passed).toHaveAttribute("data-mastery", "passed"));
    expect(passed).toHaveTextContent("Lesson mastered");
    expect(passed).toHaveTextContent("5 of 5 right (100%)");
    expect(within(passed).getByRole("img", { name: "Score 100%, pass mark 75%: passed" })).toBeInTheDocument();

    // Mastery is saved, counts as a completed lesson, and shows in the syllabus.
    const saved = savedProgress();
    expect(saved.lessonStates[LESSON]).toMatchObject({ mastered: true, status: "passed", attempts: 2, best_score: 1 });
    expect(saved.completedUnitIds).toContain(LESSON);
    expect(rail().getByRole("button", { name: "Mastery Test (mastered)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Course syllabus" }));
    const syllabus = within(screen.getByRole("complementary", { name: "Course syllabus" }));
    expect(syllabus.getByText("Mastered 100%")).toBeInTheDocument();
    expect(syllabus.getByText("Review lesson")).toBeInTheDocument();

    // The next lesson opens from the banner.
    fireEvent.click(within(passed).getByRole("button", { name: /Next lesson: Inflation, Interest Rates & Global Currencies/ }));
    await waitFor(() => expect(turnBodies(server).at(-1)).toMatchObject({ lesson_id: NEXT_LESSON, action: "start_step" }));
    expect(stepPill(0)).toHaveAccessibleName(/^Step 1: Nominal vs\. Real Cash Flows/);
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
    fireEvent.click(screen.getByRole("button", { name: "Course syllabus" }));
    const syllabus = within(screen.getByRole("complementary", { name: "Course syllabus" }));

    fireEvent.click(syllabus.getByRole("button", { name: "Export progress" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(syllabus.getByRole("status")).toHaveTextContent("Progress exported.");
    const file = JSON.parse(await (exported as unknown as Blob).text());
    expect(file).toMatchObject({ format: "diversified-progress", version: 2 });
    expect(file.progress.completedUnitIds).toEqual([LESSON]);
    expect(file.progress.lessonStates[LESSON]).toMatchObject({ mastered: true, best_score: 0.9 });

    // Start over, then import the exported file.
    act(() => {
      window.localStorage.clear();
    });
    const input = syllabus.getByLabelText("Import progress") as HTMLInputElement;
    const upload = async (text: string) => {
      await act(async () => {
        fireEvent.change(input, { target: { files: [new File([text], "progress.json", { type: "application/json" })] } });
      });
    };

    await upload("{ not json");
    expect(await syllabus.findByRole("alert")).toBeInTheDocument();

    await upload(JSON.stringify(file));
    expect(await syllabus.findByRole("status")).toHaveTextContent("Imported 1 completed lesson and 1 lesson state.");
    expect(savedProgress().lessonStates[LESSON]?.mastered).toBe(true);
    expect(syllabus.getByText("Mastered 90%")).toBeInTheDocument();
  });

  it("reads the earlier v1 progress without losing completed units", () => {
    installServer();
    window.localStorage.setItem(
      LEGACY_PROGRESS_STORAGE_KEY,
      JSON.stringify({ completedUnitIds: ["accounting-01-identity"], lastVisited: null }),
    );
    render(<RagWorkspace initialModule="accounting" />);
    fireEvent.click(screen.getByRole("button", { name: "Course syllabus" }));
    expect(
      within(screen.getByRole("complementary", { name: "Course syllabus" })).getByRole("button", {
        name: "Mark The Balance Sheet: Assets, Debt & Equity incomplete",
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("hydrates from a persisted server state and saves changes back in the background", async () => {
    const serverState = withLesson(emptyState(), {
      ...newLesson(),
      status: "passed",
      mastered: true,
      best_score: 0.8,
      attempts: 1,
    });
    const server = installServer({ persisted: true, serverState });
    renderLesson();
    await waitFor(() => expect(rail().getByRole("button", { name: "Mastery Test (mastered)" })).toBeInTheDocument());
    // The stored copy comes with the learner's journey (the BFF names the learner, so the URL carries no id).
    expect(server.calls("/course/journey")).toHaveLength(1);
    expect(server.calls("/course/journey")[0]).toMatchObject({ method: "GET", url: "/api/rag/api/course/journey" });
    await waitFor(
      () => expect(server.calls("/course/progress").some((call) => call.method === "POST")).toBe(true),
      { timeout: 3000 },
    );
  });

  it("switches to Open Q&A, which still streams free questions through /api/chat/stream", async () => {
    const server = installServer();
    renderLesson();
    fireEvent.click(screen.getByRole("tab", { name: "Open Q&A" }));
    expect(screen.queryByRole("navigation", { name: "Lesson steps" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Open Q&A", selected: true })).toBeInTheDocument();

    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "What is the cost of capital?" } });
    fireEvent.submit(screen.getByRole("form", { name: "Ask a question" }));
    expect(await screen.findByText("Open Q&A answer about the cost of capital.")).toBeInTheDocument();
    expect(server.calls("/chat/stream")).toHaveLength(1);
    expect(server.calls("/course/turn/stream")).toHaveLength(0);

    // And back to the lesson, where it left off.
    fireEvent.click(screen.getByRole("tab", { name: "Lesson Flow" }));
    expect(rail().getByRole("button", { name: "Start Lesson" })).toBeInTheDocument();
  });

  it("opens Open Q&A for a ?prompt= link", () => {
    installServer();
    render(<RagWorkspace initialModule="foundations-of-finance" initialPrompt="Explain WACC" />);
    expect(screen.getByRole("tab", { name: "Open Q&A", selected: true })).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Explain WACC");
  });
});
