// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSignInUrlMock } = vi.hoisted(() => ({
  getSignInUrlMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getSignInUrl: getSignInUrlMock,
}));

import { POST } from "./route";

const VALID_PASSWORD = "g".repeat(32);

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
}

function makePostRequest(url: string, body?: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body:
      body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  getSignInUrlMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/auth/google", () => {
  it("short-circuits straight to sanitized dashboard path when RAGBOT_OFFLINE=1", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const res = await POST(
      makePostRequest("http://localhost:3000/api/auth/google", {
        returnTo: "/learn/valuation",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toEqual({
      ok: true,
      offlineBypass: true,
      url: "/learn/valuation",
    });
    expect(getSignInUrlMock).not.toHaveBeenCalled();
  });

  it("returns 503 with friendly message when WorkOS env is unconfigured", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const res = await POST(makePostRequest("http://localhost:3000/api/auth/google"));

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("auth_unconfigured");
    expect(body.message).not.toMatch(/WorkOS|WORKOS_/i);
    expect(getSignInUrlMock).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and invalid body shapes with 400", async () => {
    configureWorkosEnv();

    const badJson = await POST(
      makePostRequest("http://localhost:3000/api/auth/google", "{not-json"),
    );
    expect(badJson.status).toBe(400);
    expect(badJson.headers.get("cache-control")).toBe("no-store");

    const badShape = await POST(
      makePostRequest("http://localhost:3000/api/auth/google", { returnTo: 12345 }),
    );
    expect(badShape.status).toBe(400);
    expect(getSignInUrlMock).not.toHaveBeenCalled();
  });

  it("starts WorkOS sign-in with provider=GoogleOAuth, strips screen_hint, and defaults returnTo to /learn", async () => {
    configureWorkosEnv();
    getSignInUrlMock.mockResolvedValue(
      "https://api.workos.com/user_management/authorize?provider=authkit&client_id=client_test_123&redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fauth%2Fcallback&response_type=code&state=sealed_123&code_challenge=chal_1&code_challenge_method=S256&screen_hint=sign-in",
    );

    const res = await POST(
      makePostRequest("http://localhost:3000/api/auth/google", {
        returnTo: "//evil.example/phish",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getSignInUrlMock).toHaveBeenCalledWith({ returnTo: "/learn" });

    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.provider).toBe("GoogleOAuth");

    const redirectUrl = new URL(body.url);
    expect(redirectUrl.searchParams.get("provider")).toBe("GoogleOAuth");
    expect(redirectUrl.searchParams.get("screen_hint")).toBeNull();
    expect(redirectUrl.searchParams.get("state")).toBe("sealed_123");
    expect(redirectUrl.searchParams.get("code_challenge")).toBe("chal_1");
  });

  it("passes dynamic preview redirectUri on Vercel Preview hosts", async () => {
    configureWorkosEnv();
    vi.stubEnv("VERCEL_ENV", "preview");
    getSignInUrlMock.mockResolvedValue(
      "https://api.workos.com/user_management/authorize?provider=authkit&state=preview_state",
    );

    const res = await POST(
      makePostRequest("https://ragbot-git-workos-acme-ef4b.vercel.app/api/auth/google", {
        returnTo: "/learn",
      }),
    );

    expect(res.status).toBe(200);
    expect(getSignInUrlMock).toHaveBeenCalledWith({
      returnTo: "/learn",
      redirectUri: "https://ragbot-git-workos-acme-ef4b.vercel.app/auth/callback",
    });
    const body = await res.json();
    expect(new URL(body.url).searchParams.get("provider")).toBe("GoogleOAuth");
  });

  it("returns 502 with friendly error when getSignInUrl throws", async () => {
    configureWorkosEnv();
    getSignInUrlMock.mockRejectedValue(new Error("WorkOS upstream timeout"));

    const res = await POST(makePostRequest("http://localhost:3000/api/auth/google"));

    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("oauth_failed");
    expect(body.message).toMatch(/couldn’t start Google sign-in/i);
    expect(body.message).not.toMatch(/WorkOS|upstream/i);
  });
});
