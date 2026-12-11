// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { handleAuthOptionsRef, handleCallbackMock } = vi.hoisted(() => ({
  handleAuthOptionsRef: {
    current: null as null | {
      returnPathname?: string;
      onError?: (params: { error?: unknown; request: NextRequest }) => Response | Promise<Response>;
    },
  },
  handleCallbackMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  handleAuth: vi.fn((options) => {
    handleAuthOptionsRef.current = options;
    return handleCallbackMock;
  }),
}));

import { GET } from "./route";

const VALID_PASSWORD = "c".repeat(32);

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
}

beforeEach(() => {
  handleCallbackMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /auth/callback", () => {
  it("configures handleAuth with /learn dashboard returnPathname and custom onError", () => {
    expect(handleAuthOptionsRef.current?.returnPathname).toBe("/learn");
    expect(typeof handleAuthOptionsRef.current?.onError).toBe("function");
  });

  it("redirects straight to /learn when RAGBOT_OFFLINE=1", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const res = await GET(new NextRequest("http://localhost:3000/auth/callback?code=abc"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/learn");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(handleCallbackMock).not.toHaveBeenCalled();
  });

  it("redirects to /login?error=auth_unconfigured when WorkOS env is missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const res = await GET(new NextRequest("http://localhost:3000/auth/callback?code=abc"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=auth_unconfigured");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(handleCallbackMock).not.toHaveBeenCalled();
  });

  it("redirects canceled Google OAuth callbacks without state straight to /login?error=oauth_cancelled", async () => {
    configureWorkosEnv();

    const res = await GET(
      new NextRequest("http://localhost:3000/auth/callback?error=access_denied"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=oauth_cancelled");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(handleCallbackMock).not.toHaveBeenCalled();
  });

  it("delegates state-only OAuth error callbacks to handleAuth so PKCE cookies are expired", async () => {
    configureWorkosEnv();
    handleCallbackMock.mockImplementation(async (req: NextRequest) =>
      handleAuthOptionsRef.current!.onError!({
        error: { code: "missing_auth_params" },
        request: req,
      }),
    );

    const res = await GET(
      new NextRequest("http://localhost:3000/auth/callback?error=access_denied&state=sealed_1"),
    );

    expect(handleCallbackMock).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=oauth_cancelled");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("maps expired PKCE callback failures to /login?error=session_expired and generic failures to auth_failed", async () => {
    configureWorkosEnv();
    const onError = handleAuthOptionsRef.current!.onError!;

    const expiredRes = await onError({
      error: { code: "missing_pkce_cookie" },
      request: new NextRequest("http://localhost:3000/auth/callback?code=123&state=stale"),
    });
    expect(expiredRes.status).toBe(307);
    expect(expiredRes.headers.get("location")).toBe(
      "http://localhost:3000/login?error=session_expired",
    );

    const failedRes = await onError({
      error: new Error("invalid grant"),
      request: new NextRequest("http://localhost:3000/auth/callback?code=bad&state=ok"),
    });
    expect(failedRes.status).toBe(307);
    expect(failedRes.headers.get("location")).toBe("http://localhost:3000/login?error=auth_failed");
  });

  it("delegates valid callbacks to handleAuth", async () => {
    configureWorkosEnv();
    handleCallbackMock.mockResolvedValue(
      NextResponse.redirect("http://localhost:3000/learn", 307),
    );

    const req = new NextRequest("http://localhost:3000/auth/callback?code=good&state=sealed");
    const res = await GET(req);

    expect(handleCallbackMock).toHaveBeenCalledWith(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/learn");
  });
});
