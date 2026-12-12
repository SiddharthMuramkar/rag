// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createMagicAuthMock, authenticateWithMagicAuthMock, saveSessionMock } = vi.hoisted(() => ({
  createMagicAuthMock: vi.fn(),
  authenticateWithMagicAuthMock: vi.fn(),
  saveSessionMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getWorkOS: () => ({
    userManagement: {
      createMagicAuth: createMagicAuthMock,
      authenticateWithMagicAuth: authenticateWithMagicAuthMock,
    },
  }),
  saveSession: saveSessionMock,
}));

import { POST as sendPost } from "./send/route";
import { POST as verifyPost } from "./verify/route";

const VALID_PASSWORD = "k".repeat(32);

function stubLiveInlineAuthEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("WORKOS_API_KEY", "sk_test_secret_123");
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
}

function makeJsonRequest(url: string, body: unknown, headers?: Record<string, string>) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  createMagicAuthMock.mockReset();
  authenticateWithMagicAuthMock.mockReset();
  saveSessionMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/auth/magic-auth/send", () => {
  it("rejects malformed JSON and invalid emails with 400 and no-store", async () => {
    stubLiveInlineAuthEnv();

    const badJsonRes = await sendPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/send", "{not-json"),
    );
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get("cache-control")).toBe("no-store");

    const badEmailRes = await sendPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/send", { email: "not-an-email" }),
    );
    expect(badEmailRes.status).toBe(400);
    expect(badEmailRes.headers.get("cache-control")).toBe("no-store");
    expect(createMagicAuthMock).not.toHaveBeenCalled();
  });

  it("short-circuits in RAGBOT_OFFLINE=1 mode with sanitized redirectTo", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const res = await sendPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/send", {
        email: "learner@example.com",
        returnTo: "//evil.example/steal",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      ok: true,
      offlineBypass: true,
      redirectTo: "/learn",
    });
    expect(createMagicAuthMock).not.toHaveBeenCalled();
  });

  it("returns 503 when WORKOS_API_KEY is missing", async () => {
    stubLiveInlineAuthEnv();
    vi.stubEnv("WORKOS_API_KEY", "");

    const res = await sendPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/send", {
        email: "learner@example.com",
      }),
    );

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.message).not.toMatch(/WORKOS_API_KEY|WorkOS/i);
    expect(createMagicAuthMock).not.toHaveBeenCalled();
  });

  it("calls createMagicAuth and never leaks the generated code or id to the client", async () => {
    stubLiveInlineAuthEnv();
    createMagicAuthMock.mockResolvedValue({
      id: "magic_auth_secret_id",
      userId: "user_123",
      email: "learner@example.com",
      code: "482910",
      expiresAt: "2026-12-11T09:00:00Z",
    });

    const res = await sendPost(
      makeJsonRequest(
        "http://localhost:3000/api/auth/magic-auth/send",
        { email: "  Learner@Example.com  ", returnTo: "/learn/valuation" },
        {
          "x-forwarded-for": "203.0.113.10, 10.0.0.1",
          "user-agent": "DiversifiedTestBrowser/1.0",
        },
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(createMagicAuthMock).toHaveBeenCalledWith({
      email: "learner@example.com",
      ipAddress: "203.0.113.10",
      userAgent: "DiversifiedTestBrowser/1.0",
    });

    const json = await res.json();
    expect(json).toEqual({ ok: true });
    expect(JSON.stringify(json)).not.toContain("482910");
    expect(JSON.stringify(json)).not.toContain("magic_auth_secret_id");
  });

  it("maps WorkOS rate-limit and sign-up restriction errors cleanly", async () => {
    stubLiveInlineAuthEnv();
    createMagicAuthMock.mockRejectedValueOnce({
      name: "RateLimitExceededException",
      status: 429,
      code: "rate_limit_exceeded",
    });

    const rateRes = await sendPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/send", {
        email: "learner@example.com",
      }),
    );
    expect(rateRes.status).toBe(429);
    expect(await rateRes.json()).toMatchObject({ code: "rate_limited" });

    createMagicAuthMock.mockRejectedValueOnce({
      status: 403,
      rawData: { code: "sign_up_disabled" },
    });

    const blockedRes = await sendPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/send", {
        email: "learner@example.com",
      }),
    );
    expect(blockedRes.status).toBe(403);
    expect(await blockedRes.json()).toMatchObject({ code: "sign_up_disabled" });
  });
});

describe("POST /api/auth/magic-auth/verify", () => {
  it("rejects non-6-digit codes with 400", async () => {
    stubLiveInlineAuthEnv();

    const res = await verifyPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/verify", {
        email: "learner@example.com",
        code: "1234",
      }),
    );

    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(authenticateWithMagicAuthMock).not.toHaveBeenCalled();
  });

  it("authenticates 6-digit code, saves WorkOS session cookie, and returns sanitized redirectTo", async () => {
    stubLiveInlineAuthEnv();
    const fakeAuthResponse = {
      user: { id: "user_123", email: "learner@example.com" },
      accessToken: "jwt.access.token",
      refreshToken: "refresh_token_123",
      authenticationMethod: "MagicAuth",
    };
    authenticateWithMagicAuthMock.mockResolvedValue(fakeAuthResponse);
    saveSessionMock.mockResolvedValue(undefined);

    const req = makeJsonRequest(
      "http://localhost:3000/api/auth/magic-auth/verify",
      {
        email: "Learner@Example.com",
        code: "482-910",
        returnTo: "/learn/valuation?lesson=val-01",
      },
      {
        "x-real-ip": "198.51.100.7",
        "user-agent": "DiversifiedTestBrowser/1.0",
      },
    );

    const res = await verifyPost(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(authenticateWithMagicAuthMock).toHaveBeenCalledWith({
      clientId: "client_test_123",
      email: "learner@example.com",
      code: "482910",
      ipAddress: "198.51.100.7",
      userAgent: "DiversifiedTestBrowser/1.0",
    });
    expect(saveSessionMock).toHaveBeenCalledWith(fakeAuthResponse, req);
    expect(await res.json()).toEqual({
      ok: true,
      redirectTo: "/learn/valuation?lesson=val-01",
    });
  });

  it("blocks open-redirect and auth-loop returnTo paths during verify", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const res = await verifyPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/verify", {
        email: "learner@example.com",
        code: "482910",
        returnTo: "/api/auth/magic-auth/send",
      }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, redirectTo: "/learn" });
  });

  it("maps expired or invalid OTP codes to 401 without calling saveSession", async () => {
    stubLiveInlineAuthEnv();
    authenticateWithMagicAuthMock.mockRejectedValue({
      name: "OauthException",
      status: 400,
      error: "invalid_one_time_code",
      message: "Invalid code",
    });

    const res = await verifyPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/verify", {
        email: "learner@example.com",
        code: "000000",
      }),
    );

    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      code: "invalid_code",
      message:
        "That 6-digit code isn’t valid or has expired. Check your latest email or request a new code.",
    });
    expect(saveSessionMock).not.toHaveBeenCalled();
  });

  it("returns sanitized 503 on verify when WORKOS_API_KEY is missing without leaking env var names", async () => {
    stubLiveInlineAuthEnv();
    vi.stubEnv("WORKOS_API_KEY", "");

    const res = await verifyPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/verify", {
        email: "learner@example.com",
        code: "123456",
      }),
    );

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.message).not.toMatch(/WORKOS_API_KEY|WorkOS/i);

    const badJson = await verifyPost(
      makeJsonRequest("http://localhost:3000/api/auth/magic-auth/verify", "{bad-json"),
    );
    expect(badJson.status).toBe(400);
  });
});
