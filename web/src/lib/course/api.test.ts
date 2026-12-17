import { afterEach, describe, expect, it, vi } from "vitest";
import fixtures from "@/test/fixtures/course-api-responses.json";
import {
  CourseApiError,
  errorOfResponse,
  errorOfThrown,
  fetchJourney,
  fetchLessonDetail,
  saveProgress,
  setPreferences,
  streamCourseTurn,
  streamLessonTurn,
} from "./api";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("course API errors", () => {
  it("turns a failed response into the ErrorEvent the studio shows", async () => {
    expect(await errorOfResponse(json({ detail: "Finish every step first." }, 409))).toEqual({
      kind: "ask_error",
      message: "Finish every step first.",
      retryable: false,
    });
    expect(await errorOfResponse(json({ message: "Provider down" }, 503))).toMatchObject({
      kind: "provider_unavailable",
      retryable: true,
    });
    expect(await errorOfResponse(new Response("oops", { status: 500 }))).toEqual({
      kind: "internal",
      message: "The request failed (500).",
      retryable: true,
    });
  });

  it("explains a thrown fetch", () => {
    expect(errorOfThrown(new TypeError("fetch failed")).kind).toBe("provider_unavailable");
    expect(errorOfThrown(new Error("boom"))).toMatchObject({ kind: "internal", message: "boom" });
    expect(errorOfThrown("?")).toMatchObject({ kind: "internal", message: "Unexpected error." });
    const event = { kind: "ask_error" as const, message: "No such lesson", retryable: false };
    expect(errorOfThrown(new CourseApiError(event, 404))).toBe(event);
  });
});

describe("course API requests", () => {
  afterEach(() => vi.restoreAllMocks());

  it("rejects a response that does not match the DTO", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ lesson: "not a lesson" }));
    await expect(fetchLessonDetail("val-01-intrinsic-value-narrative-numbers")).rejects.toMatchObject({
      event: { kind: "internal", message: "The course backend sent a malformed response." },
    });
  });

  it("posts progress with the learner id the course API expects", async () => {
    const state = {
      schema_version: 1,
      learner_id: "default",
      lessons: {},
      last_lesson_id: null,
      unlock_all_mode: false,
      world_context: "",
      weak_concepts: {},
      active_detour: null,
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ persisted: true, state }));
    await expect(saveProgress(state)).resolves.toEqual({ persisted: true, state });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/rag/api/course/progress");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ learner_id: "default", state });
  });

  it("reads the learner's journey and whether the server keeps progress", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(fixtures.journey_get));
    const response = await fetchJourney();
    expect(response.persisted).toBe(fixtures.journey_get.persisted);
    expect(response.journey.total_courses).toBe(7);
    expect(response.journey.courses[0]).toMatchObject({ code: "ACC-101", unlocked: true });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/rag/api/course/journey");
    expect(init?.method).toBe("GET");
  });

  it("posts Unlock All with this browser's state and reads back the journey that follows", async () => {
    const state = {
      schema_version: 1,
      learner_id: "default",
      lessons: {},
      last_lesson_id: null,
      unlock_all_mode: true,
      world_context: "",
      weak_concepts: {},
      active_detour: null,
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(fixtures.preferences_post));
    const response = await setPreferences({ unlock_all_mode: true, session_state: state });
    expect(response.state.unlock_all_mode).toBe(true);
    expect(response.journey.unlock_all_mode).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/rag/api/course/preferences");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ unlock_all_mode: true, session_state: state });
  });
});

describe("course turn streams", () => {
  afterEach(() => vi.restoreAllMocks());

  function sse(frames: Array<[string, unknown]>): Response {
    const text = frames.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");
    return new Response(text, { status: 200, headers: { "content-type": "text/event-stream" } });
  }

  it("streams a lesson's welcome from the lesson turn endpoint, with no step id", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      sse([
        ["answer_delta", { delta: "Welcome" }],
        ["answer_delta", { delta: " aboard." }],
        ["done", {}],
      ]),
    );
    const frames = [];
    for await (const frame of streamLessonTurn("acc-01-financial-statements-overview", { action: "welcome_lesson" })) {
      frames.push(frame);
    }
    expect(frames.map((frame) => frame.event)).toEqual(["answer_delta", "answer_delta", "done"]);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/rag/api/course/lessons/acc-01-financial-statements-overview/turn");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("accept")).toBe("text/event-stream");
    expect(JSON.parse(String(init?.body))).toEqual({ action: "welcome_lesson" });
  });

  it("refuses a locked lesson's welcome with the server's reason", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ detail: "lesson acc-02-income-statement is locked. Pass the lesson before it." }, 409),
    );
    const stream = streamLessonTurn("acc-02-income-statement", { action: "welcome_lesson" });
    await expect(stream.next()).rejects.toMatchObject({
      status: 409,
      event: { kind: "ask_error", retryable: false, message: expect.stringContaining("is locked") },
    });
  });

  it("still streams a step turn from /turn/stream", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(sse([["done", {}]]));
    const body = { lesson_id: "acc-01-financial-statements-overview", step_id: "acc-01-financial-statements-overview--s1", action: "start_step" as const };
    const frames = [];
    for await (const frame of streamCourseTurn(body)) frames.push(frame);
    expect(frames).toHaveLength(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/rag/api/course/turn/stream");
  });
});
