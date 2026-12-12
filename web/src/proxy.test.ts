// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authkitMock, handleAuthkitProxyMock, verifyBearerMock } = vi.hoisted(() => ({
  authkitMock: vi.fn(),
  handleAuthkitProxyMock: vi.fn(),
  verifyBearerMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  authkit: authkitMock,
  handleAuthkitProxy: handleAuthkitProxyMock,
}));

vi.mock("@/lib/auth/bearer", () => ({
  verifyWorkosBearerToken: verifyBearerMock,
}));

import { config, proxy } from "./proxy";

const VALID_PASSWORD = "b".repeat(32);

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
}

beforeEach(() => {
  authkitMock.mockReset();
  handleAuthkitProxyMock.mockReset();
  verifyBearerMock.mockReset();
  verifyBearerMock.mockResolvedValue(null);
  handleAuthkitProxyMock.mockImplementation(
    (_req: NextRequest, _headers: Headers, options?: { redirect?: string }) =>
      options?.redirect
        ? NextResponse.redirect(options.redirect, 307)
        : NextResponse.next(),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Next.js 16 AuthKit proxy", () => {
  it("always matches /api/rag/:path* including proxied PNG slide assets", () => {
    expect(config.matcher).toContain("/api/rag/:path*");
  });

  it("excludes Apple AASA, PWA manifest, robots.txt, and sitemap.xml from the catch-all matcher", () => {
    const catchAll = config.matcher[1];
    expect(catchAll).toBeDefined();
    expect(catchAll).toContain("\\.well-known/apple-app-site-association");
    expect(catchAll).toContain("apple-app-site-association");
    expect(catchAll).toContain("manifest\\.webmanifest");
    expect(catchAll).toContain("robots\\.txt");
    expect(catchAll).toContain("sitemap\\.xml");
  });

  it("forwards Set-Cookie headers from authkit() on 401 API responses so stale sessions clear", async () => {
    configureWorkosEnv();
    const headers = new Headers();
    headers.append("set-cookie", "wos-session=; Path=/; Max-Age=0");
    authkitMock.mockResolvedValue({ session: { user: null }, headers });

    const response = await proxy(
      new NextRequest("http://localhost:3000/api/rag/api/course/journey", { method: "GET" }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toContain("wos-session=");
  });

  it("bypasses auth completely when RAGBOT_OFFLINE=1", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const response = await proxy(new NextRequest("http://localhost:3000/learn/valuation"));

    expect(response.status).toBe(200);
    expect(authkitMock).not.toHaveBeenCalled();
  });

  it("fails closed when non-offline WorkOS env vars are missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const apiRes = await proxy(new NextRequest("http://localhost:3000/api/rag/health"));
    expect(apiRes.status).toBe(503);
    await expect(apiRes.json()).resolves.toEqual({
      message: "Authentication is not configured.",
    });

    const learnRes = await proxy(new NextRequest("http://localhost:3000/learn/valuation"));
    expect(learnRes.status).toBe(307);
    expect(learnRes.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_unconfigured",
    );

    const homeRes = await proxy(new NextRequest("http://localhost:3000/"));
    expect(homeRes.status).toBe(200);
    expect(authkitMock).not.toHaveBeenCalled();
  });

  it("returns 401 JSON for unauthenticated /api/rag/* requests", async () => {
    configureWorkosEnv();
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });

    const response = await proxy(
      new NextRequest("http://localhost:3000/api/rag/api/chat/stream", { method: "POST" }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      message: "Authentication required.",
    });
    expect(handleAuthkitProxyMock).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated /learn/* requests to /login with returnTo", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });
    authkitMock.mockResolvedValue({ session: { user: null }, headers });

    const response = await proxy(
      new NextRequest("http://localhost:3000/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?returnTo=%2Flearn%2Fvaluation%3Flesson%3Dval-01-intrinsic-value-narrative-numbers",
    );
    expect(handleAuthkitProxyMock).toHaveBeenCalledWith(
      expect.any(NextRequest),
      headers,
      {
        redirect:
          "http://localhost:3000/login?returnTo=%2Flearn%2Fvaluation%3Flesson%3Dval-01-intrinsic-value-narrative-numbers",
      },
    );
  });

  it("passes public routes and authenticated protected routes through handleAuthkitProxy", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });

    authkitMock.mockResolvedValueOnce({ session: { user: null }, headers });
    const homeRes = await proxy(new NextRequest("http://localhost:3000/"));
    expect(homeRes.status).toBe(200);

    authkitMock.mockResolvedValueOnce({
      session: { user: { id: "user_123", email: "sid@example.com" } },
      headers,
    });
    const learnRes = await proxy(new NextRequest("http://localhost:3000/learn/valuation"));
    expect(learnRes.status).toBe(200);

    authkitMock.mockResolvedValueOnce({
      session: { user: { id: "user_123", email: "sid@example.com" } },
      headers,
    });
    const apiRes = await proxy(new NextRequest("http://localhost:3000/api/rag/api/assets/01/a.png"));
    expect(apiRes.status).toBe(200);
    expect(handleAuthkitProxyMock).toHaveBeenCalledTimes(3);
  });

  it("auto-redirects signed-in users away from /login to sanitized returnTo with loop guard and preserves ?error=", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });

    // Signed-in visiting /login?returnTo=/learn/valuation -> redirects to /learn/valuation
    authkitMock.mockResolvedValueOnce({
      session: { user: { id: "user_123", email: "sid@example.com" } },
      headers,
    });
    const toValuation = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2Flearn%2Fvaluation"),
    );
    expect(toValuation.status).toBe(307);
    expect(toValuation.headers.get("location")).toBe("http://localhost:3000/learn/valuation");

    // Loop-guard: /login?returnTo=/login -> falls back safely to /learn
    authkitMock.mockResolvedValueOnce({
      session: { user: { id: "user_123", email: "sid@example.com" } },
      headers,
    });
    const loopGuarded = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2Flogin"),
    );
    expect(loopGuarded.status).toBe(307);
    expect(loopGuarded.headers.get("location")).toBe("http://localhost:3000/learn");

    // /login?error=auth_unconfigured must NOT redirect even when signed in
    authkitMock.mockResolvedValueOnce({
      session: { user: { id: "user_123", email: "sid@example.com" } },
      headers,
    });
    const withError = await proxy(
      new NextRequest("http://localhost:3000/login?error=auth_unconfigured"),
    );
    expect(withError.status).toBe(200);
  });

  it("activates offline mock user ONLY when BOTH RAGBOT_OFFLINE=1 and RAGBOT_OFFLINE_MOCK_USER=1", async () => {
    // 1. Both flags on -> /api/auth/offline-mock returns 200 + user, page sets cookie, /login redirects
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");

    const sessionRes = await proxy(new NextRequest("http://localhost:3000/api/auth/offline-mock"));
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.headers.get("cache-control")).toBe("no-store");
    await expect(sessionRes.json()).resolves.toEqual({
      enabled: true,
      user: {
        id: "offline-learner",
        email: "alex@example.com",
        firstName: "Alex",
        lastName: "Learner",
      },
    });

    const pageRes = await proxy(new NextRequest("http://localhost:3000/learn"));
    expect(pageRes.status).toBe(200);
    expect(pageRes.cookies.get("diversified_offline_mock")?.value).toBe("1");

    const loginRedirect = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2Flearn%2Faccounting"),
    );
    expect(loginRedirect.status).toBe(307);
    expect(loginRedirect.headers.get("location")).toBe("http://localhost:3000/learn/accounting");

    const loginErrorRes = await proxy(new NextRequest("http://localhost:3000/login?error=test"));
    expect(loginErrorRes.status).toBe(200);

    // 2. RAGBOT_OFFLINE=1 without mock flag -> 404 + stale cookie cleared
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "");

    const offSessionRes = await proxy(
      new NextRequest("http://localhost:3000/api/auth/offline-mock"),
    );
    expect(offSessionRes.status).toBe(404);
    await expect(offSessionRes.json()).resolves.toEqual({ enabled: false, user: null });

    const staleReq = new NextRequest("http://localhost:3000/learn", {
      headers: { cookie: "diversified_offline_mock=1" },
    });
    const clearedOfflineRes = await proxy(staleReq);
    expect(clearedOfflineRes.cookies.get("diversified_offline_mock")?.value).toBe("");

    // 3. RAGBOT_OFFLINE !== "1" even if RAGBOT_OFFLINE_MOCK_USER=1 -> strictly 404 + cookie cleared
    configureWorkosEnv();
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");

    const prodSessionRes = await proxy(
      new NextRequest("http://localhost:3000/api/auth/offline-mock"),
    );
    expect(prodSessionRes.status).toBe(404);

    authkitMock.mockResolvedValueOnce({ session: { user: null }, headers: new Headers() });
    const prodStaleReq = new NextRequest("http://localhost:3000/", {
      headers: { cookie: "diversified_offline_mock=1" },
    });
    const prodClearedRes = await proxy(prodStaleReq);
    expect(prodClearedRes.cookies.get("diversified_offline_mock")?.value).toBe("");
  });

  it("allows verified Authorization Bearer tokens on /api/rag/* and /api/account/* while stripping spoofed identity headers", async () => {
    configureWorkosEnv();
    const authkitHeaders = new Headers();
    authkitHeaders.append("set-cookie", "wos-session=; Path=/; Max-Age=0");
    authkitHeaders.set("x-learner-id", "forged-by-header");
    authkitMock.mockResolvedValue({ session: { user: null }, headers: authkitHeaders });
    verifyBearerMock.mockResolvedValue({
      userId: "user_ios_1",
      sessionId: "sess_ios_1",
      exp: 9_999_999_999,
      iss: "https://api.workos.com/user_management/client_test_123",
    });

    const ragRes = await proxy(
      new NextRequest("http://localhost:3000/api/rag/api/course/journey", {
        headers: {
          authorization: "Bearer valid.jwt.token",
          "x-learner-id": "spoofed",
          "x-learner-sig": "deadbeef",
        },
      }),
    );
    expect(ragRes.status).toBe(200);
    expect(ragRes.headers.get("set-cookie")).toContain("wos-session=");
    expect(ragRes.headers.get("x-middleware-request-x-learner-id")).toBeNull();
    expect(ragRes.headers.get("x-middleware-request-x-learner-sig")).toBeNull();
    expect(ragRes.headers.get("x-middleware-request-authorization")).toBe("Bearer valid.jwt.token");

    const deleteRes = await proxy(
      new NextRequest("http://localhost:3000/api/account/delete", {
        method: "POST",
        headers: {
          authorization: "Bearer valid.jwt.token",
          "x-learner-id": "spoofed",
        },
      }),
    );
    expect(deleteRes.status).toBe(200);
  });

  it("blocks unauthenticated /api/account/* with 401 when neither cookie nor valid Bearer is present", async () => {
    configureWorkosEnv();
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });
    verifyBearerMock.mockResolvedValue(null);

    const res = await proxy(
      new NextRequest("http://localhost:3000/api/account/delete", {
        method: "POST",
        headers: { authorization: "Bearer invalid.token.sig" },
      }),
    );
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({ message: "Authentication required." });
  });
});
