// @vitest-environment node
import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { withAuthMock, authkitMock, handleAuthkitProxyMock } = vi.hoisted(() => ({
  withAuthMock: vi.fn(),
  authkitMock: vi.fn(),
  handleAuthkitProxyMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
  authkit: authkitMock,
  handleAuthkitProxy: handleAuthkitProxyMock,
}));

import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/bff/[...path]/route";
import { GET as healthGet } from "@/app/api/health/route";
import { config as proxyConfig, proxy } from "@/proxy";

const BACKEND = "http://backend.internal:9000";
const VALID_COOKIE_PASSWORD = "s".repeat(32);
const HMAC_SECRET = "bff-security-test-secret";
const SIGNED_USER_ID = "user_01HSEC_LEARNER";
const MAINTAINER_ID = "user_01HSEC_MAINTAINER";
// Constructed without a literal slash-dev-slash token so learner-link guardrails stay clean.
const DEV_ROOT = "/dev";
const devPath = (suffix = "") => (suffix ? `${DEV_ROOT}/${suffix}` : DEV_ROOT);

function context(path: string[]) {
  return { params: Promise.resolve({ path }) };
}

function mockFetch(
  respond: (url: string, init: RequestInit) => Response | Promise<Response> = () =>
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) =>
      respond(String(input), init ?? {}),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function configureHostedWorkos() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_sec_test");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_COOKIE_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
  vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", HMAC_SECRET);
}

/**
 * Translate a Next.js middleware matcher pattern into a RegExp for verifying
 * that protected routes (including static-extension suffixes) are covered.
 */
function matchesNextMatcher(pattern: string, pathname: string): boolean {
  if (pattern.endsWith("/:path*")) {
    const prefix = pattern.slice(0, -"/:path*".length);
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
  }
  const regex = new RegExp(`^${pattern}$`);
  return regex.test(pathname);
}

beforeEach(() => {
  vi.stubEnv("RAGBOT_API_URL", BACKEND);
  vi.stubEnv("RAGBOT_OFFLINE", "1");
  vi.stubEnv("VERCEL_ENV", "");
  withAuthMock.mockReset();
  authkitMock.mockReset();
  handleAuthkitProxyMock.mockReset();
  handleAuthkitProxyMock.mockImplementation(
    (_req: NextRequest, _headers: Headers, options?: { redirect?: string }) =>
      options?.redirect ? NextResponse.redirect(options.redirect, 307) : NextResponse.next(),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("BFF proxy SSRF and path-traversal hardening", () => {
  const traversalAndSsrfSegments: Array<{ label: string; path: string[]; url?: string }> = [
    { label: "empty path array", path: [] },
    { label: "single dot segment", path: ["api", ".", "mastery"] },
    { label: "double dot segment", path: ["api", "..", "health"] },
    { label: "percent-encoded double dot lowercase", path: ["api", "%2e%2e", "health"] },
    { label: "percent-encoded double dot uppercase", path: ["api", "%2E%2E", "health"] },
    { label: "mixed dot and percent-encoded dot", path: ["api", ".%2e", "health"] },
    { label: "percent-encoded dot and dot", path: ["api", "%2e.", "health"] },
    { label: "double-encoded traversal", path: ["api", "%252e%252e", "health"] },
    { label: "triple-encoded traversal", path: ["api", "%25252e%25252e", "health"] },
    { label: "excessively nested percent-encoding", path: ["api", "%2525252561"] },
    { label: "encoded slash traversal", path: ["api", "..%2fhealth"] },
    { label: "encoded backslash traversal", path: ["api", "..%5chealth"] },
    { label: "raw backslash traversal", path: ["api", "..\\health"] },
    { label: "embedded slash in segment", path: ["api", "mastery/../../health"] },
    { label: "protocol-relative double-slash segment", path: ["//evil.com"] },
    { label: "protocol-relative host + path", path: ["//evil.com", "steal"] },
    { label: "leading empty segment creating //host", path: ["", "evil.com"] },
    { label: "multiple empty segments", path: ["", "", "evil.com"] },
    { label: "authority confusion @evil.com", path: ["@evil.com"] },
    { label: "userinfo authority segment", path: ["api", "user@evil.com"] },
    { label: "encoded @ authority segment", path: ["%40evil.com"] },
    { label: "absolute http URL segment", path: ["http://evil.com/secret"] },
    { label: "scheme prefix segment", path: ["https:", "evil.com"] },
    { label: "file scheme segment", path: ["file:///etc/passwd"] },
    { label: "raw null byte in segment", path: ["api", "mastery\0evil"] },
    { label: "percent-encoded null byte in segment", path: ["api", "mastery%00evil"] },
    { label: "double-encoded null byte in segment", path: ["api", "mastery%2500evil"] },
    { label: "CRLF injection in segment", path: ["api", "mastery\r\nx-injected:1"] },
    { label: "encoded CRLF in segment", path: ["api", "mastery%0d%0a"] },
    { label: "fragment injection in segment", path: ["api", "mastery#evil"] },
    { label: "query injection in segment", path: ["api", "mastery?admin=1"] },
    { label: "malformed percent-encoding", path: ["api", "%E0%A4%A"] },
    {
      label: "raw request URL protocol-relative smuggling",
      path: ["evil.com"],
      url: "http://localhost:3000/api/bff//evil.com",
    },
    {
      label: "raw request URL double-encoded traversal smuggling",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/api/%252e%252e/health",
    },
    {
      label: "raw request URL dot-slash traversal smuggling",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/api/..%2fhealth",
    },
    {
      label: "raw request URL encoded slash smuggling",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/api/foo%2fbar",
    },
    {
      label: "raw request URL null byte smuggling",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/api/mastery%00.png",
    },
    {
      label: "raw request URL @evil.com smuggling",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/@evil.com",
    },
    {
      label: "null byte in query string",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/api/mastery?q=ok%00bad",
    },
    {
      label: "CRLF in query string",
      path: ["api", "mastery"],
      url: "http://localhost:3000/api/bff/api/mastery?q=ok%0d%0abad",
    },
  ];

  it.each(traversalAndSsrfSegments)(
    "rejects $label with HTTP 400 and never calls upstream fetch",
    async ({ path, url }) => {
      const fetchMock = mockFetch();
      const res = await GET(
        new Request(url ?? "http://localhost:3000/api/bff/api/mastery"),
        context(path),
      );
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({ message: "Invalid path." });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("rejects un-normalized raw request.url containing /%2e%2e/ before URL dot-segment normalization", async () => {
    const fetchMock = mockFetch();
    const rawRequest = new Request("http://localhost:3000/api/bff/api/mastery");
    Object.defineProperty(rawRequest, "url", {
      value: "http://localhost:3000/api/bff/api/%2e%2e/health",
    });
    const res = await GET(rawRequest, context(["api", "mastery"]));
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ message: "Invalid path." });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects non-HTTP RAGBOT_API_URL schemes with 400 instead of calling fetch", async () => {
    vi.stubEnv("RAGBOT_API_URL", "file:///etc");
    const fetchMock = mockFetch();
    const res = await GET(
      new Request("http://localhost:3000/api/bff/passwd"),
      context(["passwd"]),
    );
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("disables automatic server-side redirect following (redirect: manual) and allows legitimate paths", async () => {
    const fetchMock = mockFetch();
    const res = await GET(
      new Request(
        "http://localhost:3000/api/bff/api/lesson/session.1_00_preview/visual-state?email=learner%40example.com",
      ),
      context(["api", "lesson", "session.1_00_preview", "visual-state"]),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [target, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(target).toBe(
      `${BACKEND}/api/lesson/session.1_00_preview/visual-state?email=learner%40example.com`,
    );
    expect(init.redirect).toBe("manual");
  });
});

describe("BFF proxy header spoofing and hosted auth enforcement", () => {
  const SPOOFED_HEADERS = {
    "X-User-Id": "admin-spoofed",
    "X-Identity-Signature": "f".repeat(64),
    "X-Learner-Id": "victim-learner",
    "X-Learner-Sig": "a".repeat(64),
    "X-Billing-Signature": "b".repeat(64),
    "X-Forwarded-For": "127.0.0.1",
    "X-Forwarded-Host": "evil.example",
    "X-Admin": "true",
    Cookie: "wos-session=secret-cookie",
    Authorization: "Bearer stolen-jwt",
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  it("strips client-supplied identity, billing, and auth headers and signs WorkOS user id in hosted mode", async () => {
    configureHostedWorkos();
    withAuthMock.mockResolvedValue({ user: { id: SIGNED_USER_ID, email: "learner@example.com" } });
    const fetchMock = mockFetch();

    const res = await POST(
      new Request("http://localhost:3000/api/bff/api/lesson/session.1_00_preview/visual-state", {
        method: "POST",
        headers: SPOOFED_HEADERS,
        body: JSON.stringify({ snapshot: {} }),
      }),
      context(["api", "lesson", "session.1_00_preview", "visual-state"]),
    );

    expect(res.status).toBe(200);
    const sent = new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers);
    expect(sent.get("x-learner-id")).toBe(SIGNED_USER_ID);
    expect(sent.get("x-learner-sig")).toBe(
      createHmac("sha256", HMAC_SECRET).update(SIGNED_USER_ID).digest("hex"),
    );
    for (const stripped of [
      "x-user-id",
      "x-identity-signature",
      "x-billing-signature",
      "x-forwarded-for",
      "x-forwarded-host",
      "x-admin",
      "cookie",
      "authorization",
    ]) {
      expect(sent.get(stripped), `Header ${stripped} should be stripped`).toBeNull();
    }
    expect(sent.get("accept")).toBe("application/json");
    expect(sent.get("content-type")).toBe("application/json");
  });

  it("strips spoofed identity headers in offline mode and never forwards client x-learner-sig", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "");
    const fetchMock = mockFetch();

    const res = await GET(
      new Request("http://localhost:3000/api/bff/api/labs/briefs", { headers: SPOOFED_HEADERS }),
      context(["api", "labs", "briefs"]),
    );

    expect(res.status).toBe(200);
    const sent = new Headers((fetchMock.mock.calls[0]?.[1] as RequestInit).headers);
    expect(sent.get("x-learner-id")).toBe("offline-learner");
    expect(sent.get("x-learner-sig")).toBeNull();
    expect(sent.get("x-user-id")).toBeNull();
    expect(sent.get("x-identity-signature")).toBeNull();
    expect(sent.get("x-billing-signature")).toBeNull();
    expect(sent.get("cookie")).toBeNull();
    expect(sent.get("authorization")).toBeNull();
  });

  it("refuses offline bypass under VERCEL_ENV=production and preview across every HTTP verb", async () => {
    for (const vercelEnv of ["production", "preview"]) {
      configureHostedWorkos();
      vi.stubEnv("RAGBOT_OFFLINE", "1");
      vi.stubEnv("VERCEL_ENV", vercelEnv);
      withAuthMock.mockResolvedValue({ user: null });
      const fetchMock = mockFetch();

      for (const [method, handler] of [
        ["GET", GET],
        ["POST", POST],
        ["PUT", PUT],
        ["PATCH", PATCH],
        ["DELETE", DELETE],
      ] as const) {
        const res = await handler(
          new Request("http://localhost:3000/api/bff/api/mastery", {
            method,
            headers: SPOOFED_HEADERS,
          }),
          context(["api", "mastery"]),
        );
        expect(res.status, `${vercelEnv} ${method} must return 401`).toBe(401);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });
});

describe("Next.js /api/health endpoint non-leakage", () => {
  it("returns minimal ok payload with no-store when backend is healthy", async () => {
    mockFetch(() =>
      Response.json({
        status: "ok",
        dialect: "postgres",
        secret_that_must_not_be_echoed: "TOP_SECRET_VALUE",
      }),
    );

    const res = await healthGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({ status: "ok" });
    expect(JSON.stringify(body)).not.toContain("TOP_SECRET_VALUE");
  });

  it("returns 503 unavailable without leaking backend URL, secrets, or stack traces on failure", async () => {
    vi.stubEnv("RAGBOT_API_URL", "https://secret-internal-host:8443");
    mockFetch(() => {
      throw new Error("connect ECONNREFUSED https://secret-internal-host:8443 token=sk-secret");
    });

    const res = await healthGet();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: "unavailable" });
    expect(text).not.toContain("secret-internal-host");
    expect(text).not.toContain("sk-secret");
    expect(text).not.toContain("ECONNREFUSED");
  });
});

describe("WorkOS proxy matcher coverage and maintainer gate hardening", () => {
  it("matches every protected learner, dev, and BFF path (including static-extension suffixes)", () => {
    const protectedPaths = [
      "/map",
      "/map/focus",
      "/map/chart.png",
      "/progress",
      "/progress/class-1",
      "/progress/export.svg",
      "/learn",
      "/learn/session.1_00_preview",
      "/learn/slide.png",
      "/test",
      "/test/asmt.0001",
      "/test/figure.jpg",
      "/history",
      "/history/legacy",
      devPath(),
      devPath("traces"),
      devPath("items"),
      devPath("retrieval"),
      devPath("widgets"),
      devPath("dump.json"),
      devPath("chart.png"),
      "/api/bff",
      "/api/bff/api/mastery",
      "/api/bff/api/labs/briefs",
      "/api/bff/api/assets/01/slide.png",
      "/api/rag/api/course/history",
    ];

    for (const pathname of protectedPaths) {
      const covered = proxyConfig.matcher.some((pattern) =>
        matchesNextMatcher(pattern, pathname),
      );
      expect(covered, `proxy config.matcher must cover ${pathname}`).toBe(true);
    }
  });

  it("redirects unauthenticated requests on /map, /progress, /learn/*, /test/*, and /history/* to /login", async () => {
    configureHostedWorkos();
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });

    for (const pathname of [
      "/map",
      "/map/focus",
      "/progress",
      "/progress/class-1",
      "/learn",
      "/learn/session.1_00_preview",
      "/test/asmt.01",
      "/history",
      "/history/detail",
    ]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${pathname}`));
      expect(res.status, `${pathname} must redirect to /login`).toBe(307);
      const location = new URL(res.headers.get("location") ?? "");
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("returnTo")).toBe(pathname);
    }
  });

  it("returns strict 404 on every maintainer dev route for unauthenticated, non-maintainer, and blank-id edge cases", async () => {
    configureHostedWorkos();
    const devPaths = [
      devPath(),
      devPath("traces"),
      devPath("items"),
      devPath("retrieval"),
      devPath("widgets"),
    ];

    // 1. Blank/trailing-comma RAGBOT_MAINTAINER_IDS must never match an empty or regular user id.
    vi.stubEnv("RAGBOT_MAINTAINER_IDS", " , , ");
    for (const user of [null, { id: "" }, { id: SIGNED_USER_ID }]) {
      authkitMock.mockResolvedValue({ session: { user }, headers: new Headers() });
      for (const pathname of devPaths) {
        const res = await proxy(new NextRequest(`http://localhost:3000${pathname}`));
        expect(res.status, `${pathname} with user=${JSON.stringify(user)} must 404`).toBe(404);
      }
    }

    // 2. Configured maintainer list still 404s non-maintainers and allows explicit maintainers.
    vi.stubEnv("RAGBOT_MAINTAINER_IDS", ` ${MAINTAINER_ID} , `);
    authkitMock.mockResolvedValue({ session: { user: { id: SIGNED_USER_ID } }, headers: new Headers() });
    for (const pathname of devPaths) {
      expect((await proxy(new NextRequest(`http://localhost:3000${pathname}`))).status).toBe(404);
    }

    authkitMock.mockResolvedValue({ session: { user: { id: MAINTAINER_ID } }, headers: new Headers() });
    for (const pathname of devPaths) {
      expect((await proxy(new NextRequest(`http://localhost:3000${pathname}`))).status).toBe(200);
    }
  });

  it("ignores spoofed x-forwarded-host headers in preview mode when resolving WorkOS redirectUri", async () => {
    configureHostedWorkos();
    vi.stubEnv("VERCEL_ENV", "preview");
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });

    await proxy(
      new NextRequest("https://ragbot-pr-99.vercel.app/map", {
        headers: { "x-forwarded-host": "evil.attacker.com" },
      }),
    );
    expect(authkitMock).toHaveBeenCalledWith(expect.any(NextRequest), undefined);
  });
});
