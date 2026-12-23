// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { withAuthMock } = vi.hoisted(() => ({
  withAuthMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
}));

import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/bff/[...path]/route";
import { OFFLINE_MOCK_USER } from "@/lib/auth/config";

const BACKEND = "http://backend.test:9000";
const FORGED_IDENTITY = {
  "x-learner-id": "someone-else",
  "x-learner-sig": "0".repeat(64),
};
const SIGNED_USER = "user_01HBFFTEST";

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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("BFF proxy route", () => {
  it("forwards GET to backend with allowlisted headers and private no-store cache", async () => {
    const fetchMock = mockFetch(
      () =>
        new Response(JSON.stringify({ tracks: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/bff/api/curriculum/tracks?limit=7", {
        headers: {
          cookie: "session=secret",
          authorization: "Bearer token",
          accept: "application/json",
          "x-other": "dropped",
        },
      }),
      context(["api", "curriculum", "tracks"]),
    );

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BACKEND}/api/curriculum/tracks?limit=7`);
    expect(init.method).toBe("GET");
    const sent = new Headers(init.headers);
    expect(sent.get("accept")).toBe("application/json");
    expect(sent.get("cookie")).toBeNull();
    expect(sent.get("authorization")).toBeNull();
    expect(sent.get("x-other")).toBeNull();
    expect(sent.get("x-learner-id")).toBe("offline-learner");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ tracks: [] });
  });

  describe("offline learner identity", () => {
    async function sentLearnerId(headers: Record<string, string> = {}): Promise<string | null> {
      const fetchMock = mockFetch(() => new Response("{}", { status: 200 }));
      await GET(
        new Request("http://localhost:3000/api/bff/api/course/history", { headers }),
        context(["api", "course", "history"]),
      );
      const sent = new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers);
      expect(sent.get("x-learner-sig")).toBeNull();
      return sent.get("x-learner-id");
    }

    it("sends the signed-in mock learner, never the anonymous offline learner", async () => {
      vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
      expect(OFFLINE_MOCK_USER.id).not.toBe("offline-learner");
      expect(await sentLearnerId()).toBe(OFFLINE_MOCK_USER.id);
      expect(await sentLearnerId({ cookie: "theme=dark; diversified_offline_mock=1" })).toBe(
        OFFLINE_MOCK_USER.id,
      );
      expect(await sentLearnerId({ ...FORGED_IDENTITY, cookie: "diversified_offline_mock=1" })).toBe(
        OFFLINE_MOCK_USER.id,
      );
    });

    it("sends the anonymous offline learner after the mock learner signs out or on duplicate/malformed cookies", async () => {
      vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
      expect(await sentLearnerId({ cookie: "diversified_offline_mock=0; theme=dark" })).toBe(
        "offline-learner",
      );
      expect(
        await sentLearnerId({ cookie: "diversified_offline_mock=1; diversified_offline_mock=0" }),
      ).toBe("offline-learner");
      expect(await sentLearnerId({ cookie: "diversified_offline_mock=malformed" })).toBe(
        "offline-learner",
      );
    });

    it("ignores the mock cookie when the mock learner is off", async () => {
      vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "");
      expect(await sentLearnerId({ cookie: "diversified_offline_mock=1" })).toBe("offline-learner");
      expect(await sentLearnerId(FORGED_IDENTITY)).toBe("offline-learner");
    });
  });

  it("relays text/event-stream bodies without buffering", async () => {
    const encoder = new TextEncoder();
    const upstreamBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("event: turn\ndata: {}\n\n"));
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
      new Request("http://localhost:3000/api/bff/api/lesson/turn", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({ message: "I don't get WACC" }),
      }),
      context(["api", "lesson", "turn"]),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    expect(await response.text()).toBe("event: turn\ndata: {}\n\n");
  });

  it("carries a lesson's saved progress, and passes on the tutor's first words before the reply is finished", async () => {
    const lesson = "session.1_00_preview";
    const saved = mockFetch(
      () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
    );
    const progress = JSON.stringify({ step: 2, answers: { "1": 0 }, positions: {} });
    const save = await PUT(
      new Request(`http://localhost:3000/api/bff/api/classroom/${lesson}/progress`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: progress,
      }),
      context(["api", "classroom", lesson, "progress"]),
    );
    expect(save.status).toBe(200);
    const [url, init] = saved.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BACKEND}/api/classroom/${lesson}/progress`);
    expect([init.method, init.body]).toEqual(["PUT", progress]);

    const encoder = new TextEncoder();
    let finish = () => {};
    const upstreamBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('event: delta\ndata: {"say":["You can"]}\n\n'));
        finish = () => {
          controller.enqueue(encoder.encode("event: final\ndata: {}\n\n"));
          controller.close();
        };
      },
    });
    mockFetch(() => new Response(upstreamBody, { headers: { "content-type": "text/event-stream" } }));
    const reply = await POST(
      new Request(`http://localhost:3000/api/bff/api/classroom/${lesson}/ask`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: JSON.stringify({ step: 1, kind: "ask", message: "Is it mine?", client_turn_id: "t-1" }),
      }),
      context(["api", "classroom", lesson, "ask"]),
    );
    const reader = reply.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain("event: delta");
    finish();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("event: final");
  });

  it("relays 200 image/png bytes with private one-day cache and non-200 image/png with private no-store", async () => {
    const bytes = new Uint8Array([137, 80, 78, 71]);
    mockFetch(
      () =>
        new Response(bytes, {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/bff/api/assets/slide.png"),
      context(["api", "assets", "slide.png"]),
    );

    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);

    mockFetch(
      () =>
        new Response(bytes, {
          status: 404,
          headers: { "content-type": "image/png" },
        }),
    );
    const errRes = await GET(
      new Request("http://localhost:3000/api/bff/api/assets/missing.png"),
      context(["api", "assets", "missing.png"]),
    );
    expect(errRes.status).toBe(404);
    expect(errRes.headers.get("cache-control")).toBe("private, no-store");
  });

  it("supports PUT, PATCH, and DELETE methods", async () => {
    const fetchMock = mockFetch(() => new Response('{"ok":true}', { status: 200 }));

    await PUT(
      new Request("http://localhost:3000/api/bff/api/dev/items/1", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: '{"reviewed":true}',
      }),
      context(["api", "dev", "items", "1"]),
    );
    await PATCH(
      new Request("http://localhost:3000/api/bff/api/dev/items/1", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: '{"reviewed":false}',
      }),
      context(["api", "dev", "items", "1"]),
    );
    await DELETE(
      new Request("http://localhost:3000/api/bff/api/dev/items/1", { method: "DELETE" }),
      context(["api", "dev", "items", "1"]),
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).body).toBe('{"reviewed":true}');
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).body).toBe('{"reviewed":false}');
    expect((fetchMock.mock.calls[2]?.[1] as RequestInit).body).toBeUndefined();
  });

  it("rejects dot segments and empty paths with 400", async () => {
    const fetchMock = mockFetch(() => new Response("unused"));
    const dotRes = await GET(
      new Request("http://localhost:3000/api/bff/x"),
      context(["..", "health"]),
    );
    const emptyRes = await GET(
      new Request("http://localhost:3000/api/bff"),
      context([]),
    );
    expect(dotRes.status).toBe(400);
    expect(emptyRes.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 JSON with plain learner copy when backend is unreachable", async () => {
    mockFetch(() => {
      throw new TypeError("fetch failed");
    });

    const response = await GET(
      new Request("http://localhost:3000/api/bff/health"),
      context(["health"]),
    );
    expect(response.status).toBe(502);
    const body = (await response.json()) as { message: string };
    expect(body).toEqual({
      message: "We couldn't reach the lesson service. Please try again in a moment.",
    });
    expect(body.message).not.toMatch(/uvicorn|backend|uv run|Diversified/i);
  });

  it("uses default 127.0.0.1:8000 backend URL when RAGBOT_API_URL is unset", async () => {
    vi.stubEnv("RAGBOT_API_URL", "");
    const fetchMock = mockFetch(() => new Response("ok", { status: 200 }));

    await GET(new Request("http://localhost:3000/api/bff/health"), context(["health"]));
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8000/health");
  });
});

describe("BFF auth and HMAC signing", () => {
  const VALID_PASSWORD = "c".repeat(32);

  function configureWorkos() {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
  }

  it("returns 503 when auth is enforced but WorkOS env vars are missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");
    const fetchMock = mockFetch(() => new Response("unused"));

    const res = await GET(new Request("http://localhost:3000/api/bff/health"), context(["health"]));
    expect(res.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated", async () => {
    configureWorkos();
    withAuthMock.mockResolvedValue({ user: null });
    const fetchMock = mockFetch(() => new Response("unused"));

    const res = await POST(
      new Request("http://localhost:3000/api/bff/api/lesson/turn", { method: "POST" }),
      context(["api", "lesson", "turn"]),
    );
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("overwrites forged browser identity headers and signs user id with HMAC-SHA256", async () => {
    configureWorkos();
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "  bff-test-secret\n");
    withAuthMock.mockResolvedValue({ user: { id: SIGNED_USER, email: "learner@example.com" } });
    const fetchMock = mockFetch(() => new Response("{}", { status: 200 }));

    const res = await GET(
      new Request("http://localhost:3000/api/bff/api/mastery", {
        headers: FORGED_IDENTITY,
      }),
      context(["api", "mastery"]),
    );
    expect(res.status).toBe(200);
    const sent = new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers);
    expect(sent.get("x-learner-id")).toBe(SIGNED_USER);
    expect(sent.get("x-learner-sig")).toBe(
      createHmac("sha256", "bff-test-secret").update(SIGNED_USER).digest("hex"),
    );
  });

  it("does not forward hosted requests without a signing key", async () => {
    configureWorkos();
    vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "   ");
    withAuthMock.mockResolvedValue({ user: { id: SIGNED_USER } });
    const fetchMock = mockFetch(() => new Response("{}", { status: 200 }));

    const res = await GET(new Request("http://localhost:3000/api/bff/api/mastery"), context(["api", "mastery"]));
    expect(res.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
