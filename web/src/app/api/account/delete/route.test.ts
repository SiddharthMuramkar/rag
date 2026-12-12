// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  withAuthMock,
  verifyBearerMock,
  getUserIdentitiesMock,
  listSessionsMock,
  revokeSessionMock,
  deleteUserMock,
  exchangeAppleCodeMock,
  revokeAppleTokenMock,
} = vi.hoisted(() => ({
  withAuthMock: vi.fn(),
  verifyBearerMock: vi.fn(),
  getUserIdentitiesMock: vi.fn(),
  listSessionsMock: vi.fn(),
  revokeSessionMock: vi.fn(),
  deleteUserMock: vi.fn(),
  exchangeAppleCodeMock: vi.fn(),
  revokeAppleTokenMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
  getWorkOS: () => ({
    userManagement: {
      getUserIdentities: getUserIdentitiesMock,
      listSessions: listSessionsMock,
      revokeSession: revokeSessionMock,
      deleteUser: deleteUserMock,
    },
  }),
}));

vi.mock("@/lib/auth/bearer", () => ({
  verifyWorkosBearerToken: verifyBearerMock,
}));

vi.mock("@/lib/auth/appleRevoke", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/appleRevoke")>();
  return {
    ...actual,
    exchangeAppleAuthorizationCode: exchangeAppleCodeMock,
    revokeAppleToken: revokeAppleTokenMock,
  };
});

import { AppleRevokeError } from "@/lib/auth/appleRevoke";
import { POST } from "./route";

const VALID_PASSWORD = "d".repeat(32);

function configureLiveEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("WORKOS_API_KEY", "sk_test_123");
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://diversified.app/auth/callback");
  vi.stubEnv("RAGBOT_API_URL", "http://backend.test:9000");
  vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-test-secret");
}

function makeDeleteRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("https://diversified.app/api/account/delete", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  withAuthMock.mockReset();
  verifyBearerMock.mockReset();
  getUserIdentitiesMock.mockReset();
  listSessionsMock.mockReset();
  revokeSessionMock.mockReset();
  deleteUserMock.mockReset();
  exchangeAppleCodeMock.mockReset();
  revokeAppleTokenMock.mockReset();

  verifyBearerMock.mockResolvedValue(null);
  getUserIdentitiesMock.mockResolvedValue([]);
  listSessionsMock.mockResolvedValue({ data: [] });
  revokeSessionMock.mockResolvedValue(undefined);
  deleteUserMock.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/account/delete", () => {
  it("requires valid JSON and literal confirm: DELETE", async () => {
    configureLiveEnv();
    expect((await POST(makeDeleteRequest("{bad"))).status).toBe(400);
    expect((await POST(makeDeleteRequest({ confirm: "yes" }))).status).toBe(400);
  });

  it("handles offline mode deletion and aborts on backend failure", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_API_URL", "http://backend.test:9000");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ deleted: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response("err", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);

    const okRes = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    await expect(okRes.json()).resolves.toMatchObject({ ok: true, deleted: true });

    const failRes = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(failRes.status).toBe(503);
  });

  it("returns 503 when WORKOS_API_KEY is missing and 401 when unauthenticated", async () => {
    configureLiveEnv();
    vi.stubEnv("WORKOS_API_KEY", "");
    expect((await POST(makeDeleteRequest({ confirm: "DELETE" }))).status).toBe(503);

    configureLiveEnv();
    withAuthMock.mockResolvedValue({ user: null });
    expect((await POST(makeDeleteRequest({ confirm: "DELETE" }))).status).toBe(401);
  });

  it("executes full 5-step deletion for non-Apple user via cookie or Bearer, revoking sessions & deleting FastAPI FIRST", async () => {
    configureLiveEnv();
    withAuthMock.mockRejectedValueOnce(new Error("no cookie"));
    verifyBearerMock.mockResolvedValueOnce({
      userId: "user_google_1",
      sessionId: "sess_1",
      exp: 9_999_999_999,
      iss: "https://api.workos.com/user_management/client_test_123",
    });
    getUserIdentitiesMock.mockResolvedValueOnce([{ provider: "GoogleOAuth", idpId: "g1" }]);
    listSessionsMock.mockResolvedValueOnce({ data: [{ id: "sess_1" }, { id: "sess_2" }] });
    revokeSessionMock
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("already expired"));

    const callOrder: string[] = [];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      callOrder.push(`fetch:${String(url)}`);
      return new Response(JSON.stringify({ deleted: true }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    deleteUserMock.mockImplementation(async () => {
      callOrder.push("workos:deleteUser");
    });

    const res = await POST(
      makeDeleteRequest(
        { confirm: "DELETE" },
        {
          authorization: "Bearer valid.jwt.token",
          cookie: "wos-session=abc; wos-auth-verifier-1234=xyz",
        },
      ),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toEqual({ ok: true, deleted: true });
    expect(callOrder).toEqual([
      "fetch:http://backend.test:9000/api/account/delete",
      "workos:deleteUser",
    ]);
    expect(revokeSessionMock).toHaveBeenCalledTimes(2);
    expect(deleteUserMock).toHaveBeenCalledWith("user_google_1");
    expect(res.headers.getSetCookie().join("\n")).toContain("wos-session=;");
  });

  it("aborts BEFORE deleting WorkOS user if FastAPI backend deletion fails (zero orphaned PII)", async () => {
    configureLiveEnv();
    withAuthMock.mockResolvedValue({ user: { id: "user_2" } });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValue(new Response("db down", { status: 502 })),
    );

    const res = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(res.status).toBe(503);
    await expect(res.json()).resolves.toMatchObject({ ok: false, code: "backend_delete_failed" });
    expect(revokeSessionMock).not.toHaveBeenCalled();
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  it("returns 409 apple_reauth_required when AppleOAuth user has no stored refresh token and no authorization code", async () => {
    configureLiveEnv();
    withAuthMock.mockResolvedValue({ user: { id: "user_apple_no_tok" } });
    getUserIdentitiesMock.mockResolvedValueOnce([{ provider: "AppleOAuth", idpId: "a1" }]);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ found: false, refresh_token: null }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ ok: false, code: "apple_reauth_required" });
    expect(deleteUserMock).not.toHaveBeenCalled();
  });

  it("revokes stored Apple refresh token OR exchanges fresh appleAuthorizationCode before deleting user", async () => {
    configureLiveEnv();
    withAuthMock.mockResolvedValue({ user: { id: "user_apple_stored" } });
    getUserIdentitiesMock.mockResolvedValueOnce([{ provider: "AppleOAuth", idpId: "a1" }]);
    revokeAppleTokenMock.mockResolvedValueOnce({ revoked: true });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ found: true, refresh_token: "stored_apple_refresh" }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const storedRes = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(storedRes.status).toBe(200);
    expect(revokeAppleTokenMock).toHaveBeenCalledWith("stored_apple_refresh", {
      tokenTypeHint: "refresh_token",
    });

    // Now test fresh appleAuthorizationCode path
    getUserIdentitiesMock.mockResolvedValueOnce([{ provider: "AppleOAuth", idpId: "a2" }]);
    exchangeAppleCodeMock.mockResolvedValueOnce({
      refreshToken: "fresh_apple_refresh",
      accessToken: "fresh_apple_access",
    });
    revokeAppleTokenMock.mockResolvedValueOnce({ revoked: true });

    const fetchMock2 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ found: false }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock2);

    const codeRes = await POST(
      makeDeleteRequest({ confirm: "DELETE", appleAuthorizationCode: "apple_code_xyz" }),
    );
    expect(codeRes.status).toBe(200);
    expect(exchangeAppleCodeMock).toHaveBeenCalledWith("apple_code_xyz");
    expect(revokeAppleTokenMock).toHaveBeenCalledWith("fresh_apple_refresh", {
      tokenTypeHint: "refresh_token",
    });
  });

  it("aborts if Apple revocation fails and treats WorkOS deleteUser 404 as idempotent success", async () => {
    configureLiveEnv();
    withAuthMock.mockResolvedValue({ user: { id: "user_apple_fail" } });
    getUserIdentitiesMock.mockResolvedValueOnce([{ provider: "AppleOAuth", idpId: "a3" }]);
    revokeAppleTokenMock.mockRejectedValueOnce(
      new AppleRevokeError("apple_revoke_failed", "Apple error", 400),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(JSON.stringify({ found: true, refresh_token: "tok" }), { status: 200 }),
      ),
    );

    const revokeFail = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(revokeFail.status).toBe(503);
    expect(deleteUserMock).not.toHaveBeenCalled();

    // Now test 404 idempotent deleteUser
    getUserIdentitiesMock.mockResolvedValueOnce([]);
    deleteUserMock.mockRejectedValueOnce({ status: 404, name: "NotFoundException" });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(JSON.stringify({ deleted: true }), { status: 200 }),
      ),
    );
    const idempotentRes = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(idempotentRes.status).toBe(200);
    await expect(idempotentRes.json()).resolves.toEqual({ ok: true, deleted: true });

    // Unexpected 500 from deleteUser returns 502
    getUserIdentitiesMock.mockResolvedValueOnce([]);
    deleteUserMock.mockRejectedValueOnce(new Error("WorkOS 500"));
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        new Response(JSON.stringify({ deleted: true }), { status: 200 }),
      ),
    );
    const errRes = await POST(makeDeleteRequest({ confirm: "DELETE" }));
    expect(errRes.status).toBe(502);
  });
});
