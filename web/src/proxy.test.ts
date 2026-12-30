// @vitest-environment node
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authkitMock, handleAuthkitProxyMock } = vi.hoisted(() => ({
  authkitMock: vi.fn(),
  handleAuthkitProxyMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  authkit: authkitMock,
  handleAuthkitProxy: handleAuthkitProxyMock,
}));

import { config, proxy } from "./proxy";

const VALID_PASSWORD = "b".repeat(32);

function signedIn(headers = new Headers()) {
  return { session: { user: { id: "user_123", email: "sid@example.com" } }, headers };
}

function configureWorkosEnv() {
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test_123");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", VALID_PASSWORD);
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "http://localhost:3000/auth/callback");
}

beforeEach(() => {
  authkitMock.mockReset();
  handleAuthkitProxyMock.mockReset();
  handleAuthkitProxyMock.mockImplementation(
    (_req: NextRequest, _headers: Headers, options?: { redirect?: string }) =>
      options?.redirect
        ? NextResponse.redirect(options.redirect, 307)
        : NextResponse.next(),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Next.js 16 AuthKit proxy", () => {
  it("always matches /api/bff/:path* including proxied PNG assets, protected extension paths, and anchored metadata exclusions", () => {
    expect(config.matcher).toContain("/api/bff/:path*");
    expect(config.matcher).toContain("/learn/:path*");
    expect(config.matcher).toContain("/test/:path*");
    expect(config.matcher).toContain("/value/:path*");
    expect(config.matcher).toContain("/notebook/:path*");
    expect(config.matcher).toContain("/progress/:path*");
    expect(config.matcher).toContain("/history/:path*");
    expect(config.matcher).toContain("/dev/:path*");
    const appMatcher = config.matcher[1];
    expect(appMatcher).toContain("robots\\.txt");
    expect(appMatcher).toContain("sitemap\\.xml");
    expect(appMatcher).toContain("opengraph-image");
    expect(appMatcher).toContain("curriculum/opengraph-image");
    expect(appMatcher).not.toContain("lessons/opengraph-image");
  });

  it("bypasses auth completely when RAGBOT_OFFLINE=1", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");

    const response = await proxy(new NextRequest("http://localhost:3000/learn/valuation"));

    expect(response.status).toBe(200);
    expect(authkitMock).not.toHaveBeenCalled();
  });

  it("keeps hosted auth required and restricts dev pages to maintainers", async () => {
    configureWorkosEnv();
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });

    const history = await proxy(new NextRequest("https://ragbot-preview.vercel.app/history"));
    expect(history.status).toBe(307);
    expect(history.headers.get("location")).toContain("/login?returnTo=%2Fhistory");
    vi.stubEnv("RAGBOT_MAINTAINER_IDS", "user_maintainer");
    const dev = await proxy(new NextRequest("https://ragbot-preview.vercel.app/dev/traces"));
    expect(dev.status).toBe(404);
    authkitMock.mockResolvedValue({ session: { user: { id: "user_learner" } }, headers: new Headers() });
    const learner = await proxy(new NextRequest("https://ragbot-preview.vercel.app/dev/traces"));
    expect(learner.status).toBe(404);
    authkitMock.mockResolvedValue({ session: { user: { id: "user_maintainer" } }, headers: new Headers() });
    const maintainer = await proxy(new NextRequest("https://ragbot-preview.vercel.app/dev/traces"));
    expect(maintainer.status).toBe(200);
  });

  it("fails closed when non-offline WorkOS env vars are missing", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    vi.stubEnv("WORKOS_COOKIE_PASSWORD", "");
    vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "");

    const apiRes = await proxy(new NextRequest("http://localhost:3000/api/bff/health"));
    expect(apiRes.status).toBe(503);
    await expect(apiRes.json()).resolves.toEqual({
      message: "Authentication is not configured.",
    });

    const learnRes = await proxy(new NextRequest("http://localhost:3000/learn/valuation"));
    expect(learnRes.status).toBe(307);
    expect(learnRes.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_unconfigured",
    );

    for (const publicPath of ["/", "/curriculum", "/how-it-works", "/privacy"]) {
      const publicRes = await proxy(new NextRequest(`http://localhost:3000${publicPath}`));
      expect(publicRes.status).toBe(200);
    }
    expect(authkitMock).not.toHaveBeenCalled();
  });

  it("returns 401 JSON for unauthenticated /api/bff/* requests", async () => {
    configureWorkosEnv();
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });

    const response = await proxy(
      new NextRequest("http://localhost:3000/api/bff/api/lesson/turn", { method: "POST" }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      message: "Authentication required.",
    });
    expect(handleAuthkitProxyMock).not.toHaveBeenCalled();
  });

  it("redirects unauthenticated /learn/* requests to /login with returnTo", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });
    authkitMock.mockResolvedValue({ session: { user: null }, headers });

    const lesson = "lesson%3Dval-01-intrinsic-value-narrative-numbers";
    const login = `http://localhost:3000/login?returnTo=%2Flearn%2Fvaluation%3F${lesson}`;
    const response = await proxy(
      new NextRequest("http://localhost:3000/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(login);
    expect(handleAuthkitProxyMock).toHaveBeenCalledWith(expect.any(NextRequest), headers, {
      redirect: login,
    });

    const testRes = await proxy(new NextRequest("http://localhost:3000/test/assess-01"));
    expect(testRes.status).toBe(307);
    expect(testRes.headers.get("location")).toBe(
      "http://localhost:3000/login?returnTo=%2Ftest%2Fassess-01",
    );

    const prefetchRes = await proxy(
      new NextRequest("http://localhost:3000/learn/lab/lab.1_1", {
        headers: { "sec-fetch-dest": "empty" },
      }),
    );
    expect(prefetchRes.status).toBe(200);
    expect(prefetchRes.headers.get("location")).toBeNull();
    expect(prefetchRes.headers.get("content-type")).toBe("text/plain");
    expect(prefetchRes.headers.get("cache-control")).toBe("no-store");
    await expect(prefetchRes.text()).resolves.toBe("");
  });

  it("passes public routes and authenticated protected routes through handleAuthkitProxy", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });

    for (const publicPath of ["/", "/curriculum", "/how-it-works", "/privacy"]) {
      authkitMock.mockResolvedValueOnce({ session: { user: null }, headers });
      const publicRes = await proxy(new NextRequest(`http://localhost:3000${publicPath}`));
      expect(publicRes.status).toBe(200);
    }

    authkitMock.mockResolvedValueOnce(signedIn(headers));
    const learnRes = await proxy(new NextRequest("http://localhost:3000/learn/valuation"));
    expect(learnRes.status).toBe(200);

    authkitMock.mockResolvedValueOnce(signedIn(headers));
    const apiRes = await proxy(new NextRequest("http://localhost:3000/api/bff/api/assets/01/a.png"));
    expect(apiRes.status).toBe(200);
    expect(handleAuthkitProxyMock).toHaveBeenCalledTimes(6);
  });

  it("auto-redirects signed-in users away from /login to sanitized returnTo with loop guard and preserves ?error=", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });

    // Signed-in visiting /login?returnTo=/learn/valuation -> redirects to /learn/valuation
    authkitMock.mockResolvedValueOnce(signedIn(headers));
    const toValuation = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2Flearn%2Fvaluation"),
    );
    expect(toValuation.status).toBe(307);
    expect(toValuation.headers.get("location")).toBe("http://localhost:3000/learn/valuation");

    // Loop-guard: /login?returnTo=/login -> falls back safely to /learn
    authkitMock.mockResolvedValueOnce(signedIn(headers));
    const loopGuarded = await proxy(new NextRequest("http://localhost:3000/login?returnTo=%2Flogin"));
    expect(loopGuarded.status).toBe(307);
    expect(loopGuarded.headers.get("location")).toBe("http://localhost:3000/learn");

    // Open-redirect guard (DEF-0022): dot-segment protocol-relative bypass stays same-origin
    authkitMock.mockResolvedValueOnce(signedIn(headers));
    const dotBypass = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2F..%2F%2Fevil.example"),
    );
    expect(dotBypass.status).toBe(307);
    expect(dotBypass.headers.get("location")).toBe("http://localhost:3000/learn");

    // /login?error=auth_unconfigured must NOT redirect even when signed in
    authkitMock.mockResolvedValueOnce(signedIn(headers));
    const withError = await proxy(
      new NextRequest("http://localhost:3000/login?error=auth_unconfigured"),
    );
    expect(withError.status).toBe(200);
  });

  it("activates offline mock user ONLY when BOTH RAGBOT_OFFLINE=1 and RAGBOT_OFFLINE_MOCK_USER=1", async () => {
    // 1. Both flags on -> /api/auth/offline-mock returns 200 + user, page sets cookie, /login redirects
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");

    const sessionRes = await proxy(new NextRequest("http://localhost:3000/api/auth/offline-mock"));
    expect(sessionRes.status).toBe(200);
    expect(sessionRes.headers.get("cache-control")).toBe("no-store");
    await expect(sessionRes.json()).resolves.toEqual({
      enabled: true,
      user: {
        id: "offline-mock-learner",
        email: "alex@example.com",
        firstName: "Alex",
        lastName: "Learner",
      },
    });

    // Signed-out or duplicate/malformed offline-mock cookie must fail closed (DEF-0020)
    const signedOutSessionRes = await proxy(
      new NextRequest("http://localhost:3000/api/auth/offline-mock", {
        headers: { cookie: "diversified_offline_mock=1; diversified_offline_mock=0" },
      }),
    );
    expect(signedOutSessionRes.status).toBe(200);
    await expect(signedOutSessionRes.json()).resolves.toEqual({ enabled: true, user: null });

    const pageRes = await proxy(new NextRequest("http://localhost:3000/learn"));
    expect(pageRes.status).toBe(200);
    expect(pageRes.cookies.get("diversified_offline_mock")?.value).toBe("1");
    const again = await proxy(new NextRequest("http://localhost:3000/learn", { headers: { cookie: "diversified_offline_mock=1" } }));
    expect([again.status, again.cookies.get("diversified_offline_mock")]).toEqual([200, undefined]);

    const loginRedirect = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2Flearn%2Faccounting"),
    );
    expect(loginRedirect.status).toBe(307);
    expect(loginRedirect.headers.get("location")).toBe("http://localhost:3000/learn/accounting");

    const loginErrorRes = await proxy(new NextRequest("http://localhost:3000/login?error=test"));
    expect(loginErrorRes.status).toBe(200);

    // The browser fetches pages ahead of time. Doing that must not sign anyone in who has just signed out.
    const ahead = await proxy(
      new NextRequest("http://localhost:3000/login?returnTo=%2Flearn", {
        headers: { cookie: "diversified_offline_mock=0", "sec-fetch-dest": "empty" },
      }),
    );
    expect([ahead.status, ahead.cookies.get("diversified_offline_mock")]).toEqual([200, undefined]);

    // 2. RAGBOT_OFFLINE=1 without mock flag -> 404 + stale cookie cleared
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "");

    const offSessionRes = await proxy(new NextRequest("http://localhost:3000/api/auth/offline-mock"));
    expect(offSessionRes.status).toBe(404);
    await expect(offSessionRes.json()).resolves.toEqual({ enabled: false, user: null });

    const staleReq = new NextRequest("http://localhost:3000/learn", {
      headers: { cookie: "diversified_offline_mock=1" },
    });
    const clearedOfflineRes = await proxy(staleReq);
    expect(clearedOfflineRes.cookies.get("diversified_offline_mock")?.value).toBe("");

    // 3. RAGBOT_OFFLINE !== "1" even if RAGBOT_OFFLINE_MOCK_USER=1 -> strictly 404 + cookie cleared
    configureWorkosEnv();
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");

    const prodSessionRes = await proxy(new NextRequest("http://localhost:3000/api/auth/offline-mock"));
    expect(prodSessionRes.status).toBe(404);

    authkitMock.mockResolvedValueOnce({ session: { user: null }, headers: new Headers() });
    const prodStaleReq = new NextRequest("http://localhost:3000/", {
      headers: { cookie: "diversified_offline_mock=1" },
    });
    const prodClearedRes = await proxy(prodStaleReq);
    expect(prodClearedRes.cookies.get("diversified_offline_mock")?.value).toBe("");
  });
});

describe("learner routing", () => {
  it("asks for sign-in on /value and /value/full, offline mock mode included", async () => {
    configureWorkosEnv();
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });
    for (const page of ["/value", "/value/full"]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${page}?own=2`));
      expect(res.headers.get("location")).toBe(`http://localhost:3000/login?returnTo=${encodeURIComponent(`${page}?own=2`)}`);
    }
    authkitMock.mockResolvedValue(signedIn());
    expect((await proxy(new NextRequest("http://localhost:3000/value"))).status).toBe(200);
    // A page whose name only starts the same way is not one of them.
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });
    expect((await proxy(new NextRequest("http://localhost:3000/values"))).status).toBe(200);

    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
    const offline = await proxy(new NextRequest("http://localhost:3000/value", { headers: { cookie: "diversified_offline_mock=0" } }));
    expect(offline.headers.get("location")).toBe("http://localhost:3000/login?returnTo=%2Fvalue");
  });

  it("protects /notebook, /notebook/*, /progress, and /progress/* like other learner pages", async () => {
    configureWorkosEnv();
    authkitMock.mockResolvedValue({ session: { user: null }, headers: new Headers() });
    const notebookRes = await proxy(new NextRequest("http://localhost:3000/notebook?tab=review"));
    expect(notebookRes.headers.get("location")).toBe(
      "http://localhost:3000/login?returnTo=%2Fnotebook%3Ftab%3Dreview",
    );
    const notebookSub = await proxy(new NextRequest("http://localhost:3000/notebook/extra"));
    expect(notebookSub.headers.get("location")).toBe(
      "http://localhost:3000/login?returnTo=%2Fnotebook%2Fextra",
    );
    const res = await proxy(new NextRequest("http://localhost:3000/progress"));
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?returnTo=%2Fprogress");
    const sub = await proxy(new NextRequest("http://localhost:3000/progress/track"));
    expect(sub.headers.get("location")).toBe("http://localhost:3000/login?returnTo=%2Fprogress%2Ftrack");
    vi.stubEnv("WORKOS_CLIENT_ID", "");
    const unconfiguredNotebook = await proxy(new NextRequest("http://localhost:3000/notebook"));
    expect(unconfiguredNotebook.headers.get("location")).toBe(
      "http://localhost:3000/login?error=auth_unconfigured",
    );
    const unconfigured = await proxy(new NextRequest("http://localhost:3000/progress"));
    expect(unconfigured.headers.get("location")).toBe("http://localhost:3000/login?error=auth_unconfigured");
  });

  it("allows signed-in WorkOS learners to view public /, /curriculum, /how-it-works, and /privacy without forcing a redirect", async () => {
    configureWorkosEnv();
    const headers = new Headers({ "x-workos-middleware": "true" });
    authkitMock.mockResolvedValue(signedIn(headers));
    const homeRes = await proxy(new NextRequest("http://localhost:3000/"));
    expect(homeRes.status).toBe(200);
    expect(handleAuthkitProxyMock).toHaveBeenCalledWith(expect.any(NextRequest), headers);

    const curriculumRes = await proxy(new NextRequest("http://localhost:3000/curriculum"));
    expect(curriculumRes.status).toBe(200);

    const howItWorksRes = await proxy(new NextRequest("http://localhost:3000/how-it-works"));
    expect(howItWorksRes.status).toBe(200);

    const privacyRes = await proxy(new NextRequest("http://localhost:3000/privacy"));
    expect(privacyRes.status).toBe(200);

    const action = await proxy(new NextRequest("http://localhost:3000/", { method: "POST" }));
    expect(action.status).toBe(200);
  });

  it("keeps /, /curriculum, /how-it-works, and /privacy public in offline mode while still setting the mock-user cookie when enabled", async () => {
    vi.stubEnv("RAGBOT_OFFLINE", "1");
    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
    for (const publicPath of ["/", "/curriculum", "/how-it-works", "/privacy"]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${publicPath}`));
      expect(res.status).toBe(200);
      expect(res.cookies.get("diversified_offline_mock")?.value).toBe("1");

      const signedOutMockRes = await proxy(
        new NextRequest(`http://localhost:3000${publicPath}`, {
          headers: { cookie: "diversified_offline_mock=0" },
        }),
      );
      expect(signedOutMockRes.status).toBe(200);
    }

    vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "");
    expect((await proxy(new NextRequest("http://localhost:3000/"))).status).toBe(200);
    expect((await proxy(new NextRequest("http://localhost:3000/curriculum"))).status).toBe(200);
    expect((await proxy(new NextRequest("http://localhost:3000/how-it-works"))).status).toBe(200);
    expect((await proxy(new NextRequest("http://localhost:3000/privacy"))).status).toBe(200);
    expect(authkitMock).not.toHaveBeenCalled();
  });
});
