// @vitest-environment node
// Offline mock sign-out: the "0" marker cookie keeps the browser signed out until /login.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@workos-inc/authkit-nextjs", () => ({ authkit: vi.fn(), handleAuthkitProxy: vi.fn() }));

import { proxy } from "./proxy";

const ORIGIN = "http://localhost:3000";

function signedOutRequest(path: string, method = "GET"): NextRequest {
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: { cookie: "diversified_offline_mock=0" },
  });
}

beforeEach(() => {
  vi.stubEnv("RAGBOT_OFFLINE", "1");
  vi.stubEnv("RAGBOT_OFFLINE_MOCK_USER", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("offline mock sign-out", () => {
  it("shows the landing page and keeps the marker", async () => {
    const res = await proxy(signedOutRequest("/"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.cookies.get("diversified_offline_mock")).toBeUndefined();
  });

  it("sends learner pages to /login with returnTo", async () => {
    const res = await proxy(signedOutRequest("/learn/session.1_00_preview?beat=b1"));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("returnTo")).toBe("/learn/session.1_00_preview?beat=b1");
  });

  it("drops in-flight prefetches to protected pages with empty 200 text/plain instead of redirecting to /login", async () => {
    const res = await proxy(
      new NextRequest(`${ORIGIN}/learn/lab/lab.1_1`, {
        headers: { cookie: "diversified_offline_mock=0", "sec-fetch-dest": "empty" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(res.headers.get("cache-control")).toBe("no-store");
    await expect(res.text()).resolves.toBe("");
  });

  it("signs back in on /login and returns to the requested page", async () => {
    const res = await proxy(signedOutRequest("/login?returnTo=%2Fprogress"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/progress`);
    expect(res.cookies.get("diversified_offline_mock")?.value).toBe("1");
  });

  it("lets a signed-in mock learner view / while redirecting /login to /learn", async () => {
    const homeRes = await proxy(
      new NextRequest(`${ORIGIN}/`, { headers: { cookie: "diversified_offline_mock=1" } }),
    );
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers.get("location")).toBeNull();

    const loginRes = await proxy(
      new NextRequest(`${ORIGIN}/login`, { headers: { cookie: "diversified_offline_mock=1" } }),
    );
    expect(loginRes.status).toBe(307);
    expect(loginRes.headers.get("location")).toBe(`${ORIGIN}/learn`);
  });
});
