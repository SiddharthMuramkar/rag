// Course API client (SPEC 5.2). Every call goes through the BFF (RAG_API_BASE) and validates the response
// with the Zod DTOs, so the studio never works on a shape the server did not promise.

import { z } from "zod";
import { RAG_API_BASE } from "@/lib/a2ui/actions";
import { parseSse, SseTimeoutError, type SseEvent } from "@/lib/a2ui/sse";
import { isNativeBridgeHost } from "@/lib/ios/bridge";
import {
  AssessmentGenerateResponseSchema,
  AssessmentGradeResponseSchema,
  CourseCatalogResponseSchema,
  JourneyResponseSchema,
  LessonDetailResponseSchema,
  PreferencesResponseSchema,
  ProgressResponseSchema,
  type AssessmentGenerateRequest,
  type AssessmentGenerateResponse,
  type AssessmentGradeRequest,
  type AssessmentGradeResponse,
  type CourseCatalogResponse,
  type CourseTurnRequest,
  type ErrorEvent,
  type JourneyResponse,
  type LearnerCourseState,
  type LessonDetailResponse,
  type LessonTurnRequest,
  type PreferencesRequest,
  type PreferencesResponse,
  type ProgressResponse,
} from "@/lib/a2ui/schemas";

export const COURSE_API_BASE = `${RAG_API_BASE}/course` as const;

/** A failed course API call, with the ErrorEvent the studio shows for it. */
export class CourseApiError extends Error {
  readonly event: ErrorEvent;
  readonly status: number | null;

  constructor(event: ErrorEvent, status: number | null = null) {
    super(event.message);
    this.name = "CourseApiError";
    this.event = event;
    this.status = status;
  }
}

/** The ErrorEvent for a non-2xx response: the server's `detail` or `message` when it sends one. */
export async function errorOfResponse(response: Response): Promise<ErrorEvent> {
  let message = `The request failed (${response.status}).`;
  try {
    const body: unknown = await response.json();
    if (body !== null && typeof body === "object") {
      const record = body as Record<string, unknown>;
      const text = typeof record.detail === "string" ? record.detail : record.message;
      if (typeof text === "string" && text.trim()) message = text;
    }
  } catch {
    // Keep the generic message when the body is not JSON.
  }
  if (response.status === 404 || response.status === 409 || response.status === 422) {
    return { kind: "ask_error", message, retryable: false };
  }
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return { kind: "provider_unavailable", message, retryable: true };
  }
  return { kind: "internal", message, retryable: true };
}

function clientPlatformHeaders(): Record<string, string> {
  return isNativeBridgeHost() ? { "X-Client-Platform": "ios-native" } : {};
}

function generateTurnId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `turn-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

/** The ErrorEvent for a fetch that threw (network down, aborted, bad body, watchdog timeout). */
export function errorOfThrown(error: unknown): ErrorEvent {
  if (error instanceof CourseApiError) return error.event;
  if (error instanceof SseTimeoutError) {
    return {
      kind: "provider_unavailable",
      message: "Connection interrupted. Reconnecting…",
      retryable: true,
    };
  }
  if (error instanceof TypeError) {
    const devMessage =
      "The course backend could not be reached. Check that `uv run ragbot serve` is running.";
    return {
      kind: "provider_unavailable",
      message:
        process.env.NODE_ENV === "development"
          ? devMessage
          : "Connection interrupted. Reconnecting…",
      retryable: true,
    };
  }
  return {
    kind: "internal",
    message: error instanceof Error ? error.message : "Unexpected error.",
    retryable: true,
  };
}

async function requestJson<T>(
  path: string,
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } },
  init: {
    method?: "GET" | "POST";
    body?: unknown;
    signal?: AbortSignal;
    owner?: string;
    keepalive?: boolean;
  } = {},
): Promise<T> {
  const response = await fetch(`${COURSE_API_BASE}${path}`, {
    method: init.method ?? "GET",
    headers: {
      accept: "application/json",
      ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      ...(init.owner === undefined ? {} : { "x-progress-owner": init.owner }),
      ...clientPlatformHeaders(),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
    ...(init.keepalive ? { keepalive: true } : {}),
  });
  if (!response.ok) {
    throw new CourseApiError(await errorOfResponse(response), response.status);
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    throw new CourseApiError(
      { kind: "internal", message: "The course backend sent a malformed response.", retryable: true },
      response.status,
    );
  }
  return parsed.data;
}

const CourseHistorySchema = z.object({
  lessons: z.array(z.object({
    lesson_id: z.string(),
    title: z.string(),
    started: z.boolean(),
    finished: z.boolean(),
    mastered: z.boolean(),
    attempts: z.number().int().nonnegative(),
    best_score: z.number(),
    last_score: z.number().nullable(),
  })),
  attempts: z.array(z.object({
    lesson_id: z.string(),
    title: z.string(),
    assessment_id: z.string(),
    submitted_at: z.string().datetime({ offset: true }),
    score: z.number().nullable(),
    max_score: z.number().nullable(),
    passed: z.boolean().nullable(),
  })),
  next_offset: z.number().int().nonnegative().nullable(),
});

export type CourseHistory = z.infer<typeof CourseHistorySchema>;
export const HISTORY_PAGE_SIZE = 20;

export function fetchCourseHistory(owner: string, offset: number, signal?: AbortSignal): Promise<CourseHistory> {
  return requestJson(`/history?limit=${HISTORY_PAGE_SIZE}&offset=${offset}`, CourseHistorySchema, { owner, signal });
}

/** GET /api/course/catalog: tracks, courses, lessons and step previews. */
export function fetchCourseCatalog(signal?: AbortSignal): Promise<CourseCatalogResponse> {
  return requestJson("/catalog", CourseCatalogResponseSchema, { signal });
}

/** GET /api/course/lessons/{lesson_id}: the lesson blueprint and its corpus and post-class coverage. */
export function fetchLessonDetail(lessonId: string, signal?: AbortSignal): Promise<LessonDetailResponse> {
  return requestJson(`/lessons/${encodeURIComponent(lessonId)}`, LessonDetailResponseSchema, { signal });
}

/** POST /api/course/assessment/generate: a fresh mastery test and its LessonAssessmentCard surface. */
export function generateAssessment(
  body: AssessmentGenerateRequest,
  signal?: AbortSignal,
  owner?: string,
): Promise<AssessmentGenerateResponse> {
  return requestJson("/assessment/generate", AssessmentGenerateResponseSchema, { method: "POST", body, signal, owner });
}

/** POST /api/course/assessment/grade: the graded attempt and the learner state after it. */
export function gradeAssessment(
  body: AssessmentGradeRequest,
  signal?: AbortSignal,
  owner?: string,
): Promise<AssessmentGradeResponse> {
  return requestJson("/assessment/grade", AssessmentGradeResponseSchema, { method: "POST", body, signal, owner });
}

/** GET /api/course/progress: the stored state (`persisted`), or a fresh one when the server keeps none. */
export function fetchProgress(learnerId = "default", signal?: AbortSignal): Promise<ProgressResponse> {
  return requestJson(`/progress?learner_id=${encodeURIComponent(learnerId)}`, ProgressResponseSchema, { signal });
}

/** POST /api/course/progress: store the state when the server has a store (`persisted`). */
export function saveProgress(
  state: LearnerCourseState,
  signal?: AbortSignal,
  options?: { keepalive?: boolean },
): Promise<ProgressResponse> {
  return requestJson("/progress", ProgressResponseSchema, {
    method: "POST",
    body: { learner_id: state.learner_id, state },
    signal,
    keepalive: options?.keepalive,
  });
}

/**
 * GET /api/course/journey (v2 SPEC 7.1): the learner's journey through the 7 courses, the state it was worked out
 * from, and whether the server keeps progress (`persisted`). The BFF names the learner.
 */
export function fetchJourney(signal?: AbortSignal, owner?: string): Promise<JourneyResponse> {
  return requestJson("/journey", JourneyResponseSchema, { signal, owner });
}

/**
 * POST /api/course/preferences (v2 SPEC 7.1): Unlock All on or off. With a `session_state` the server sets it on
 * that state (this browser's copy), else on the stored one; it answers the state and its journey.
 */
export function setPreferences(
  body: PreferencesRequest,
  signal?: AbortSignal,
  owner?: string,
): Promise<PreferencesResponse> {
  return requestJson("/preferences", PreferencesResponseSchema, { method: "POST", body, signal, owner });
}

export type StreamLessonTurnOptions = {
  turnId?: string;
  resumable?: boolean;
};

async function* streamTurn(
  path: string,
  body: unknown,
  signal?: AbortSignal,
  owner?: string,
  options?: StreamLessonTurnOptions,
): AsyncGenerator<SseEvent> {
  const response = await fetch(`${COURSE_API_BASE}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "text/event-stream",
      ...(owner === undefined ? {} : { "x-progress-owner": owner }),
      ...(options?.turnId ? { "X-Turn-Id": options.turnId } : {}),
      ...(options?.resumable ? { "X-Turn-Resumable": "1" } : {}),
      ...clientPlatformHeaders(),
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) {
    throw new CourseApiError(await errorOfResponse(response), response.status);
  }
  yield* parseSse(response.body);
}

/**
 * POST /api/course/turn/stream: yields the SSE frames of one tutor turn (phase, answer_delta, lesson_state, answer,
 * sources, a2ui, adaptive_widget, error, done). Throws CourseApiError on a non-2xx response.
 */
export function streamCourseTurn(body: CourseTurnRequest, signal?: AbortSignal): AsyncGenerator<SseEvent> {
  return streamTurn("/turn/stream", body, signal);
}

/**
 * POST /api/course/lessons/{lesson_id}/turn (v2 SPEC 7.1): the same frames as streamCourseTurn, for the learner
 * the BFF names; the server saves the state the turn reaches when it keeps progress. A welcome_lesson needs no
 * step_id, and is refused (409, with the reason) for a lesson the journey keeps locked.
 */
export function streamLessonTurn(
  lessonId: string,
  body: LessonTurnRequest,
  signal?: AbortSignal,
  owner?: string,
  options?: StreamLessonTurnOptions,
): AsyncGenerator<SseEvent> {
  const turnId = options?.turnId ?? generateTurnId();
  const resumable = options?.resumable ?? true;
  return streamTurn(`/lessons/${encodeURIComponent(lessonId)}/turn`, body, signal, owner, {
    turnId,
    resumable,
  });
}

/**
 * GET /api/course/turns/{turn_id}/events: replays/resumes an in-flight or recently completed resumable lesson turn
 * from `lastEventId` via `Last-Event-ID`. Throws `CourseApiError` (status 404) when the turn is no longer available.
 */
export async function* resumeLessonTurn(
  turnId: string,
  lastEventId?: string | null,
  signal?: AbortSignal,
  owner?: string,
): AsyncGenerator<SseEvent> {
  const response = await fetch(`${COURSE_API_BASE}/turns/${encodeURIComponent(turnId)}/events`, {
    method: "GET",
    headers: {
      accept: "text/event-stream",
      ...(lastEventId ? { "Last-Event-ID": lastEventId } : {}),
      ...(owner === undefined ? {} : { "x-progress-owner": owner }),
      ...clientPlatformHeaders(),
    },
    signal,
  });
  if (!response.ok || !response.body) {
    throw new CourseApiError(await errorOfResponse(response), response.status);
  }
  yield* parseSse(response.body);
}
