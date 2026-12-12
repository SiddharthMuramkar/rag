// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { withAuthMock, revokeSessionMock, verifyBearerMock } = vi.hoisted(() => ({
  withAuthMock: vi.fn(),
  revokeSessionMock: vi.fn(),
  verifyBearerMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
  getWorkOS: () => ({
    userManagement: {
      revokeSession: revokeSessionMock,
    },
  }),
}));

vi.mock("@/lib/auth/bearer", () => ({
  verifyWorkosBearerToken: verifyBearerMock,
}));

import { POST } from "./route";

const VALID_PASSWORD = "s".repeat(32);

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://diversified.app/auth/callback");
}

beforeEach(() => {
  withAuthMock.mockReset();
  revokeSessionMock.mockReset();
  verifyBearerMock.mockReset();
  verifyBearerMock.mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/auth/sign-out", () => {
  it("revokes WorkOS session from cookie auth and expires wos-session + wos-auth-verifier* cookies without redirect", async () => {
    configureWorkosEnv();
    withAuthMock.mockResolvedValue({
      user: { id: "user_1", email: "sid@example.com" },
      sessionId: "sess_cookie_1",
    });
    revokeSessionMock.mockResolvedValue(undefined);

    const req = new NextRequest("https://diversified.app/api/auth/sign-out", {
      method: "POST",
      headers: {
        cookie: "wos-session=sealed; wos-auth-verifier-deadbeef=pkce",
      },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(revokeSessionMock).toHaveBeenCalledWith({ sessionId: "sess_cookie_1" });
    await expect(res.json()).resolves.toEqual({ ok: true, signedOut: true, revoked: true });

    const setCookies = res.headers.getSetCookie().join("\n");
    expect(setCookies).toContain("wos-session=;");
    expect(setCookies).toContain("wos-auth-verifier-deadbeef=;");
    expect(setCookies).toContain("diversified_offline_mock=;");
  });

  it("revokes WorkOS session via Bearer JWT sid when withAuth throws or has no cookie", async () => {
    configureWorkosEnv();
    withAuthMock.mockRejectedValueOnce(new Error("no middleware"));
    verifyBearerMock.mockResolvedValueOnce({
      userId: "user_ios",
      sessionId: "sess_bearer_9",
      exp: 9_999_999_999,
      iss: "https://api.workos.com/user_management/client_test_123",
    });
    revokeSessionMock.mockResolvedValue(undefined);

    const req = new NextRequest("http://localhost:3000/api/auth/sign-out", {
      method: "POST",
      headers: {
        authorization: "Bearer valid.jwt.sig",
        "x-forwarded-proto": "https",
      },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(revokeSessionMock).toHaveBeenCalledWith({ sessionId: "sess_bearer_9" });
    await expect(res.json()).resolves.toEqual({ ok: true, signedOut: true, revoked: true });
  });

  it("still clears cookies cleanly when offline or when revokeSession throws", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    const offRes = await POST(
      new NextRequest("http://localhost:3000/api/auth/sign-out", { method: "POST" }),
    );
    expect(offRes.status).toBe(200);
    await expect(offRes.json()).resolves.toEqual({ ok: true, signedOut: true, revoked: false });
    expect(revokeSessionMock).not.toHaveBeenCalled();

    configureWorkosEnv();
    withAuthMock.mockResolvedValue({ user: { id: "u1" }, sessionId: "sess_expired" });
    revokeSessionMock.mockRejectedValue(new Error("already revoked"));
    const errRes = await POST(
      new NextRequest("http://localhost:3000/api/auth/sign-out", { method: "POST" }),
    );
    expect(errRes.status).toBe(200);
    await expect(errRes.json()).resolves.toEqual({ ok: true, signedOut: true, revoked: false });
  });
});
