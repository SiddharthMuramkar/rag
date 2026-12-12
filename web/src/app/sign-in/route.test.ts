// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSignInUrlMock, getSignUpUrlMock } = vi.hoisted(() => ({
  getSignInUrlMock: vi.fn(),
  getSignUpUrlMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getSignInUrl: getSignInUrlMock,
  getSignUpUrl: getSignUpUrlMock,
}));

import { GET as signInGet } from "./route";
import { GET as signUpGet } from "@/app/sign-up/route";

const VALID_PASSWORD = "d".repeat(32);

beforeEach(() => {
  getSignInUrlMock.mockReset();
  getSignUpUrlMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Auth initiation route handlers (/sign-in, /sign-up)", () => {
  it("redirects straight to sanitized returnTo with no-store when RAGBOT_OFFLINE=1", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const res = await signInGet(
      new NextRequest("http://localhost:3000/sign-in?returnTo=%2Flearn%2Fvaluation"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/learn/valuation");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getSignInUrlMock).not.toHaveBeenCalled();
  });

  it("redirects to /login?error=auth_unconfigured when WorkOS env is missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const res = await signUpGet(new NextRequest("http://localhost:3000/sign-up"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=auth_unconfigured");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(getSignUpUrlMock).not.toHaveBeenCalled();
  });

  it("delegates to getSignInUrl/getSignUpUrl with sanitized returnTo", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    getSignInUrlMock.mockResolvedValue("https://api.workos.com/user_management/authorize?x=1");
    getSignUpUrlMock.mockResolvedValue("https://api.workos.com/user_management/authorize?x=2");

    const signInRes = await signInGet(
      new NextRequest("http://localhost:3000/sign-in?returnTo=%2F%2Fevil.example"),
    );
    expect(getSignInUrlMock).toHaveBeenCalledWith({ returnTo: "/learn" });
    expect(signInRes.status).toBe(307);
    expect(signInRes.headers.get("location")).toBe(
      "https://api.workos.com/user_management/authorize?x=1",
    );
    expect(signInRes.headers.get("cache-control")).toBe("no-store");

    const signUpRes = await signUpGet(
      new NextRequest("http://localhost:3000/sign-up?returnTo=%2Flearn%2Faccounting"),
    );
    expect(getSignUpUrlMock).toHaveBeenCalledWith({ returnTo: "/learn/accounting" });
    expect(signUpRes.status).toBe(307);
    expect(signUpRes.headers.get("location")).toBe(
      "https://api.workos.com/user_management/authorize?x=2",
    );
  });

  it("overrides redirectUri to match the active Vercel Preview host", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv(
      "NEXT_PUBLIC_WORKOS_REDIRECT_URI",
      "https://ragbot-psi-eight.vercel.app/auth/callback",
    );
    getSignInUrlMock.mockResolvedValue("https://api.workos.com/user_management/authorize?preview=1");

    const res = await signInGet(
      new NextRequest("https://ragbot-git-workos-acme-ef4b.vercel.app/sign-in?returnTo=%2Flearn"),
    );

    expect(getSignInUrlMock).toHaveBeenCalledWith({
      returnTo: "/learn",
      redirectUri: "https://ragbot-git-workos-acme-ef4b.vercel.app/auth/callback",
    });
    expect(res.status).toBe(307);
  });

  it("rewrites authorization URL to provider=GoogleOAuth and strips screen_hint when requested", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    getSignInUrlMock.mockResolvedValue(
      "https://api.workos.com/user_management/authorize?provider=authkit&screen_hint=sign-in&state=sealed_g",
    );

    const res = await signInGet(
      new NextRequest("http://localhost:3000/sign-in?provider=GoogleOAuth&returnTo=%2Flearn"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const location = new URL(res.headers.get("location")!);
    expect(location.searchParams.get("provider")).toBe("GoogleOAuth");
    expect(location.searchParams.get("screen_hint")).toBeNull();
    expect(location.searchParams.get("state")).toBe("sealed_g");
  });

  it("redirects to /login?error=oauth_failed if getSignInUrl throws", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    getSignInUrlMock.mockRejectedValue(new Error("upstream failure"));

    const res = await signInGet(
      new NextRequest("http://localhost:3000/sign-in?provider=GoogleOAuth"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=oauth_failed");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("supports provider=apple, provider=google, and provider=AppleOAuth on /sign-in", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    getSignInUrlMock.mockResolvedValue(
      "https://api.workos.com/user_management/authorize?provider=authkit&screen_hint=sign-in&state=s1",
    );

    const appleShort = await signInGet(new NextRequest("http://localhost:3000/sign-in?provider=apple"));
    expect(new URL(appleShort.headers.get("location")!).searchParams.get("provider")).toBe("AppleOAuth");

    const appleFull = await signInGet(
      new NextRequest("http://localhost:3000/sign-in?provider=AppleOAuth"),
    );
    expect(new URL(appleFull.headers.get("location")!).searchParams.get("provider")).toBe("AppleOAuth");

    const googleShort = await signInGet(
      new NextRequest("http://localhost:3000/sign-in?provider=google"),
    );
    expect(new URL(googleShort.headers.get("location")!).searchParams.get("provider")).toBe("GoogleOAuth");
  });

  it("redirects /sign-up to /login?error=oauth_failed if getSignUpUrl throws", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
    getSignUpUrlMock.mockRejectedValue(new Error("upstream failure"));

    const res = await signUpGet(new NextRequest("http://localhost:3000/sign-up"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=oauth_failed");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
