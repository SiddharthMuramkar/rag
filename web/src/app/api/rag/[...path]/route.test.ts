// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { withAuthMock, getUserMock, verifyBearerMock, afterMock } = vi.hoisted(() => ({
  withAuthMock: vi.fn(),
  getUserMock: vi.fn(),
  verifyBearerMock: vi.fn(),
  afterMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
  getWorkOS: () => ({ userManagement: { getUser: getUserMock } }),
}));

vi.mock("@/lib/auth/bearer", () => ({
  verifyWorkosBearerToken: verifyBearerMock,
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: afterMock,
  };
});

import { GET, maxDuration, POST } from "@/app/api/rag/[...path]/route";

const BACKEND = "http://backend.test:9000";
// An identity header a browser might forge; the BFF must never forward it.
const FORGED_IDENTITY = { "x-learner-id": "someone-else", "x-learner-sig": "0".repeat(64) };
// HMAC-SHA256("bff-test-secret", "user_01HBFFTEST"), hex: tests/test_progress_store.py pins the same vector for
// ragbot.server.learner_signature, so the BFF and FastAPI are held to one signature.
const SIGNED_USER = "user_01HBFFTEST";
const SIGNED_USER_SIG = "5fd5b1ca0e3c6cbb97f2ed396f9866a5c86e1566121dee94c54897b1682aaf81";

function context(path: string[]) {
  return { params: Promise.resolve({ path }) };
}

function mockFetch(
  respond: (url: string, init: RequestInit) => Response | Promise<Response>,
) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) =>
      respond(String(input), init ?? {}),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.stubEnv("RAGBOT_API_URL", `${BACKEND}/`);
  vi.stubEnv("RAGBOT_OFFLINE", "1");
  withAuthMock.mockReset();
  getUserMock.mockReset();
  verifyBearerMock.mockReset();
  verifyBearerMock.mockResolvedValue(null);
  afterMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("BFF route", () => {
  it("forwards GET to the backend with the joined path and search string", async () => {
    const fetchMock = mockFetch(
      () =>
        new Response(JSON.stringify({ modules: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/rag/api/corpus/facets?x=1&y=two", {
        headers: {
          cookie: "session=secret",
          authorization: "Bearer token",
          accept: "application/json",
          "x-other": "dropped",
        },
      }),
      context(["api", "corpus", "facets"]),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BACKEND}/api/corpus/facets?x=1&y=two`);
    expect(init.method).toBe("GET");
    const sent = new Headers(init.headers);
    expect(sent.get("accept")).toBe("application/json");
    expect(sent.get("cookie")).toBeNull();
    expect(sent.get("authorization")).toBeNull();
    expect(sent.get("x-other")).toBeNull();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    await expect(response.json()).resolves.toEqual({ modules: [] });
  });

  it("relays a text/event-stream body with the streaming headers", async () => {
    const encoder = new TextEncoder();
    const upstreamBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("event: phase\ndata: {}\n\n"));
        controller.close();
      },
    });
    mockFetch(
      () =>
        new Response(upstreamBody, {
          status: 200,
          headers: { "content-type": "text/event-stream; charset=utf-8" },
        }),
    );

    const response = await POST(
      new Request("http://localhost:3000/api/rag/api/chat/stream", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({ question: "What is WACC?", history: [] }),
      }),
      context(["api", "chat", "stream"]),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(response.headers.get("connection")).toBe("keep-alive");
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    expect(await response.text()).toBe("event: phase\ndata: {}\n\n");
  });

  it("forwards the POST body as text and the content-type", async () => {
    const fetchMock = mockFetch(
      () =>
        new Response('{"messages":[]}', {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    const payload = JSON.stringify({ version: "1.0", action: { name: "inspect_chunk" } });

    await POST(
      new Request("http://localhost:3000/api/rag/api/a2ui/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: payload,
      }),
      context(["api", "a2ui", "action"]),
    );

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BACKEND}/api/a2ui/action`);
    expect(init.method).toBe("POST");
    expect(init.body).toBe(payload);
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
  });

  it("relays image/png bytes with a one-day cache", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    mockFetch(
      () =>
        new Response(bytes, {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/rag/api/assets/03-X/a.png"),
      context(["api", "assets", "03-X", "a.png"]),
    );

    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it("passes upstream status and content-type through for other responses", async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ detail: "missing" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/rag/api/assets/nope.png"),
      context(["api", "assets", "nope.png"]),
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBe("application/json");
    await expect(response.json()).resolves.toEqual({ detail: "missing" });
  });

  it("returns 502 JSON with a start hint when the backend is unreachable", async () => {
    mockFetch(() => {
      throw new TypeError("fetch failed");
    });

    const response = await GET(
      new Request("http://localhost:3000/api/rag/api/health"),
      context(["api", "health"]),
    );

    expect(response.status).toBe(502);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toEqual({
      message:
        "The RAG backend is not reachable. Start it with: uv run ragbot serve",
    });
  });

  it("rejects dot segments instead of forwarding them", async () => {
    const fetchMock = mockFetch(() => new Response("unused"));

    const response = await GET(
      new Request("http://localhost:3000/api/rag/x"),
      context(["..", "health"]),
    );

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the default backend URL when RAGBOT_API_URL is unset", async () => {
    vi.stubEnv("RAGBOT_API_URL", "");
    const fetchMock = mockFetch(() => new Response("ok", { status: 200 }));

    await GET(
      new Request("http://localhost:3000/api/rag/api/health"),
      context(["api", "health"]),
    );

    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/api/health");
  });
});

describe("BFF route auth enforcement", () => {
  const VALID_PASSWORD = "c".repeat(32);

  it("returns 503 when non-offline WorkOS auth env vars are missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");
    const fetchMock = mockFetch(() => new Response("unused"));

    const response = await GET(
      new Request("http://localhost:3000/api/rag/api/health"),
      context(["api", "health"]),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      message: "Authentication is not configured.",
    });
    expect(withAuthMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 401 when non-offline request has no WorkOS user", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    withAuthMock.mockResolvedValue({ user: null });
    const fetchMock = mockFetch(() => new Response("unused"));

    const response = await POST(
      new Request("http://localhost:3000/api/rag/api/chat/stream", {
        method: "POST",
        body: JSON.stringify({ question: "WACC?" }),
      }),
      context(["api", "chat", "stream"]),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      message: "Authentication required.",
    });
    expect(withAuthMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards authenticated requests to FastAPI while stripping auth headers", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    withAuthMock.mockResolvedValue({ user: { id: "user_1", email: "sid@example.com" } });
    const fetchMock = mockFetch(
      () =>
        new Response(JSON.stringify({ status: "ok" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/rag/health", {
        headers: { cookie: "wos-session=sealed", authorization: "Bearer secret" },
      }),
      context(["health"]),
    );

    expect(response.status).toBe(200);
    expect(withAuthMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = new Headers(init.headers);
    expect(sent.get("cookie")).toBeNull();
    expect(sent.get("authorization")).toBeNull();
  });
});

describe("BFF route learner identity", () => {
  const VALID_PASSWORD = "c".repeat(32);

  function enforceAuth(userId: string) {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    withAuthMock.mockResolvedValue({ user: { id: userId, email: "learner@example.com" } });
  }

  async function forwardedHeaders(
    method: "GET" | "POST",
    path: string[] = ["api", "course", "progress"],
  ): Promise<Headers> {
    const fetchMock = mockFetch(() => new Response("{}", { status: 200 }));
    const handler = method === "GET" ? GET : POST;
    const response = await handler(
      new Request(`http://localhost:3000/api/rag/${path.join("/")}`, {
        method,
        headers: { ...FORGED_IDENTITY, "content-type": "application/json" },
        body: method === "POST" ? JSON.stringify({ state: {} }) : undefined,
      }),
      context(path),
    );
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    return new Headers(init.headers);
  }

  it("forwards the offline learner offline, without a signature, whatever the browser sent", async () => {
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    for (const method of ["GET", "POST"] as const) {
      const sent = await forwardedHeaders(method);
      expect(sent.get("x-learner-id")).toBe("offline-learner");
      expect(sent.get("x-learner-sig")).toBeNull();
    }
    expect(withAuthMock).not.toHaveBeenCalled();
  });

  it("forwards the signed-in user's id, signed with RAGBOT_BFF_HMAC_SECRET", async () => {
    enforceAuth(SIGNED_USER);
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    for (const method of ["GET", "POST"] as const) {
      const sent = await forwardedHeaders(method);
      expect(sent.get("x-learner-id")).toBe(SIGNED_USER);
      expect(sent.get("x-learner-sig")).toBe(SIGNED_USER_SIG);
      expect(sent.get("x-learner-sig")).toBe(
        createHmac("sha256", "bff-test-secret").update(SIGNED_USER).digest("hex"),
      );
    }
  });

  it("signs every route the backend checks: mastery tests, both turn streams, chat, actions and slides", async () => {
    enforceAuth(SIGNED_USER);
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    const posts = [
      ["api", "course", "assessment", "generate"],
      ["api", "course", "assessment", "grade"],
      ["api", "course", "turn", "stream"],
      ["api", "course", "lessons", "acc-01-financial-statements-overview", "turn"],
      ["api", "chat", "stream"],
      ["api", "a2ui", "action"],
    ];
    for (const path of posts) {
      const sent = await forwardedHeaders("POST", path);
      expect(sent.get("x-learner-id"), path.join("/")).toBe(SIGNED_USER);
      expect(sent.get("x-learner-sig"), path.join("/")).toBe(SIGNED_USER_SIG);
    }
    for (const path of [["api", "assets", "deck", "page-001.png"], ["api", "corpus", "facets"]]) {
      expect((await forwardedHeaders("GET", path)).get("x-learner-sig"), path.join("/")).toBe(SIGNED_USER_SIG);
    }
  });

  it("signs with the trimmed secret, as the backend reads it, and treats a blank one as unset", async () => {
    enforceAuth(SIGNED_USER);
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "  bff-test-secret\n");
    expect((await forwardedHeaders("GET")).get("x-learner-sig")).toBe(SIGNED_USER_SIG);
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "   ");
    expect((await forwardedHeaders("GET")).get("x-learner-sig")).toBeNull();
  });

  it("forwards the signed-in user's id unsigned when no secret is set", async () => {
    enforceAuth("user_2");
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "");
    const sent = await forwardedHeaders("GET");
    expect(sent.get("x-learner-id")).toBe("user_2");
    expect(sent.get("x-learner-sig")).toBeNull();
  });

  it("signs each user's own id, so one user's signature never vouches for another", async () => {
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    enforceAuth("user_a");
    const first = await forwardedHeaders("GET");
    enforceAuth("user_b");
    const second = await forwardedHeaders("GET");
    expect(first.get("x-learner-id")).toBe("user_a");
    expect(second.get("x-learner-id")).toBe("user_b");
    expect(first.get("x-learner-sig")).not.toBe(second.get("x-learner-sig"));
  });

  it("replaces browser profile headers with the signed WorkOS session profile", async () => {
    enforceAuth(SIGNED_USER);
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    const fetchMock = mockFetch(() => new Response("{}"));
    const path = ["api", "course", "history"];
    const response = await GET(new Request("http://localhost/api/rag/api/course/history", {
      headers: { "x-learner-profile": "forged", "x-learner-profile-sig": "forged" },
    }), context(path));

    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const request = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(request?.headers);
    const token = headers.get("x-learner-profile")!;
    expect(JSON.parse(Buffer.from(token, "base64url").toString())).toEqual({
      email: "learner@example.com", first_name: null, last_name: null,
    });
    expect(headers.get("x-learner-profile-sig")).toBe(
      createHmac("sha256", "bff-test-secret").update(`learner-profile\0${SIGNED_USER}\0${token}`).digest("hex"),
    );
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("looks up missing email by the session user's ID", async () => {
    enforceAuth(SIGNED_USER);
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    withAuthMock.mockResolvedValue({ user: { id: SIGNED_USER } });
    getUserMock.mockResolvedValue({ email: "learner@example.com", firstName: "First", lastName: "Last" });
    const headers = await forwardedHeaders("GET");
    expect(getUserMock).toHaveBeenCalledExactlyOnceWith(SIGNED_USER);
    expect(JSON.parse(Buffer.from(headers.get("x-learner-profile")!, "base64url").toString())).toEqual({
      email: "learner@example.com", first_name: "First", last_name: "Last",
    });
  });

  it("rejects a stale tab's save and history request before forwarding them under a new session", async () => {
    enforceAuth("user_b");
    const fetchMock = mockFetch(() => new Response("{}"));
    const progress = ["api", "course", "progress"];
    const save = await POST(new Request("http://localhost/api/rag/api/course/progress", {
      method: "POST",
      body: JSON.stringify({ state: { learner_id: "user_a", lessons: {} } }),
    }), context(progress));
    expect(save.status).toBe(409);
    const history = await GET(new Request("http://localhost/api/rag/api/course/history", {
      headers: { "x-progress-owner": "user_a" },
    }), context(["api", "course", "history"]));
    expect(history.status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("exports maxDuration=300 and supports verified Bearer JWT auth while stripping Authorization/Cookie upstream", async () => {
    expect(maxDuration).toBe(300);

    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
    withAuthMock.mockRejectedValueOnce(new Error("no cookie middleware headers"));
    verifyBearerMock.mockResolvedValueOnce({
      userId: SIGNED_USER,
      sessionId: "sess_ios_1",
      exp: 9_999_999_999,
      iss: "https://api.workos.com/user_management/client_test_123",
    });

    const fetchMock = mockFetch(
      () =>
        new Response(JSON.stringify({ authenticated: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/rag/api/mobile/session", {
        headers: {
          authorization: "Bearer valid.ios.jwt",
          cookie: "wos-session=stale",
          "x-client-platform": "ios-native",
          ...FORGED_IDENTITY,
        },
      }),
      context(["api", "mobile", "session"]),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = new Headers(init.headers);
    expect(sent.get("x-learner-id")).toBe(SIGNED_USER);
    expect(sent.get("x-learner-sig")).toBe(SIGNED_USER_SIG);
    expect(sent.get("x-client-platform")).toBe("ios-native");
    expect(sent.get("authorization")).toBeNull();
    expect(sent.get("cookie")).toBeNull();
  });

  it("decouples upstream fetch from request.signal and drains SSE cleanly inside after() when x-turn-resumable=1", async () => {
    const encoder = new TextEncoder();
    const pendingAfterTasks: Array<Promise<unknown>> = [];
    afterMock.mockImplementation((task: (() => Promise<unknown>) | Promise<unknown>) => {
      pendingAfterTasks.push(typeof task === "function" ? task() : task);
    });

    let upstreamController!: ReadableStreamDefaultController<Uint8Array>;
    let upstreamChunksEmitted = 0;
    const upstreamStream = new ReadableStream<Uint8Array>({
      start(controller) {
        upstreamController = controller;
        controller.enqueue(encoder.encode("id: turn-1:1\nevent: phase\ndata: {}\n\n"));
        upstreamChunksEmitted += 1;
      },
    });

    const clientAbort = new AbortController();
    const fetchMock = mockFetch((_url, init) => {
      // Upstream fetch signal MUST NOT be request.signal for resumable turns.
      expect(init.signal).not.toBe(clientAbort.signal);
      const sent = new Headers(init.headers);
      expect(sent.get("x-turn-id")).toBe("turn-1");
      expect(sent.get("x-turn-resumable")).toBe("1");
      expect(sent.get("x-client-platform")).toBe("ios-native");
      return new Response(upstreamStream, {
        status: 200,
        headers: {
          "content-type": "text/event-stream",
          "x-turn-id": "turn-1",
        },
      });
    });

    const response = await POST(
      new Request("http://localhost:3000/api/rag/api/course/lessons/acc-01/turn", {
        method: "POST",
        signal: clientAbort.signal,
        headers: {
          "content-type": "application/json",
          accept: "text/event-stream",
          "x-turn-id": "turn-1",
          "x-turn-resumable": "1",
          "x-client-platform": "ios-native",
        },
        body: JSON.stringify({ action: "welcome_lesson" }),
      }),
      context(["api", "course", "lessons", "acc-01", "turn"]),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-turn-id")).toBe("turn-1");

    // Read first SSE chunk, then simulate iOS backgrounding (client cancels stream mid-turn!)
    const reader = response.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain("id: turn-1:1");

    clientAbort.abort();
    await reader.cancel();

    // after() MUST have been scheduled to keep draining FastAPI to completion
    expect(afterMock).toHaveBeenCalledTimes(1);

    // Push remaining frames + done to upstream after client disconnect
    upstreamController.enqueue(encoder.encode("id: turn-1:2\nevent: answer\ndata: {\"text\":\"ok\"}\n\n"));
    upstreamChunksEmitted += 1;
    upstreamController.enqueue(encoder.encode("id: turn-1:3\nevent: done\ndata: {}\n\n"));
    upstreamChunksEmitted += 1;
    upstreamController.close();

    await Promise.all(pendingAfterTasks);
    expect(upstreamChunksEmitted).toBe(3);
  });
});
