"use client";

// One lesson's session in the flow-state studio (SPEC 7.1; v2 SPEC 7.2, 9.2): tutor turns over
// POST /api/course/lessons/{id}/turn (the welcome that starts a lesson, its concept steps, questions, widget
// experiments, "I don't understand"), the widget-to-tutor action bridge, and the mastery test (generate, grade).
// The signed-in learner can send session_state once it has loaded. The lesson_state frame and grade response
// send the resulting state back to `store`.
//
// Requests and React's effect lifecycle. The studio's effects are torn down and set up again while its state is
// kept: by React's development double effect (mount, cleanup, mount), and in production whenever Next hides the
// page instead of unmounting it (cacheComponents keeps a page in an <Activity> across navigations). The session is
// written for that sequence:
// - Leaving (the cleanup) aborts every request and takes back what it had not finished: a turn still streaming
//   leaves the thread, a test being generated is dropped, a test being graded can be submitted again. Nothing
//   stays "streaming" with no request behind it.
// - A request starts one microtask after it is asked for, so one cancelled in the tick it was asked in (the double
//   effect) never reaches the server. A lesson welcomed from a mount effect is therefore welcomed by one request.
// - Coming back (`open` for the lesson already open) asks for the lesson's blueprint again if leaving cancelled it.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProcessableMessagePayload } from "@a2ui/web_core";
import { postActionEnvelope } from "@/lib/a2ui/actions";
import { createRagProcessor, type RagProcessor } from "@/lib/a2ui/catalog";
import {
  A2uiEventSchema,
  COURSE_ACTION_NAMES,
  CourseAnswerEventSchema,
  ErrorEventSchema,
  FOCUS_CONCEPT_MAX_CHARS,
  LessonStateEventSchema,
  PhaseEventSchema,
  SHOWN_WIDGETS_MAX,
  SourcesEventSchema,
  WIDGET_NAMES,
  WIDGETS_SURFACE_ID,
  type ActionEnvelope,
  type AssessmentAnswer,
  type CourseAction,
  type CourseWidgetInteraction,
  type ErrorEvent,
  type LessonDetailResponse,
  type LessonTurnRequest,
  type LessonView,
  type TurnAction,
} from "@/lib/a2ui/schemas";
import { ADAPTIVE_WIDGET_EVENT, ANSWER_DELTA_EVENT, readAdaptiveWidget, readAnswerDeltaFrame } from "@/lib/a2ui/sse";
import {
  CourseApiError,
  errorOfThrown,
  fetchLessonDetail,
  generateAssessment,
  gradeAssessment,
  streamLessonTurn,
} from "./api";
import type { CourseTurn, ExamSession, LearnerStateStore } from "./types";

const HISTORY_LIMIT = 6;
const COURSE_ACTIONS: ReadonlySet<string> = new Set(COURSE_ACTION_NAMES);
const CATALOG_WIDGETS: ReadonlySet<string> = new Set(WIDGET_NAMES);
/** The least time between two draws of a streaming answer: the pieces that arrive in between are drawn together. */
const STREAM_DRAW_MS = 40;

/** What the studio knows of the lesson before the server answers: its id, course, steps and exam step. */
export type SessionLesson = {
  id: string;
  courseSlug: string;
  title: string;
  stepIds: readonly string[];
  stepTitles: Readonly<Record<string, string>>;
  /** The widget each concept step teaches with (its catalog name), by step id. */
  stepWidgets: Readonly<Record<string, string>>;
  examStepId: string;
};

export type CourseSession = {
  lesson: SessionLesson | null;
  detail: LessonDetailResponse | null;
  turns: CourseTurn[];
  /** The lesson view of the latest lesson_state frame. */
  view: LessonView | null;
  busy: boolean;
  exam: ExamSession | null;
  /** A practice stop replaces the open test when the learner is ready to try again. */
  assessmentPractice: { assessmentId: string; stepId: string } | null;
  inspect: { chunkId: string; nonce: number } | null;
  /** The error of the last failed action-bridge call, until the next one succeeds. */
  actionError: ErrorEvent | null;
  /**
   * Why the server refused to start the lesson (welcome_lesson answered 409: the journey keeps it locked). Null
   * again once the lesson is welcomed anew, another lesson opens, or the studio is left.
   */
  lockedReason: string | null;
  open(lesson: SessionLesson): void;
  close(): void;
  /**
   * Starts the lesson (v2 SPEC 9.2): the tutor's welcome, then its active concept step (the first, for a lesson
   * not started). Does nothing unless the thread is empty, so asking twice welcomes once; nor when `lessonId` is
   * given and another lesson is the one open.
   */
  welcome(lessonId?: string): void;
  /** Opens a concept step (the active one by default). A lesson not started yet is welcomed instead. */
  startStep(stepId?: string): void;
  ask(message: string): void;
  /**
   * "I don't understand": asks for a simpler visual of the active concept step, or of `focusConcept` within it.
   * Changes no lesson state. Does nothing before the lesson starts.
   */
  stillConfused(focusConcept?: string): void;
  advance(options?: { thenStartExam?: boolean }): void;
  remediate(stepId: string): void;
  reportInteraction(stepId: string, interaction: CourseWidgetInteraction): void;
  practiceAssessmentQuestion(questionId: string): void;
  startExam(): void;
  submitExam(assessmentId: string, answers: AssessmentAnswer[]): void;
  retry(turnId: string): void;
};

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `course-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function invalidEvent(eventName: string): ErrorEvent {
  return { kind: "internal", message: `The server sent an unexpected "${eventName}" event.`, retryable: true };
}

function surfaceIdsOf(processor: RagProcessor): string[] {
  return Array.from(processor.getSurfaces().keys());
}

/**
 * The reason in the server's refusal of a locked lesson. Its 409 reads `lesson {id} is locked. {reason}`, where
 * the reason is the journey's lock_reason for that lesson: the same words the journey map shows.
 */
export function lockReasonOf(message: string, lessonId: string): string {
  const prefix = `lesson ${lessonId} is locked.`;
  const reason = (message.startsWith(prefix) ? message.slice(prefix.length) : message).trim();
  return reason || "This lesson is locked.";
}

/**
 * The widgets the learner has been shown on `stepId` since the lesson last turned to it, least recently shown
 * first and without duplicates: what a still_confused turn sends as `shown_widgets`, so that the server offers a
 * different visual on every press. The step's own widget comes first; each turn that drew a widget then moves the
 * its primary visual to the end. An accompanying practice card does not count. Only the turns
 * since the thread last left the step count, so the list starts again when the step changes; a turn that failed
 * before its widget was drawn shows nothing, so a retry asks for the same widget.
 */
export function shownWidgetsOf(
  turns: readonly (Pick<CourseTurn, "focusStepId" | "surfaceIds" | "adaptiveWidget"> & Partial<Pick<CourseTurn, "processor">>)[],
  lesson: Pick<SessionLesson, "stepWidgets">,
  stepId: string,
): string[] {
  const own = lesson.stepWidgets[stepId];
  let first = turns.length;
  while (first > 0 && turns[first - 1]?.focusStepId === stepId) first -= 1;
  const shown: string[] = own ? [own] : [];
  for (const turn of turns.slice(first)) {
    if (!turn.surfaceIds.includes(WIDGETS_SURFACE_ID)) continue;
    const surface = turn.processor?.getSurfaces().get(WIDGETS_SURFACE_ID);
    const primary = Array.from(surface?.componentsModel.values ?? []).find((item) => CATALOG_WIDGETS.has(item.type));
    const widget = turn.adaptiveWidget?.widget ?? primary?.type ?? own;
    if (!widget) continue;
    const at = shown.indexOf(widget);
    if (at !== -1) shown.splice(at, 1);
    shown.push(widget);
  }
  return shown.slice(-SHOWN_WIDGETS_MAX);
}

/**
 * Collects the pieces of a streaming answer and hands the text so far to `draw`, at once for the first piece and
 * then at most every STREAM_DRAW_MS: a model writes many small pieces a second, and each draw renders the thread.
 */
function answerStream(draw: (text: string) => void) {
  let text = "";
  let drawnAt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    drawnAt = Date.now();
    draw(text);
  };
  const schedule = () => {
    if (timer !== null) return;
    const wait = STREAM_DRAW_MS - (Date.now() - drawnAt);
    if (wait <= 0) flush();
    else timer = setTimeout(flush, wait);
  };
  return {
    push(piece: string) {
      text += piece;
      schedule();
    },
    /** Starts the text again from `piece` (a frame with `reset`): what was collected so far is void. */
    restart(piece: string) {
      text = piece;
      schedule();
    },
    /** Ends the stream. `drawRest` draws the text still waiting (for a turn that ends without its answer). */
    end(drawRest: boolean) {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      if (drawRest) draw(text);
    },
  };
}

/** The label a turn shows in the thread: the question, the step it opens, or what the learner tried. */
export function turnLabel(
  lesson: SessionLesson,
  kind: TurnAction,
  stepId: string,
  extra: { message?: string; summary?: string; focusConcept?: string } = {},
): string {
  const index = lesson.stepIds.indexOf(stepId);
  const title = lesson.stepTitles[stepId] ?? stepId;
  const position = `Step ${index + 1} of ${lesson.stepIds.length}: ${title}`;
  switch (kind) {
    case "user_message":
      return extra.message ?? "";
    case "widget_interaction":
      return extra.summary ?? "Explored the visual";
    case "advance_step": {
      const next = lesson.stepIds[index + 1];
      return next ? `Step ${index + 2} of ${lesson.stepIds.length}: ${lesson.stepTitles[next] ?? next}` : "Mastery Test";
    }
    case "remediate":
      return `Review ${position}`;
    case "still_confused":
      return `Can you explain ${extra.focusConcept || title} more simply?`;
    default:
      return position;
  }
}

export type UseCourseSessionOptions = {
  store: LearnerStateStore;
  /** Called with the next lesson after a passed test, and when the learner continues to it. */
  onLessonMastered?: (lessonId: string, nextLessonId: string | null) => void;
};

function requestState(store: LearnerStateStore) {
  return store.getForRequest ? store.getForRequest() : { state: store.get(), owner: undefined };
}

export function useCourseSession({ store, onLessonMastered }: UseCourseSessionOptions): CourseSession {
  const [lesson, setLesson] = useState<SessionLesson | null>(null);
  const lessonRef = useRef<SessionLesson | null>(null);
  const [detail, setDetail] = useState<LessonDetailResponse | null>(null);
  const [turns, setTurns] = useState<CourseTurn[]>([]);
  const turnsRef = useRef<CourseTurn[]>([]);
  const [view, setView] = useState<LessonView | null>(null);
  const viewRef = useRef<LessonView | null>(null);
  const [exam, setExamState] = useState<ExamSession | null>(null);
  const examRef = useRef<ExamSession | null>(null);
  const [assessmentPractice, setAssessmentPractice] = useState<CourseSession["assessmentPractice"]>(null);
  const assessmentPracticeRef = useRef<CourseSession["assessmentPractice"]>(null);
  const [inspect, setInspect] = useState<CourseSession["inspect"]>(null);
  const [actionError, setActionError] = useState<ErrorEvent | null>(null);
  const [lockedReason, setLockedReason] = useState<string | null>(null);
  const controllersRef = useRef(new Map<string, AbortController>());
  // What the learner shared with the tutor, by the turn that carried it: a failed one can be sent again.
  const interactionsRef = useRef(new Map<string, CourseWidgetInteraction>());
  // The lesson whose blueprint is loaded or on its way, so coming back to the lesson asks at most once more.
  const detailRef = useRef<{ lessonId: string; loaded: boolean } | null>(null);
  const storeRef = useRef(store);
  const masteredRef = useRef(onLessonMastered);
  // The session's own entry points, for the action bridge (created before them).
  const bridgeRef = useRef<{
    run(
      kind: TurnAction,
      stepId: string,
      extra?: { message?: string; interaction?: CourseWidgetInteraction; focusConcept?: string },
    ): void;
    startExam(): void;
    submitExam(assessmentId: string, answers: AssessmentAnswer[]): void;
  } | null>(null);

  useEffect(() => {
    storeRef.current = store;
    masteredRef.current = onLessonMastered;
  }, [store, onLessonMastered]);

  const commitTurns = useCallback((next: CourseTurn[]) => {
    turnsRef.current = next;
    setTurns(next);
  }, []);

  const patchTurn = useCallback(
    (turnId: string, changes: Partial<CourseTurn>) => {
      const current = turnsRef.current;
      if (!current.some((turn) => turn.id === turnId)) return;
      commitTurns(current.map((turn) => (turn.id === turnId ? { ...turn, ...changes } : turn)));
    },
    [commitTurns],
  );

  const setExam = useCallback((next: ExamSession | null) => {
    examRef.current = next;
    setExamState(next);
  }, []);

  const setPractice = useCallback((next: CourseSession["assessmentPractice"]) => {
    assessmentPracticeRef.current = next;
    setAssessmentPractice(next);
  }, []);

  const track = useCallback((key: string) => {
    const controller = new AbortController();
    controllersRef.current.set(key, controller);
    return {
      signal: controller.signal,
      done: () => {
        controllersRef.current.delete(key);
      },
    };
  }, []);

  const abortAll = useCallback(() => {
    for (const controller of controllersRef.current.values()) controller.abort();
    controllersRef.current.clear();
  }, []);

  /** Runs the course API request that a course-flow action stands for (its `course_action`). */
  const dispatchCourseAction = useCallback((action: CourseAction) => {
    const bridge = bridgeRef.current;
    const current = lessonRef.current;
    if (!bridge || !current || action.lesson_id !== current.id) return;
    switch (action.type) {
      case "report_widget_interaction":
        bridge.run("widget_interaction", action.step_id, {
          interaction: { ...action.widget_interaction, lesson_id: action.lesson_id, step_id: action.step_id },
        });
        return;
      case "advance_lesson_step":
        bridge.run("advance_step", action.step_id);
        return;
      case "remediate_concept":
        bridge.run("remediate", action.step_id);
        return;
      case "still_confused":
        // A widget's own "show me this more simply" (request_simpler_widget): the concept it names, on its step.
        bridge.run("still_confused", action.step_id, { focusConcept: action.focus_concept });
        return;
      case "start_lesson_assessment":
        bridge.startExam();
        return;
      case "submit_lesson_assessment":
        bridge.submitExam(action.assessment_id, action.answers);
        return;
    }
  }, []);

  /**
   * The action bridge of every surface in the session. inspect_chunk stays in the browser; every other action
   * goes to POST /api/a2ui/action, which validates it: a course-flow action comes back as the course API request
   * to make, a follow-up question becomes a question in the lesson.
   */
  const handleAction = useCallback(
    (envelope: ActionEnvelope, isCurrent: () => boolean) => {
      const { name, context } = envelope.action;
      if (name === "inspect_chunk") {
        const chunkId = context.chunkId;
        if (typeof chunkId === "string") {
          setInspect((previous) => ({ chunkId, nonce: (previous?.nonce ?? 0) + 1 }));
        }
        return;
      }
      if (!isCurrent()) return;
      const { signal, done } = track(newId());
      postActionEnvelope(envelope, signal)
        .then((response) => {
          if (signal.aborted || !isCurrent()) return;
          setActionError(null);
          if (COURSE_ACTIONS.has(name) && response.course_action) {
            dispatchCourseAction(response.course_action);
            return;
          }
          const current = lessonRef.current;
          const active = viewRef.current?.active_step_id;
          if (response.follow_up_question && current && bridgeRef.current) {
            const stepId = active && current.stepIds.includes(active) ? active : lastStepId(current);
            bridgeRef.current.run("user_message", stepId, { message: response.follow_up_question });
          }
        })
        .catch((error: unknown) => {
          if (!signal.aborted && isCurrent()) setActionError(errorOfThrown(error));
        })
        .finally(done);
    },
    [dispatchCourseAction, track],
  );

  const runTurn = useCallback(
    async (
      lessonId: string,
      turnId: string,
      stepId: string,
      processor: RagProcessor,
      body: LessonTurnRequest,
      signal: AbortSignal,
      owner?: string,
    ) => {
      const patch = (changes: Partial<CourseTurn>) => {
        if (!signal.aborted) patchTurn(turnId, changes);
      };
      const statusOf = () => turnsRef.current.find((turn) => turn.id === turnId)?.status;
      const writing = answerStream((text) => patch({ streamingText: text }));
      let answered = false;
      try {
        for await (const event of streamLessonTurn(lessonId, body, signal, owner)) {
          if (signal.aborted) return;
          switch (event.event) {
            case "phase": {
              const parsed = PhaseEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              patch({ phase: parsed.data.phase });
              break;
            }
            case ANSWER_DELTA_EVENT: {
              // A piece that is not text is skipped, not an error: the answer frame brings the whole text.
              const frame = readAnswerDeltaFrame(event);
              if (!frame || answered) break;
              // The tutor took back what it had written (a retried attempt): the text starts again from here.
              if (frame.reset) writing.restart(frame.delta);
              else if (frame.delta) writing.push(frame.delta);
              break;
            }
            case "lesson_state": {
              const parsed = LessonStateEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              const { state, journey, ...lessonView } = parsed.data;
              storeRef.current.set(state, journey);
              viewRef.current = lessonView;
              setView(lessonView);
              const current = lessonRef.current;
              const active =
                lessonView.active_step_id && current?.stepIds.includes(lessonView.active_step_id)
                  ? lessonView.active_step_id
                  : null;
              if (body.action === "welcome_lesson" && current && active && active !== stepId) {
                // The server chose the step the welcome teaches (the lesson's active one): the turn follows it.
                patch({
                  lessonState: parsed.data,
                  stepId: active,
                  focusStepId: active,
                  question: turnLabel(current, "welcome_lesson", active),
                });
                break;
              }
              patch({ lessonState: parsed.data, focusStepId: body.action === "advance_step" && active ? active : stepId });
              break;
            }
            case "answer": {
              const parsed = CourseAnswerEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              // The whole answer replaces the text drawn so far, in one render.
              answered = true;
              writing.end(false);
              patch({ answer: parsed.data, courseAnswer: parsed.data, streamingText: "" });
              break;
            }
            case "sources": {
              const parsed = SourcesEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              patch({ sources: parsed.data });
              break;
            }
            case ADAPTIVE_WIDGET_EVENT: {
              // The frame only describes the swap; the widgets surface that follows shows the simpler widget with
              // or without it, so a frame of another shape costs the pill, not the turn.
              const adaptive = readAdaptiveWidget(event);
              if (adaptive) patch({ adaptiveWidget: adaptive });
              break;
            }
            case "a2ui": {
              const parsed = A2uiEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              try {
                processor.processMessages(parsed.data.messages as ProcessableMessagePayload);
              } catch {
                return patch({
                  status: "error",
                  error: { kind: "internal", message: "The visual couldn't update right now.", retryable: false },
                });
              }
              patch({ surfaceIds: surfaceIdsOf(processor) });
              break;
            }
            case "error": {
              const parsed = ErrorEventSchema.safeParse(event.data);
              patch({ status: "error", error: parsed.success ? parsed.data : invalidEvent(event.event) });
              break;
            }
            case "done": {
              if (statusOf() !== "error") patch({ status: "done" });
              break;
            }
            case "parse_error":
              return patch({ status: "error", error: invalidEvent(event.event) });
            default:
              break;
          }
        }
        if (!signal.aborted && statusOf() === "streaming") {
          patch({
            status: "error",
            error: { kind: "internal", message: "The lesson stream ended before it finished.", retryable: true },
          });
        }
      } catch (error) {
        if (signal.aborted) return;
        if (body.action === "welcome_lesson" && error instanceof CourseApiError && error.status === 409) {
          // The journey keeps the lesson locked. That is not a failed turn: the lesson has not begun, so the turn
          // leaves the thread and the studio shows why the lesson is locked.
          setLockedReason(lockReasonOf(error.event.message, lessonId));
          commitTurns(turnsRef.current.filter((turn) => turn.id !== turnId));
          return;
        }
        patch({ status: "error", error: errorOfThrown(error) });
      } finally {
        // A turn that ends without its answer keeps every piece it received.
        writing.end(!answered);
      }
    },
    [commitTurns, patchTurn],
  );

  const run = useCallback(
    (
      kind: TurnAction,
      stepId: string,
      extra: {
        message?: string;
        interaction?: CourseWidgetInteraction;
        focusConcept?: string;
        then?: () => void;
      } = {},
    ) => {
      const current = lessonRef.current;
      if (!current || turnsRef.current.at(-1)?.status === "streaming") return;
      const request = requestState(storeRef.current);
      if (!request) return;
      const message = kind === "user_message" ? (extra.message ?? "").trim() : undefined;
      if (kind === "user_message" && !message) return;
      const focusConcept =
        kind === "still_confused"
          ? (extra.focusConcept ?? "").replace(/\s+/g, " ").trim().slice(0, FOCUS_CONCEPT_MAX_CHARS)
          : "";
      const id = newId();
      const processor = createRagProcessor((envelope) =>
        handleAction(envelope, () => {
          const latest = turnsRef.current.at(-1);
          const currentExam = examRef.current;
          if (!latest || latest.status === "streaming" || currentExam?.status === "grading") return false;
          if (latest.id === id) return true;
          const visible = turnsRef.current.findLast((turn) =>
            turn.focusStepId === latest.focusStepId && turn.surfaceIds.includes(WIDGETS_SURFACE_ID),
          );
          return visible?.id === id;
        }),
      );
      const history = turnsRef.current
        .flatMap((turn) =>
          turn.status === "done" && turn.answer ? [{ question: turn.question, answer: turn.answer.text }] : [],
        )
        .slice(-HISTORY_LIMIT);
      // The lesson is in the request's path. A welcome names no step: the server teaches the lesson's active one.
      const body: LessonTurnRequest = {
        ...(kind === "welcome_lesson" ? {} : { step_id: stepId }),
        action: kind,
        ...(message ? { message } : {}),
        ...(extra.interaction ? { widget_interaction: extra.interaction } : {}),
        ...(focusConcept ? { focus_concept: focusConcept } : {}),
        // What the learner has seen on this step, so that every press shows another visual.
        ...(kind === "still_confused" ? { shown_widgets: shownWidgetsOf(turnsRef.current, current, stepId) } : {}),
        session_state: request.state,
        history,
        session_filters: { module: current.courseSlug },
      };
      const turn: CourseTurn = {
        id,
        question: turnLabel(current, kind, stepId, {
          message,
          summary: extra.interaction?.summary,
          focusConcept,
        }),
        status: "streaming",
        phase: null,
        answer: null,
        sources: null,
        error: null,
        processor,
        surfaceIds: [],
        kind,
        stepId,
        focusStepId: stepId,
        lessonState: null,
        courseAnswer: null,
        streamingText: "",
        adaptiveWidget: null,
        focusConcept: focusConcept || null,
      };
      if (kind === "welcome_lesson") setLockedReason(null);
      if (extra.interaction) interactionsRef.current.set(id, extra.interaction);
      commitTurns([...turnsRef.current, turn]);
      const { signal, done } = track(id);
      // The request starts on the next microtask (see the top of this file): cancelled before then, it is never
      // made.
      queueMicrotask(() => {
        if (signal.aborted) return;
        void runTurn(current.id, id, stepId, processor, body, signal, request.owner).finally(() => {
          done();
          if (!signal.aborted && turnsRef.current.find((item) => item.id === id)?.status === "done") extra.then?.();
        });
      });
    },
    [commitTurns, handleAction, runTurn, track],
  );

  const startExam = useCallback(() => {
    const current = lessonRef.current;
    const currentExam = examRef.current;
    if (!current || currentExam?.status === "loading" || currentExam?.status === "grading") return;
    const request = requestState(storeRef.current);
    if (!request) return;
    const loading: ExamSession = {
      id: newId(),
      status: "loading",
      assessment: null,
      processor: null,
      result: null,
      nextLessonId: null,
      error: null,
    };
    const practice = assessmentPracticeRef.current;
    setExam(loading);
    const { signal, done } = track(loading.id);
    generateAssessment({
      lesson_id: current.id,
      session_state: request.state,
      ...(practice ? { replaces_assessment_id: practice.assessmentId } : {}),
    }, signal, request.owner)
      .then((response) => {
        if (signal.aborted || examRef.current?.id !== loading.id) return;
        const processor = createRagProcessor((envelope) =>
          handleAction(envelope, () => examRef.current?.id === loading.id),
        );
        processor.processMessages(response.surface_messages as ProcessableMessagePayload);
        setPractice(null);
        setExam({ ...loading, status: "ready", assessment: response.assessment, processor });
      })
      .catch((error: unknown) => {
        if (!signal.aborted && examRef.current?.id === loading.id) {
          setExam({ ...loading, status: "error", error: errorOfThrown(error) });
        }
      })
      .finally(done);
  }, [handleAction, setExam, setPractice, track]);

  const practiceAssessmentQuestion = useCallback((questionId: string) => {
    const current = lessonRef.current;
    const activeExam = examRef.current;
    const assessment = activeExam?.assessment;
    if (!current || activeExam?.status !== "ready" || !assessment) return;
    const question = assessment.questions.find((item) => item.id === questionId);
    if (!question) return;
    const stepId = current.stepIds.includes(question.remediation_step_id)
      ? question.remediation_step_id
      : current.stepIds[0];
    if (!stepId) return;
    setPractice({ assessmentId: assessment.assessment_id, stepId });
    setExam(null);
    run("start_step", stepId);
  }, [run, setExam, setPractice]);

  const submitExam = useCallback(
    (assessmentId: string, answers: AssessmentAnswer[]) => {
      const current = lessonRef.current;
      const session = examRef.current;
      if (!current || !session || session.assessment?.assessment_id !== assessmentId) return;
      if (session.status === "grading" || session.status === "graded") return;
      const request = requestState(storeRef.current);
      if (!request) return;
      setExam({ ...session, status: "grading", error: null });
      const { signal, done } = track(newId());
      gradeAssessment(
        {
          lesson_id: current.id,
          assessment_id: assessmentId,
          answers,
          session_state: request.state,
        },
        signal,
        request.owner,
      )
        .then((response) => {
          if (signal.aborted) return;
          // The state and the journey of the graded test are kept before the result shows, so the journey map,
          // the lesson gate and the celebration all see them in the same render. A server that stored the state
          // itself (`persisted`) is sent nothing more for it.
          storeRef.current.set(response.updated_state, response.journey, { persisted: response.persisted === true });
          setExam({ ...session, status: "graded", result: response.result, nextLessonId: response.next_lesson_id });
          if (response.result.passed) masteredRef.current?.(current.id, response.next_lesson_id);
        })
        .catch((error: unknown) => {
          if (!signal.aborted) setExam({ ...session, status: "ready", error: errorOfThrown(error) });
        })
        .finally(done);
    },
    [setExam, track],
  );

  useEffect(() => {
    bridgeRef.current = { run, startExam, submitExam };
  }, [run, startExam, submitExam]);

  const reset = useCallback(() => {
    abortAll();
    interactionsRef.current.clear();
    commitTurns([]);
    viewRef.current = null;
    setView(null);
    setExam(null);
    setPractice(null);
    detailRef.current = null;
    setDetail(null);
    setActionError(null);
    setLockedReason(null);
  }, [abortAll, commitTurns, setExam, setPractice]);

  /** Asks for the lesson's blueprint unless it is loaded or on its way: the studio works without it. */
  const loadDetail = useCallback(
    (lessonId: string) => {
      if (detailRef.current?.lessonId === lessonId) return;
      const request = { lessonId, loaded: false };
      detailRef.current = request;
      const { signal, done } = track(newId());
      queueMicrotask(() => {
        if (signal.aborted) return;
        fetchLessonDetail(lessonId, signal)
          .then((response) => {
            if (signal.aborted || lessonRef.current?.id !== lessonId) return;
            request.loaded = true;
            setDetail(response);
          })
          .catch(() => undefined)
          .finally(done);
      });
    },
    [track],
  );

  const open = useCallback(
    (next: SessionLesson) => {
      if (lessonRef.current?.id === next.id) {
        // The lesson is open already: coming back to it only restores the blueprint a departure cancelled.
        loadDetail(next.id);
        return;
      }
      reset();
      lessonRef.current = next;
      setLesson(next);
      // The blueprint adds the corpus and post-class coverage.
      loadDetail(next.id);
    },
    [loadDetail, reset],
  );

  const close = useCallback(() => {
    reset();
    lessonRef.current = null;
    setLesson(null);
  }, [reset]);

  const activeStepOf = useCallback((): string | null => {
    const current = lessonRef.current;
    if (!current) return null;
    const saved = storeRef.current.get().lessons[current.id]?.active_step_id ?? null;
    const active = viewRef.current?.active_step_id ?? saved;
    return active && current.stepIds.includes(active) ? active : null;
  }, []);

  /** Whether the lesson has begun: the server answered a turn of it here, or the saved progress says so. */
  const begun = useCallback((): boolean => {
    const current = lessonRef.current;
    if (!current) return false;
    const saved = storeRef.current.get().lessons[current.id];
    return viewRef.current !== null || (saved !== undefined && saved.status !== "not_started");
  }, []);

  /**
   * The welcome_lesson turn. It is how every lesson begins: the one turn the server checks against the journey's
   * locks (409), and the one that starts the lesson. `then` runs once it is answered.
   */
  const begin = useCallback(
    (then?: () => void) => {
      const current = lessonRef.current;
      const stepId = activeStepOf() ?? current?.stepIds[0];
      if (stepId) run("welcome_lesson", stepId, { then });
    },
    [activeStepOf, run],
  );

  const welcome = useCallback(
    (lessonId?: string) => {
      if (lessonId !== undefined && lessonRef.current?.id !== lessonId) return;
      // Only an empty thread is welcomed: a welcome on its way or answered is in the thread already.
      if (turnsRef.current.length === 0) begin();
    },
    [begin],
  );

  const startStep = useCallback(
    (stepId?: string) => {
      const current = lessonRef.current;
      if (!current) return;
      if (!begun()) {
        // No step is open before the lesson begins, and only the welcome is checked against the journey's locks.
        begin();
        return;
      }
      const target = stepId ?? activeStepOf() ?? current.stepIds[0];
      if (target) run("start_step", target);
    },
    [activeStepOf, begin, begun, run],
  );

  const ask = useCallback(
    (message: string) => {
      const current = lessonRef.current;
      if (!current) return;
      if (!begun()) {
        // A question before the lesson begins welcomes the learner first: every step is locked until then.
        begin(() => {
          const stepId = activeStepOf() ?? current.stepIds[0];
          if (stepId) run("user_message", stepId, { message });
        });
        return;
      }
      const stepId = activeStepOf() ?? lastStepId(current);
      run("user_message", stepId, { message });
    },
    [activeStepOf, begin, begun, run],
  );

  const stillConfused = useCallback(
    (focusConcept?: string) => {
      const current = lessonRef.current;
      // Before the lesson begins there is no step to be confused about. After its last concept, it is the last.
      if (!current || !begun()) return;
      run("still_confused", activeStepOf() ?? lastStepId(current), { focusConcept });
    },
    [activeStepOf, begun, run],
  );

  const advance = useCallback(
    (options: { thenStartExam?: boolean } = {}) => {
      const active = activeStepOf();
      if (!active) {
        if (options.thenStartExam) startExam();
        return;
      }
      run("advance_step", active, { then: options.thenStartExam ? startExam : undefined });
    },
    [activeStepOf, run, startExam],
  );

  const remediate = useCallback(
    (stepId: string) => {
      setExam(null);
      run("remediate", stepId);
    },
    [run, setExam],
  );

  const reportInteraction = useCallback(
    (stepId: string, interaction: CourseWidgetInteraction) => {
      run("widget_interaction", stepId, { interaction });
    },
    [run],
  );

  const retry = useCallback(
    (turnId: string) => {
      const turn = turnsRef.current.find((candidate) => candidate.id === turnId);
      if (!turn) return;
      if (turn.kind === "user_message") run("user_message", turn.stepId, { message: turn.question });
      else if (turn.kind === "widget_interaction") {
        // The experiment is sent again as the learner shared it; a turn that carried none has nothing to send.
        const interaction = interactionsRef.current.get(turn.id);
        if (interaction) run("widget_interaction", turn.stepId, { interaction });
      } else run(turn.kind, turn.stepId, { focusConcept: turn.focusConcept ?? undefined });
    },
    [run],
  );

  // Leaving the studio (an unmount, a page Next hides, React's development double effect) aborts every request
  // and takes back what was not finished, so that coming back finds nothing waiting on a request that is gone
  // (see the top of this file). What the server refused is forgotten too: the lesson is asked for again.
  useEffect(
    () => () => {
      abortAll();
      if (detailRef.current && !detailRef.current.loaded) detailRef.current = null;
      if (turnsRef.current.some((turn) => turn.status === "streaming")) {
        commitTurns(turnsRef.current.filter((turn) => turn.status !== "streaming"));
      }
      const test = examRef.current;
      if (test?.status === "loading") setExam(null);
      else if (test?.status === "grading") setExam({ ...test, status: "ready" });
      setLockedReason(null);
    },
    [abortAll, commitTurns, setExam],
  );

  return {
    lesson,
    detail,
    turns,
    view,
    busy: turns.some((turn) => turn.status === "streaming") || exam?.status === "loading" || exam?.status === "grading",
    exam,
    assessmentPractice,
    inspect,
    actionError,
    lockedReason,
    open,
    close,
    welcome,
    startStep,
    ask,
    stillConfused,
    advance,
    remediate,
    reportInteraction,
    practiceAssessmentQuestion,
    startExam,
    submitExam,
    retry,
  };
}

function lastStepId(lesson: SessionLesson): string {
  return lesson.stepIds[lesson.stepIds.length - 1] ?? lesson.examStepId;
}
