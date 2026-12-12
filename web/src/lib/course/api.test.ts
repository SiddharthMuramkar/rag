import { afterEach, describe, expect, it, vi } from "vitest";
import fixtures from "@/test/fixtures/course-api-responses.json";
import {
  CourseApiError,
  errorOfResponse,
  errorOfThrown,
  fetchCourseCatalog,
  fetchCourseHistory,
  fetchJourney,
  fetchLessonDetail,
  fetchProgress,
  resumeLessonTurn,
  saveProgress,
  setPreferences,
  streamCourseTurn,
  streamLessonTurn,
} from "./api";
import { SseTimeoutError } from "@/lib/a2ui/sse";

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

  it("explains a thrown fetch with calm learner copy outside dev mode", () => {
    const netErr = errorOfThrown(new TypeError("fetch failed"));
    expect(netErr.kind).toBe("provider_unavailable");
    expect(netErr.message).toBe("Connection interrupted. Reconnecting…");
    expect(netErr.message).not.toContain("uv run");
    expect(errorOfThrown(new SseTimeoutError(45_000))).toMatchObject({
      kind: "provider_unavailable",
      message: "Connection interrupted. Reconnecting…",
      retryable: true,
    });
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
    const state = { schema_version: 1, learner_id: "default", lessons: {}, last_lesson_id: null, unlock_all_mode: false };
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
    const state = { schema_version: 1, learner_id: "default", lessons: {}, last_lesson_id: null, unlock_all_mode: true };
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

  it("sends X-Turn-Id, X-Turn-Resumable, and X-Client-Platform on native host, and resumes via Last-Event-ID", async () => {
    const originalWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(globalThis, "window", {
      value: {
        webkit: { messageHandlers: { diversifiedBridge: { postMessage: vi.fn() } } },
      },
      configurable: true,
      writable: true,
    });

    try {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(sse([["done", {}]]))
        .mockResolvedValueOnce(
          new Response('id: t-9:2\nevent: done\ndata: {}\n\n', {
            status: 200,
            headers: { "content-type": "text/event-stream" },
          }),
        );

      const streamed: unknown[] = [];
      for await (const frame of streamLessonTurn(
        "acc-01-financial-statements-overview",
        { action: "welcome_lesson" },
        undefined,
        "user-1",
        { turnId: "t-9" },
      )) {
        streamed.push(frame);
      }
      expect(streamed.length).toBeGreaterThan(0);
      const turnHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(turnHeaders.get("X-Turn-Id")).toBe("t-9");
      expect(turnHeaders.get("X-Turn-Resumable")).toBe("1");
      expect(turnHeaders.get("X-Client-Platform")).toBe("ios-native");
      expect(turnHeaders.get("x-progress-owner")).toBe("user-1");

      const resumed = [];
      for await (const frame of resumeLessonTurn("t-9", "t-9:1", undefined, "user-1")) {
        resumed.push(frame);
      }
      expect(resumed).toEqual([{ event: "done", data: {}, id: "t-9:2" }]);
      expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/rag/api/course/turns/t-9/events");
      const resumeHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
      expect(resumeHeaders.get("Last-Event-ID")).toBe("t-9:1");
      expect(resumeHeaders.get("X-Client-Platform")).toBe("ios-native");
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  });

  it("throws 404 CourseApiError when resuming an expired turn", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ detail: "Turn not found." }, 404));
    const gen = resumeLessonTurn("missing-turn", "missing-turn:1");
    await expect(gen.next()).rejects.toMatchObject({ status: 404 });
  });

  it("passes keepalive: true when saving progress on unload", async () => {
    const state = { schema_version: 1, learner_id: "u1", lessons: {}, last_lesson_id: null, unlock_all_mode: false };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ persisted: true, state }));
    await saveProgress(state, undefined, { keepalive: true });
    expect(fetchMock.mock.calls[0]?.[1]?.keepalive).toBe(true);
  });

  it("fetches course history, catalog, and learner progress", async () => {
    const state = { schema_version: 1, learner_id: "u1", lessons: {}, last_lesson_id: null, unlock_all_mode: false };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        json({
          lessons: [],
          attempts: [],
          next_offset: null,
        }),
      )
      .mockResolvedValueOnce(json(fixtures.catalog))
      .mockResolvedValueOnce(json({ persisted: true, state }));

    const history = await fetchCourseHistory("u1", 0);
    expect(history.next_offset).toBeNull();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/rag/api/course/history?limit=20&offset=0");
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("x-progress-owner")).toBe("u1");

    const catalog = await fetchCourseCatalog();
    expect(catalog.courses.length).toBeGreaterThan(0);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/rag/api/course/catalog");

    const progress = await fetchProgress("u1");
    expect(progress.state.learner_id).toBe("u1");
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/rag/api/course/progress?learner_id=u1");
  });
});
