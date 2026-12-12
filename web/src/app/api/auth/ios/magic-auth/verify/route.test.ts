// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authenticateWithMagicAuthMock, saveSessionMock } = vi.hoisted(() => ({
  authenticateWithMagicAuthMock: vi.fn(),
  saveSessionMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getWorkOS: () => ({
    userManagement: {
      authenticateWithMagicAuth: authenticateWithMagicAuthMock,
    },
  }),
  saveSession: saveSessionMock,
}));

import { POST } from "./route";

const VALID_PASSWORD = "m".repeat(32);
const FAKE_JWT = `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: 1765511111 })).toString("base64url")}.sig`;

function configureLiveEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("WORKOS_API_KEY", "sk_test_123");
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://diversified.app/auth/callback");
}

function makePost(body: unknown) {
  return new NextRequest("https://diversified.app/api/auth/ios/magic-auth/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  authenticateWithMagicAuthMock.mockReset();
  saveSessionMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/auth/ios/magic-auth/verify", () => {
  it("validates JSON, email, and 6-digit code", async () => {
    configureLiveEnv();
    expect((await POST(makePost("{bad"))).status).toBe(400);
    expect((await POST(makePost({ email: "bad", code: "123" }))).status).toBe(400);
  });

  it("supports offline bypass and hides WORKOS_API_KEY in 503 unconfigured response", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    const offRes = await POST(
      makePost({ email: "a@b.com", code: "123456", returnTo: "/learn/accounting" }),
    );
    expect(offRes.status).toBe(200);
    expect(offRes.headers.get("cache-control")).toBe("no-store");

    configureLiveEnv();
    vi.stubEnv("WORKOS_API_KEY", "");
    const unconfRes = await POST(makePost({ email: "a@b.com", code: "123456" }));
    expect(unconfRes.status).toBe(503);
    const unconfBody = await unconfRes.json();
    expect(unconfBody.message).not.toMatch(/WORKOS_API_KEY|WorkOS/i);
  });

  it("verifies OTP, saves session cookie, and returns tokens + user", async () => {
    configureLiveEnv();
    const authResponse = {
      user: { id: "user_otp_1", email: "learner@example.com", firstName: null, lastName: null },
      accessToken: FAKE_JWT,
      refreshToken: "refresh_otp_1",
      authenticationMethod: "MagicAuth",
    };
    authenticateWithMagicAuthMock.mockResolvedValue(authResponse);
    saveSessionMock.mockResolvedValue(undefined);

    const req = makePost({
      email: "Learner@Example.com",
      code: "123-456",
      returnTo: "/learn/valuation",
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(authenticateWithMagicAuthMock).toHaveBeenCalledWith({
      clientId: "client_test_123",
      email: "learner@example.com",
      code: "123456",
    });
    expect(saveSessionMock).toHaveBeenCalledWith(authResponse, req);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      redirectTo: "/learn/valuation",
      user: { id: "user_otp_1", email: "learner@example.com", firstName: null, lastName: null },
      authenticationMethod: "MagicAuth",
      accessToken: FAKE_JWT,
      refreshToken: "refresh_otp_1",
      expiresAt: 1765511111,
    });
  });

  it("maps invalid OTP errors to 401 cleanly", async () => {
    configureLiveEnv();
    authenticateWithMagicAuthMock.mockRejectedValue({
      name: "OauthException",
      status: 400,
      error: "invalid_one_time_code",
    });

    const res = await POST(makePost({ email: "a@b.com", code: "000000" }));
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toMatchObject({ ok: false, code: "invalid_code" });
  });
});
