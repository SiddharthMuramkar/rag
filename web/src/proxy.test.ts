// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authkitMock, handleAuthkitProxyMock } = vi.hoisted(() => ({
  authkitMock: vi.fn(),
  handleAuthkitProxyMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  authkit: authkitMock,
  handleAuthkitProxy: handleAuthkitProxyMock,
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
});
