// @vitest-environment node
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authenticateWithCodeMock, saveSessionMock } = vi.hoisted(() => ({
  authenticateWithCodeMock: vi.fn(),
  saveSessionMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getWorkOS: () => ({
    userManagement: {
      authenticateWithCode: authenticateWithCodeMock,
    },
  }),
  saveSession: saveSessionMock,
}));

import { POST } from "./route";

const VALID_PASSWORD = "e".repeat(32);
const VALID_VERIFIER = "v".repeat(64);
const FAKE_JWT = `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify({ exp: 1765503600 })).toString("base64url")}.sig`;

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://diversified.app/auth/callback");
  vi.stubEnv("RAGBOT_API_URL", "http://backend.test:9000");
  vi.stubEnv("RAGBOT_BFF_HMAC_SECRET", "bff-secret");
}

function makePost(body: unknown) {
  return new NextRequest("https://diversified.app/api/auth/ios/exchange", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.1",
      "user-agent": "Diversified-iOS/2.0",
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  authenticateWithCodeMock.mockReset();
  saveSessionMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/auth/ios/exchange", () => {
  it("validates JSON and PKCE codeVerifier bounds", async () => {
    configureWorkosEnv();
    expect((await POST(makePost("{bad-json"))).status).toBe(400);
    expect((await POST(makePost({ code: "abc", codeVerifier: "too-short" }))).status).toBe(400);
    expect(authenticateWithCodeMock).not.toHaveBeenCalled();
  });

  it("supports RAGBOT_OFFLINE=1 bypass", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    const res = await POST(
      makePost({ code: "offline-code", codeVerifier: VALID_VERIFIER, returnTo: "/learn/valuation" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      ok: true,
      offlineBypass: true,
      redirectTo: "/learn/valuation",
      user: { id: "offline-learner" },
    });
  });

  it("returns 503 when WorkOS is not configured", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const res = await POST(makePost({ code: "code_1", codeVerifier: VALID_VERIFIER }));
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("exchanges PKCE code, stores Apple refresh token via HMAC backend call, saves session cookie, and returns tokens", async () => {
    configureWorkosEnv();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const authResponse = {
      user: {
        id: "user_apple_1",
        email: "relay@privaterelay.appleid.com",
        firstName: "Aswath",
        lastName: null,
      },
      accessToken: FAKE_JWT,
      refreshToken: "wos_refresh_123",
      authenticationMethod: "AppleOAuth",
      oauthTokens: {
        accessToken: "apple_access",
        refreshToken: "apple_refresh_secret",
        expiresAt: 1765503600,
        scopes: ["email"],
      },
    };
    authenticateWithCodeMock.mockResolvedValue(authResponse);
    saveSessionMock.mockResolvedValue(undefined);

    const req = makePost({
      code: "workos_code_abc",
      codeVerifier: VALID_VERIFIER,
      returnTo: "/learn/accounting",
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(authenticateWithCodeMock).toHaveBeenCalledWith({
      clientId: "client_test_123",
      code: "workos_code_abc",
      codeVerifier: VALID_VERIFIER,
      ipAddress: "198.51.100.1",
      userAgent: "Diversified-iOS/2.0",
    });
    expect(saveSessionMock).toHaveBeenCalledWith(authResponse, req);

    // Verified HMAC-signed Apple refresh token storage call
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://backend.test:9000/api/mobile/oauth-token");
    const headers = new Headers(init?.headers);
    expect(headers.get("x-learner-id")).toBe("user_apple_1");
    expect(headers.get("x-learner-sig")).toBe(
      createHmac("sha256", "bff-secret").update("user_apple_1").digest("hex"),
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      action: "save",
      provider: "AppleOAuth",
      refresh_token: "apple_refresh_secret",
    });

    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      redirectTo: "/learn/accounting",
      user: {
        id: "user_apple_1",
        email: "relay@privaterelay.appleid.com",
        firstName: "Aswath",
        lastName: null,
      },
      authenticationMethod: "AppleOAuth",
      accessToken: FAKE_JWT,
      refreshToken: "wos_refresh_123",
      expiresAt: 1765503600,
    });
  });

  it("maps OAuth rejection to 401 and unexpected errors to 502", async () => {
    configureWorkosEnv();
    authenticateWithCodeMock.mockRejectedValueOnce({ name: "OauthException", status: 400 });
    const rejected = await POST(makePost({ code: "bad", codeVerifier: VALID_VERIFIER }));
    expect(rejected.status).toBe(401);
    expect(saveSessionMock).not.toHaveBeenCalled();

    authenticateWithCodeMock.mockRejectedValueOnce(new Error("upstream 500"));
    const upstreamErr = await POST(makePost({ code: "err", codeVerifier: VALID_VERIFIER }));
    expect(upstreamErr.status).toBe(502);
  });
});
