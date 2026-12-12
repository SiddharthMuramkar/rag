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

const VALID_PASSWORD = "a".repeat(32);

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
}

function makePost(url: string, body?: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  getSignInUrlMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/auth/apple", () => {
  it("short-circuits in RAGBOT_OFFLINE=1 mode with sanitized returnTo", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    const res = await POST(
      makePost("http://localhost:3000/api/auth/apple", { returnTo: "/learn/accounting" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toEqual({
      ok: true,
      offlineBypass: true,
      url: "/learn/accounting",
    });
    expect(getSignInUrlMock).not.toHaveBeenCalled();
  });

  it("returns 503 when WorkOS env is missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const res = await POST(makePost("http://localhost:3000/api/auth/apple"));
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.json()).resolves.toMatchObject({ ok: false, code: "auth_unconfigured" });
  });

  it("rejects malformed JSON and invalid body shapes with 400", async () => {
    configureWorkosEnv();
    expect((await POST(makePost("http://localhost:3000/api/auth/apple", "{bad"))).status).toBe(400);
    expect(
      (await POST(makePost("http://localhost:3000/api/auth/apple", { returnTo: 999 }))).status,
    ).toBe(400);
  });

  it("starts WorkOS sign-in with provider=AppleOAuth, strips screen_hint, and honors preview redirectUri", async () => {
    configureWorkosEnv();
    vi.stubEnv("VERCEL_ENV", "preview");
    getSignInUrlMock.mockResolvedValue(
      "https://api.workos.com/user_management/authorize?provider=authkit&screen_hint=sign-in&state=s1",
    );

    const res = await POST(
      makePost("https://ragbot-git-ios-acme.vercel.app/api/auth/apple", {
        returnTo: "//evil.example",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getSignInUrlMock).toHaveBeenCalledWith({
      returnTo: "/learn",
      redirectUri: "https://ragbot-git-ios-acme.vercel.app/auth/callback",
    });
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.provider).toBe("AppleOAuth");
    const parsedUrl = new URL(body.url);
    expect(parsedUrl.searchParams.get("provider")).toBe("AppleOAuth");
    expect(parsedUrl.searchParams.get("screen_hint")).toBeNull();
  });

  it("returns 502 with Apple-friendly error message when getSignInUrl throws", async () => {
    configureWorkosEnv();
    getSignInUrlMock.mockRejectedValue(new Error("WorkOS failed"));

    const res = await POST(makePost("http://localhost:3000/api/auth/apple"));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.code).toBe("oauth_failed");
    expect(body.message).toMatch(/Apple sign-in/i);
    expect(body.message).not.toMatch(/WorkOS/i);
  });
});
