// The checking pages must never open for a learner in production. The pages are read from this folder, so a new one is
// covered the day it's added.

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { unstable_doesMiddlewareMatch as doesProxyMatch } from "next/experimental/testing/server";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authkit, withAuth } = vi.hoisted(() => ({ authkit: vi.fn(), withAuth: vi.fn() }));
vi.mock("@workos-inc/authkit-nextjs", () => ({ authkit, withAuth, handleAuthkitProxy: () => NextResponse.next() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], get: () => undefined }) }));

import { config, proxy } from "@/proxy";
import { MaintainersOnly } from "./layout";

const PAGES = readdirSync(join(process.cwd(), "src/app/dev"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `/dev/${d.name}`);
/** Every way the site can be asked for a page: as a page, as the data behind one, and as the pieces fetched ahead of a tap. */
const WAYS = ["", "?_rsc=1a2b3", ".rsc", ".segments/_tree.segment.rsc", ".segments/_full.segment.rsc"];

const LEARNER = { id: "user_learner" };
const MAINTAINER = { id: "user_maintainer" };

function signIn(user: { id: string } | null) {
  authkit.mockResolvedValue({ session: { user }, headers: new Headers() });
  withAuth.mockResolvedValue({ user });
}
const statusOf = async (path: string) => (await proxy(new NextRequest(`https://shipped-it.dev${path}`))).status;
/** What the page itself draws, once past the proxy: "drawn", or the not-found signal. */
const drawn = () => MaintainersOnly({ children: "drawn" }).catch((e: { digest?: string }) => e.digest);

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("RAGBOT_OFFLINE", "");
  vi.stubEnv("RAGBOT_MAINTAINER_IDS", MAINTAINER.id);
  vi.stubEnv("WORKOS_CLIENT_ID", "client_test");
  vi.stubEnv("WORKOS_COOKIE_PASSWORD", "p".repeat(32));
  vi.stubEnv("NEXT_PUBLIC_WORKOS_REDIRECT_URI", "https://shipped-it.dev/auth/callback");
});
afterEach(() => vi.unstubAllEnvs());

describe("the checking pages in production", () => {
  it("are all known here, the two for lessons and pictures included", () => {
    expect(PAGES).toEqual(expect.arrayContaining(["/dev/lesson", "/dev/pictures"]));
  });

  it.each(PAGES)("%s asks the proxy first, however it is requested", (page) => {
    for (const way of WAYS) expect(doesProxyMatch({ config, url: page + way }), page + way).toBe(true);
  });

  it.each([["a visitor", null], ["a learner", LEARNER], ["an account with no id", { id: "" }]])("don't exist for %s", async (_, user) => {
    signIn(user);
    for (const page of [...PAGES, "/dev", "/dev/not-made-yet"]) expect(await statusOf(page), page).toBe(404);
    expect(await drawn()).toMatch(/404/);
  });

  it("open for the people named as maintainers", async () => {
    signIn(MAINTAINER);
    for (const page of PAGES) expect(await statusOf(page), page).toBe(200);
    expect(await drawn()).toBe("drawn");
  });

  it.each([
    ["nobody is named", { RAGBOT_MAINTAINER_IDS: " , " }],
    ["sign-in isn't set up", { WORKOS_CLIENT_ID: "" }],
    ["the offline switches were left on", { RAGBOT_OFFLINE: "1", RAGBOT_OFFLINE_MOCK_USER: "1" }],
  ])("stay shut when %s", async (_, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    signIn(LEARNER);
    for (const page of PAGES) expect(await statusOf(page), page).toBe(404);
    expect(await drawn()).toMatch(/404/);
  });
});
