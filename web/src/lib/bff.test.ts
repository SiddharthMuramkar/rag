import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERRORS } from "@/copy/strings";
import {
  BffError,
  bffDelete,
  bffErrorMessage,
  bffGet,
  bffPatch,
  bffPost,
  bffPostStream,
  bffPut,
  bffUrl,
  classifyStatus,
  isBffError,
  LONGEST_PAUSE_MS,
  PATIENCE_MS,
} from "./bff";
import { putAway, readSignIn, signedIn } from "./signIn";

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function lastCall(): { url: string; init: RequestInit; headers: Headers } {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? [];
  const requestInit = (init ?? {}) as RequestInit;
  return { url: String(url), init: requestInit, headers: new Headers(requestInit.headers) };
}

/** A connection that has gone quiet: no answer and no error, until whoever asked lets go. */
const neverAnswers: typeof fetch = (_url, init) =>
  new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("let go", "AbortError"))));

async function caught(promise: Promise<unknown>): Promise<BffError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BffError);
    return error as BffError;
  }
  throw new Error("expected the request to fail");
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("bffUrl", () => {
  it("prefixes backend paths", () => {
    expect(bffUrl("/api/curriculum")).toBe("/api/bff/api/curriculum");
    expect(bffUrl("/api/mastery?x=1")).toBe("/api/bff/api/mastery?x=1");
  });

  it("rejects relative, protocol-relative and already-prefixed paths", () => {
    expect(() => bffUrl("api/curriculum")).toThrow(TypeError);
    expect(() => bffUrl("//evil.example/x")).toThrow(TypeError);
    expect(() => bffUrl("/api/bff/api/curriculum")).toThrow(TypeError);
    expect(() => bffUrl("/api/bff")).toThrow(TypeError);
  });
});

describe("successful requests", () => {
  it("GETs JSON with no body, no-store cache and same-origin credentials", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { unlock_all: true }));
    await expect(bffGet<{ unlock_all: boolean }>("/api/curriculum")).resolves.toEqual({
      unlock_all: true,
    });
    const { url, init, headers } = lastCall();
    expect(url).toBe("/api/bff/api/curriculum");
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.cache).toBe("no-store");
    expect(init.credentials).toBe("same-origin");
    expect(headers.get("accept")).toBe("application/json");
    expect(headers.has("content-type")).toBe(false);
  });

  it("PUTs a JSON body with a JSON content type", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { unlock_all: false }));
    await bffPut("/api/curriculum/preferences", { unlock_all: false });
    const { init, headers } = lastCall();
    expect(init.method).toBe("PUT");
    expect(init.body).toBe('{"unlock_all":false}');
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("POSTs without a body when none is given", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    await bffPost("/api/assessment/abc/discard");
    const { init, headers } = lastCall();
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    expect(headers.has("content-type")).toBe(false);
  });

  it("PATCHes a JSON body and accepts either an AbortSignal or BffInit", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { title: "Updated" }));
    const controller = new AbortController();
    await expect(
      bffPatch<{ title: string }>("/api/saved-widgets/sw.1", { title: "Updated" }, controller.signal),
    ).resolves.toEqual({ title: "Updated" });
    const { url, init, headers } = lastCall();
    expect(url).toBe("/api/bff/api/saved-widgets/sw.1");
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe('{"title":"Updated"}');
    expect(headers.get("content-type")).toBe("application/json");

    fetchMock.mockImplementationOnce(neverAnswers);
    const abortCtrl = new AbortController();
    const pending = bffPatch("/api/saved-widgets/sw.1", { note: "hi" }, abortCtrl.signal);
    expect(lastCall().init.signal?.aborted).toBe(false);
    abortCtrl.abort();
    expect(lastCall().init.signal?.aborted).toBe(true);
    await expect(pending).rejects.toHaveProperty("name", "AbortError");
  });

  it("DELETEs without a body and accepts either an AbortSignal or BffInit", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { deleted: true }));
    await expect(bffDelete<{ deleted: boolean }>("/api/saved-widgets/sw.1")).resolves.toEqual({
      deleted: true,
    });
    const { url, init, headers } = lastCall();
    expect(url).toBe("/api/bff/api/saved-widgets/sw.1");
    expect(init.method).toBe("DELETE");
    expect(init.body).toBeUndefined();
    expect(headers.has("content-type")).toBe(false);

    fetchMock.mockImplementationOnce(neverAnswers);
    const abortCtrl = new AbortController();
    const pending = bffDelete("/api/saved-widgets/sw.1", abortCtrl.signal);
    expect(lastCall().init.signal?.aborted).toBe(false);
    abortCtrl.abort();
    expect(lastCall().init.signal?.aborted).toBe(true);
    await expect(pending).rejects.toHaveProperty("name", "AbortError");
  });

  it("passes the abort signal and caller headers through", async () => {
    fetchMock.mockImplementation(neverAnswers);
    const controller = new AbortController();
    const asked = bffPost(
      "/api/lesson/x/turn",
      { kind: "message" },
      { signal: controller.signal, headers: { accept: "text/plain", "content-type": "application/x" } },
    );
    const { init, headers } = lastCall();
    expect(init.signal?.aborted).toBe(false);
    controller.abort();
    expect(init.signal?.aborted).toBe(true);
    await expect(asked).rejects.toHaveProperty("name", "AbortError");
    expect(headers.get("accept")).toBe("text/plain");
    expect(headers.get("content-type")).toBe("application/x");
  });

  it("returns undefined for 204 and for empty or null bodies", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(bffPost("/api/a")).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(new Response("", { status: 200 }));
    await expect(bffGet("/api/a")).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, null));
    await expect(bffGet("/api/a")).resolves.toBeUndefined();
  });

  it("treats a non-JSON success body as a server error", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>oops</html>", { status: 200 }));
    const error = await caught(bffGet("/api/a"));
    expect(error.code).toBe("server");
    expect(error.message).toBe(ERRORS.generic);
    expect(error.detail).toBe("<html>oops</html>");
  });
});

describe("error mapping", () => {
  const cases: Array<[number, unknown, BffError["code"], string]> = [
    [401, { message: "Authentication required." }, "auth_required", ERRORS.signInRequired],
    [401, { detail: "Invalid learner identity signature." }, "auth_required", ERRORS.signInRequired],
    [
      403,
      { detail: { error: "session_locked", session_id: "s", missing_prerequisites: ["p"] } },
      "lesson_locked",
      ERRORS.lessonLocked,
    ],
    [403, { detail: "Maintainer only." }, "bad_request", ERRORS.generic],
    [404, { detail: "Unknown concept_id: 'x'" }, "not_found", ERRORS.notFound],
    [400, { detail: "bad" }, "bad_request", ERRORS.generic],
    [409, { detail: "already submitted" }, "bad_request", ERRORS.generic],
    [422, { detail: [{ loc: ["body"], msg: "field required" }] }, "bad_request", ERRORS.generic],
    [429, { detail: "slow down" }, "bad_request", ERRORS.generic],
    [500, { detail: "Internal Server Error" }, "server", ERRORS.generic],
    [
      502,
      { detail: { error: "model_execution_failed", call_id: "c1", message: "boom" } },
      "server",
      ERRORS.generic,
    ],
    [502, { message: ERRORS.unreachable }, "unreachable", ERRORS.unreachable],
    [503, { message: "Authentication is not configured." }, "server", ERRORS.generic],
    [504, { detail: "timeout" }, "unreachable", ERRORS.unreachable],
  ];

  it.each(cases)("maps %i %j to %s", async (status, body, code, message) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(status, body));
    const error = await caught(bffGet("/api/x"));
    expect(error.status).toBe(status);
    expect(error.code).toBe(code);
    expect(error.message).toBe(message);
    expect(error.name).toBe("BffError");
    const expectedDetail =
      typeof body === "object" && body !== null && "detail" in body
        ? (body as { detail: unknown }).detail
        : body;
    expect(error.detail).toEqual(expectedDetail);
  });

  it("keeps raw detail out of the message", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(403, { detail: { error: "session_locked", message: "Finish session.1_01 first" } }),
    );
    const error = await caught(bffPost("/api/lesson/session.1_02/start"));
    expect(error.message).toBe(ERRORS.lessonLocked);
    expect(error.message).not.toContain("session");
    expect(error.detail).toMatchObject({ error: "session_locked" });
  });

  it("keeps a non-JSON error body as text detail", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }));
    const error = await caught(bffPut("/api/x", { a: 1 }));
    expect(error.code).toBe("server");
    expect(error.detail).toBe("Bad Gateway");
  });

  it("maps an empty error body", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
    const error = await caught(bffGet("/api/x"));
    expect(error.code).toBe("not_found");
    expect(error.detail).toBeNull();
  });

  it("maps network failures to unreachable with status 0", async () => {
    const failure = new TypeError("Failed to fetch");
    fetchMock.mockRejectedValueOnce(failure);
    const error = await caught(bffGet("/api/x"));
    expect(error.code).toBe("unreachable");
    expect(error.status).toBe(0);
    expect(error.message).toBe(ERRORS.unreachable);
    expect(error.detail).toBe(failure);
  });

  it("rethrows aborts untouched", async () => {
    const abort = new DOMException("The operation was aborted.", "AbortError");
    fetchMock.mockRejectedValueOnce(abort);
    await expect(bffGet("/api/x")).rejects.toBe(abort);
  });

  it("classifies statuses directly", () => {
    expect(classifyStatus(403, { error: "session_locked" })).toBe("lesson_locked");
    expect(classifyStatus(403, null)).toBe("bad_request");
    expect(classifyStatus(502, "text")).toBe("server");
  });
});

describe("helpers", () => {
  it("recognises BffError and gives learner-safe copy for anything", () => {
    const error = new BffError("not_found", 404, "raw");
    expect(isBffError(error)).toBe(true);
    expect(isBffError(new Error("x"))).toBe(false);
    expect(bffErrorMessage(error)).toBe(ERRORS.notFound);
    expect(bffErrorMessage(new Error("stack trace with uvicorn"))).toBe(ERRORS.generic);
    expect(bffErrorMessage("nope")).toBe(ERRORS.generic);
  });
});

describe("bffPostStream", () => {
  it("parses incremental SSE frames across chunk boundaries", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: ack\ndata: {"ok":true}\n\nevent: delta\nda'));
        controller.enqueue(encoder.encode('ta: {"paragraphs":[{"text":"Hello"}]}\n\nevent: final\ndata: {"done":1}\n\n'));
        controller.close();
      },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } }),
    );
    const events: Array<[string, unknown]> = [];
    await bffPostStream("/api/lesson/s1/turn/stream", { action: "message", message: "hi" }, {
      onEvent: (name, data) => events.push([name, data]),
    });
    expect(events).toEqual([
      ["ack", { ok: true }],
      ["delta", { paragraphs: [{ text: "Hello" }] }],
      ["final", { done: 1 }],
    ]);
  });

  it("classifies non-ok SSE responses into BffError", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(403, { detail: { error: "session_locked" } }));
    const error = await caught(
      bffPostStream("/api/lesson/s1/turn/stream", { action: "continue" }, { onEvent: () => {} }),
    );
    expect(error.code).toBe("lesson_locked");
    expect(error.status).toBe(403);
  });
});

describe("a connection that goes quiet", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("asks once more without a word, and then says it can't be reached", async () => {
    fetchMock.mockImplementation(neverAnswers);
    const error = caught(bffPut("/api/a", { step: 2 }));
    await vi.advanceTimersByTimeAsync(PATIENCE_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lastCall().init.body).toBe('{"step":2}');
    await vi.advanceTimersByTimeAsync(PATIENCE_MS);
    expect((await error).code).toBe("unreachable");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives the second answer when only the first got lost", async () => {
    fetchMock.mockImplementationOnce(neverAnswers).mockResolvedValueOnce(jsonResponse(200, { ok: 1 }));
    const answer = bffGet("/api/a");
    await vi.advanceTimersByTimeAsync(PATIENCE_MS);
    await expect(answer).resolves.toEqual({ ok: 1 });
  });

  it("retries PATCH once when the first try gets lost", async () => {
    fetchMock.mockImplementationOnce(neverAnswers).mockResolvedValueOnce(jsonResponse(200, { title: "Saved" }));
    const answer = bffPatch<{ title: string }>("/api/saved-widgets/sw.1", { title: "Saved" });
    await vi.advanceTimersByTimeAsync(PATIENCE_MS);
    await expect(answer).resolves.toEqual({ title: "Saved" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lastCall().init.method).toBe("PATCH");
  });

  it("never retries DELETE when a connection goes quiet", async () => {
    fetchMock.mockImplementation(neverAnswers);
    const error = caught(bffDelete("/api/saved-widgets/sw.1"));
    await vi.advanceTimersByTimeAsync(PATIENCE_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    const err = await error;
    expect(err.code).toBe("unreachable");
    expect(err.status).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("waits for a reply as long as the tutor may think, and no longer", async () => {
    let write: (text: string) => void = () => {};
    fetchMock.mockImplementation(async (_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          write = (text) => c.enqueue(new TextEncoder().encode(text));
          init?.signal?.addEventListener("abort", () => c.error(new DOMException("let go", "AbortError")));
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    });
    const heard: string[] = [];
    const error = caught(bffPostStream("/api/a/ask", {}, { onEvent: (event) => heard.push(event) }));
    await vi.advanceTimersByTimeAsync(PATIENCE_MS - 1);
    write("event: ack\ndata: {}\n\n");
    await vi.advanceTimersByTimeAsync(LONGEST_PAUSE_MS - 1);
    write("event: delta\ndata: {}\n\n");
    await vi.advanceTimersByTimeAsync(LONGEST_PAUSE_MS - 1);
    expect(heard).toEqual(["ack", "delta"]);
    await vi.advanceTimersByTimeAsync(1);
    expect((await error).code).toBe("unreachable");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("a sign-in that has run out", () => {
  afterEach(() => signedIn());

  it("is noticed by whichever request finds out, and is over with the next one that works", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(401, { detail: "sign in" }));
    await caught(bffGet("/api/a"));
    expect(readSignIn()).toBe("out");
    putAway();
    await caught(bffPut("/api/a", {}));
    expect(readSignIn()).toBe("told");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await bffGet("/api/a");
    expect(readSignIn()).toBe("in");
  });
});
