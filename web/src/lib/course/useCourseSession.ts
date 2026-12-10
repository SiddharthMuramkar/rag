"use client";

// One lesson's session in the flow-state studio (SPEC 7.1): tutor turns over POST /api/course/turn/stream, the
// widget-to-tutor action bridge, and the mastery test (generate, grade). The learner state goes out as
// session_state on every request and comes back in each lesson_state frame and grade response; `store` keeps it.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProcessableMessagePayload } from "@a2ui/web_core";
import { postActionEnvelope } from "@/lib/a2ui/actions";
import { createRagProcessor, type RagProcessor } from "@/lib/a2ui/catalog";
import {
  A2uiEventSchema,
  COURSE_ACTION_NAMES,
  CourseAnswerEventSchema,
  ErrorEventSchema,
  LessonStateEventSchema,
  PhaseEventSchema,
  SourcesEventSchema,
  type ActionEnvelope,
  type AssessmentAnswer,
  type CourseAction,
  type CourseTurnRequest,
  type CourseWidgetInteraction,
  type ErrorEvent,
  type LessonDetailResponse,
  type LessonView,
  type TurnAction,
} from "@/lib/a2ui/schemas";
import {
  errorOfThrown,
  fetchLessonDetail,
  generateAssessment,
  gradeAssessment,
  streamCourseTurn,
} from "./api";
import type { CourseTurn, ExamSession, LearnerStateStore } from "./types";

const HISTORY_LIMIT = 6;
const COURSE_ACTIONS: ReadonlySet<string> = new Set(COURSE_ACTION_NAMES);

/** What the studio knows of the lesson before the server answers: its id, course, steps and exam step. */
export type SessionLesson = {
  id: string;
  courseSlug: string;
  title: string;
  stepIds: readonly string[];
  stepTitles: Readonly<Record<string, string>>;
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
  inspect: { chunkId: string; nonce: number } | null;
  /** The error of the last failed action-bridge call, until the next one succeeds. */
  actionError: ErrorEvent | null;
  open(lesson: SessionLesson): void;
  close(): void;
  startStep(stepId?: string): void;
  ask(message: string): void;
  advance(options?: { thenStartExam?: boolean }): void;
  remediate(stepId: string): void;
  reportInteraction(stepId: string, interaction: CourseWidgetInteraction): void;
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

/** The label a turn shows in the thread: the question, the step it opens, or what the learner tried. */
export function turnLabel(
  lesson: SessionLesson,
  kind: TurnAction,
  stepId: string,
  extra: { message?: string; summary?: string } = {},
): string {
  const index = lesson.stepIds.indexOf(stepId);
  const title = lesson.stepTitles[stepId] ?? stepId;
  const position = `Step ${index + 1} of ${lesson.stepIds.length}: ${title}`;
  switch (kind) {
    case "user_message":
      return extra.message ?? "";
    case "widget_interaction":
      return extra.summary ?? "Widget experiment";
    case "advance_step": {
      const next = lesson.stepIds[index + 1];
      return next ? `Step ${index + 2} of ${lesson.stepIds.length}: ${lesson.stepTitles[next] ?? next}` : "Mastery Test";
    }
    case "remediate":
      return `Review ${position}`;
    default:
      return position;
  }
}

export type UseCourseSessionOptions = {
  store: LearnerStateStore;
  /** Called with the next lesson after a passed test, and when the learner continues to it. */
  onLessonMastered?: (lessonId: string, nextLessonId: string | null) => void;
};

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
  const [inspect, setInspect] = useState<CourseSession["inspect"]>(null);
  const [actionError, setActionError] = useState<ErrorEvent | null>(null);
  const controllersRef = useRef(new Map<string, AbortController>());
  const storeRef = useRef(store);
  const masteredRef = useRef(onLessonMastered);
  // The session's own entry points, for the action bridge (created before them).
  const bridgeRef = useRef<{
    run(kind: TurnAction, stepId: string, extra?: { message?: string; interaction?: CourseWidgetInteraction }): void;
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
    (envelope: ActionEnvelope) => {
      const { name, context } = envelope.action;
      if (name === "inspect_chunk") {
        const chunkId = context.chunkId;
        if (typeof chunkId === "string") {
          setInspect((previous) => ({ chunkId, nonce: (previous?.nonce ?? 0) + 1 }));
        }
        return;
      }
      const { signal, done } = track(newId());
      postActionEnvelope(envelope, signal)
        .then((response) => {
          if (signal.aborted) return;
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
          if (!signal.aborted) setActionError(errorOfThrown(error));
        })
        .finally(done);
    },
    [dispatchCourseAction, track],
  );

  const runTurn = useCallback(
    async (turnId: string, processor: RagProcessor, body: CourseTurnRequest, signal: AbortSignal) => {
      const patch = (changes: Partial<CourseTurn>) => {
        if (!signal.aborted) patchTurn(turnId, changes);
      };
      const statusOf = () => turnsRef.current.find((turn) => turn.id === turnId)?.status;
      try {
        for await (const event of streamCourseTurn(body, signal)) {
          if (signal.aborted) return;
          switch (event.event) {
            case "phase": {
              const parsed = PhaseEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              patch({ phase: parsed.data.phase });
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
              const focus =
                body.action === "advance_step" &&
                lessonView.active_step_id &&
                current?.stepIds.includes(lessonView.active_step_id)
                  ? lessonView.active_step_id
                  : body.step_id;
              patch({ lessonState: parsed.data, focusStepId: focus });
              break;
            }
            case "answer": {
              const parsed = CourseAnswerEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              patch({ answer: parsed.data, courseAnswer: parsed.data });
              break;
            }
            case "sources": {
              const parsed = SourcesEventSchema.safeParse(event.data);
              if (!parsed.success) return patch({ status: "error", error: invalidEvent(event.event) });
              patch({ sources: parsed.data });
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
                  error: { kind: "internal", message: "A widget update could not be applied.", retryable: false },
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
        patch({ status: "error", error: errorOfThrown(error) });
      }
    },
    [patchTurn],
  );

  const run = useCallback(
    (
      kind: TurnAction,
      stepId: string,
      extra: { message?: string; interaction?: CourseWidgetInteraction; then?: () => void } = {},
    ) => {
      const current = lessonRef.current;
      if (!current) return;
      const message = kind === "user_message" ? (extra.message ?? "").trim() : undefined;
      if (kind === "user_message" && !message) return;
      const id = newId();
      const processor = createRagProcessor(handleAction);
      const history = turnsRef.current
        .flatMap((turn) =>
          turn.status === "done" && turn.answer ? [{ question: turn.question, answer: turn.answer.text }] : [],
        )
        .slice(-HISTORY_LIMIT);
      const body: CourseTurnRequest = {
        lesson_id: current.id,
        step_id: stepId,
        action: kind,
        ...(message ? { message } : {}),
        ...(extra.interaction ? { widget_interaction: extra.interaction } : {}),
        session_state: storeRef.current.get(),
        history,
        session_filters: { module: current.courseSlug },
      };
      const turn: CourseTurn = {
        id,
        question: turnLabel(current, kind, stepId, { message, summary: extra.interaction?.summary }),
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
      };
      commitTurns([...turnsRef.current, turn]);
      const { signal, done } = track(id);
      void runTurn(id, processor, body, signal).finally(() => {
        done();
        if (!signal.aborted && turnsRef.current.find((item) => item.id === id)?.status === "done") extra.then?.();
      });
    },
    [commitTurns, handleAction, runTurn, track],
  );

  const startExam = useCallback(() => {
    const current = lessonRef.current;
    if (!current) return;
    const loading: ExamSession = {
      id: newId(),
      status: "loading",
      assessment: null,
      processor: null,
      result: null,
      nextLessonId: null,
      error: null,
    };
    setExam(loading);
    const { signal, done } = track(loading.id);
    generateAssessment({ lesson_id: current.id, session_state: storeRef.current.get() }, signal)
      .then((response) => {
        if (signal.aborted) return;
        const processor = createRagProcessor(handleAction);
        processor.processMessages(response.surface_messages as ProcessableMessagePayload);
        setExam({ ...loading, status: "ready", assessment: response.assessment, processor });
      })
      .catch((error: unknown) => {
        if (!signal.aborted) setExam({ ...loading, status: "error", error: errorOfThrown(error) });
      })
      .finally(done);
  }, [handleAction, setExam, track]);

  const submitExam = useCallback(
    (assessmentId: string, answers: AssessmentAnswer[]) => {
      const current = lessonRef.current;
      const session = examRef.current;
      if (!current || !session || session.assessment?.assessment_id !== assessmentId) return;
      if (session.status === "grading" || session.status === "graded") return;
      setExam({ ...session, status: "grading", error: null });
      const { signal, done } = track(newId());
      gradeAssessment(
        {
          lesson_id: current.id,
          assessment_id: assessmentId,
          answers,
          session_state: storeRef.current.get(),
        },
        signal,
      )
        .then((response) => {
          if (signal.aborted) return;
          storeRef.current.set(response.updated_state);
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
    commitTurns([]);
    viewRef.current = null;
    setView(null);
    setExam(null);
    setDetail(null);
    setActionError(null);
  }, [abortAll, commitTurns, setExam]);

  const open = useCallback(
    (next: SessionLesson) => {
      if (lessonRef.current?.id === next.id) return;
      reset();
      lessonRef.current = next;
      setLesson(next);
      // The blueprint adds the corpus and post-class coverage; the studio works without it.
      const { signal, done } = track(newId());
      fetchLessonDetail(next.id, signal)
        .then((response) => {
          if (!signal.aborted && lessonRef.current?.id === next.id) setDetail(response);
        })
        .catch(() => undefined)
        .finally(done);
    },
    [reset, track],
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

  const startStep = useCallback(
    (stepId?: string) => {
      const current = lessonRef.current;
      if (!current) return;
      const target = stepId ?? activeStepOf() ?? current.stepIds[0];
      if (target) run("start_step", target);
    },
    [activeStepOf, run],
  );

  const ask = useCallback(
    (message: string) => {
      const current = lessonRef.current;
      if (!current) return;
      const saved = storeRef.current.get().lessons[current.id];
      const first = current.stepIds[0];
      if ((!saved || saved.status === "not_started") && !viewRef.current && first) {
        // A question before the lesson starts opens step 1 first: every step is locked until then.
        run("start_step", first, { then: () => run("user_message", first, { message }) });
        return;
      }
      const stepId = activeStepOf() ?? lastStepId(current);
      run("user_message", stepId, { message });
    },
    [activeStepOf, run],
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
      else if (turn.kind === "widget_interaction") return;
      else run(turn.kind, turn.stepId);
    },
    [run],
  );

  // Abort every request when the studio unmounts.
  useEffect(() => abortAll, [abortAll]);

  return {
    lesson,
    detail,
    turns,
    view,
    busy: turns.some((turn) => turn.status === "streaming") || exam?.status === "loading" || exam?.status === "grading",
    exam,
    inspect,
    actionError,
    open,
    close,
    startStep,
    ask,
    advance,
    remediate,
    reportInteraction,
    startExam,
    submitExam,
    retry,
  };
}

function lastStepId(lesson: SessionLesson): string {
  return lesson.stepIds[lesson.stepIds.length - 1] ?? lesson.examStepId;
}
