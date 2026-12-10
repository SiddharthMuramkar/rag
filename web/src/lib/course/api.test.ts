import { afterEach, describe, expect, it, vi } from "vitest";
import { CourseApiError, errorOfResponse, errorOfThrown, fetchLessonDetail, saveProgress } from "./api";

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
    const state = { schema_version: 1, learner_id: "default", lessons: {}, last_lesson_id: null, unlock_all_mode: false };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ persisted: true, state }));
    await expect(saveProgress(state)).resolves.toEqual({ persisted: true, state });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/rag/api/course/progress");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ learner_id: "default", state });
  });
});
