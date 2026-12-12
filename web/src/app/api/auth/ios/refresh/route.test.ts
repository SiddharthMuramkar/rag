// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authenticateWithRefreshTokenMock, saveSessionMock } = vi.hoisted(() => ({
  authenticateWithRefreshTokenMock: vi.fn(),
  saveSessionMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getWorkOS: () => ({
    userManagement: {
      authenticateWithRefreshToken: authenticateWithRefreshTokenMock,
    },
  }),
  saveSession: saveSessionMock,
}));

import { POST } from "./route";

const VALID_PASSWORD = "r".repeat(32);
const FAKE_JWT = `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: 1765509999 })).toString("base64url")}.sig`;

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://diversified.app/auth/callback");
}

function makePost(body: unknown) {
  return new NextRequest("https://diversified.app/api/auth/ios/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  authenticateWithRefreshTokenMock.mockReset();
  saveSessionMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/auth/ios/refresh", () => {
  it("rejects malformed JSON and empty refreshToken with 400", async () => {
    configureWorkosEnv();
    expect((await POST(makePost("{bad"))).status).toBe(400);
    expect((await POST(makePost({ refreshToken: "   " }))).status).toBe(400);
  });

  it("supports RAGBOT_OFFLINE=1 bypass and fails closed with 503 when unconfigured", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    const offRes = await POST(makePost({ refreshToken: "tok" }));
    expect(offRes.status).toBe(200);
    expect(offRes.headers.get("cache-control")).toBe("no-store");

    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");
    expect((await POST(makePost({ refreshToken: "tok" }))).status).toBe(503);
  });

  it("rotates refresh token, updates session cookie, and returns fresh tokens", async () => {
    configureWorkosEnv();
    const authResponse = {
      user: { id: "user_1", email: "sid@example.com", firstName: "Sid", lastName: "M" },
      accessToken: FAKE_JWT,
      refreshToken: "new_refresh_456",
    };
    authenticateWithRefreshTokenMock.mockResolvedValue(authResponse);
    saveSessionMock.mockResolvedValue(undefined);

    const req = makePost({ refreshToken: "old_refresh_123" });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(authenticateWithRefreshTokenMock).toHaveBeenCalledWith({
      clientId: "client_test_123",
      refreshToken: "old_refresh_123",
    });
    expect(saveSessionMock).toHaveBeenCalledWith(authResponse, req);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      user: { id: "user_1", email: "sid@example.com", firstName: "Sid", lastName: "M" },
      accessToken: FAKE_JWT,
      refreshToken: "new_refresh_456",
      expiresAt: 1765509999,
    });
  });

  it("returns 401 for revoked/invalid refresh token and 502 for upstream failures", async () => {
    configureWorkosEnv();
    authenticateWithRefreshTokenMock.mockRejectedValueOnce({ status: 401, name: "OauthException" });
    expect((await POST(makePost({ refreshToken: "revoked" }))).status).toBe(401);

    authenticateWithRefreshTokenMock.mockRejectedValueOnce(new Error("timeout"));
    expect((await POST(makePost({ refreshToken: "err" }))).status).toBe(502);
  });
});
