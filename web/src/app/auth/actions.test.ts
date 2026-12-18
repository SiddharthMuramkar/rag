import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const cookieStore = { has: vi.fn(), delete: vi.fn(), set: vi.fn() };
  return {
    cookieStore,
    cookies: vi.fn(async () => cookieStore),
    headers: vi.fn(async () => new Headers()),
    redirect: vi.fn((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`);
    }),
    signOut: vi.fn(async () => undefined),
    isAuthEnforced: vi.fn(() => true),
    isWorkosAuthConfigured: vi.fn(() => true),
    isOfflineMockUserEnabled: vi.fn(() => false),
    resolvePreviewOrigin: vi.fn((): string | null => null),
  };
});

vi.mock("next/headers", () => ({ cookies: mocks.cookies, headers: mocks.headers }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@workos-inc/authkit-nextjs", () => ({ signOut: mocks.signOut }));
vi.mock("@/lib/auth/config", () => ({
  OFFLINE_MOCK_COOKIE_NAME: "diversified_offline_mock",
  OFFLINE_MOCK_SIGNED_OUT_VALUE: "0",
  isAuthEnforced: mocks.isAuthEnforced,
  isOfflineMockUserEnabled: mocks.isOfflineMockUserEnabled,
  isWorkosAuthConfigured: mocks.isWorkosAuthConfigured,
  resolvePreviewOrigin: mocks.resolvePreviewOrigin,
}));

import { signOutAction } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isAuthEnforced.mockReturnValue(true);
  mocks.isWorkosAuthConfigured.mockReturnValue(true);
  mocks.isOfflineMockUserEnabled.mockReturnValue(false);
  mocks.resolvePreviewOrigin.mockReturnValue(null);
  mocks.cookieStore.has.mockReturnValue(false);
});

describe("signOutAction", () => {
  it("offline mode: deletes the mock sign-in cookie, then goes home", async () => {
    mocks.isAuthEnforced.mockReturnValue(false);
    mocks.cookieStore.has.mockReturnValue(true);
    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(mocks.cookieStore.delete).toHaveBeenCalledWith("diversified_offline_mock");
    expect(mocks.redirect).toHaveBeenCalledWith("/");
    expect(mocks.cookieStore.delete.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.redirect.mock.invocationCallOrder[0],
    );
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("offline mock learner: leaves a signed-out marker so / shows the landing page", async () => {
    mocks.isAuthEnforced.mockReturnValue(false);
    mocks.isOfflineMockUserEnabled.mockReturnValue(true);
    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(mocks.cookieStore.set).toHaveBeenCalledWith("diversified_offline_mock", "0", {
      path: "/",
      sameSite: "lax",
      httpOnly: false,
    });
    expect(mocks.cookieStore.delete).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("offline mode without the cookie still goes home", async () => {
    mocks.isAuthEnforced.mockReturnValue(false);
    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(mocks.cookieStore.delete).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("sign-in not set up: clears the cookie and goes home", async () => {
    mocks.isWorkosAuthConfigured.mockReturnValue(false);
    mocks.cookieStore.has.mockReturnValue(true);
    await expect(signOutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(mocks.cookieStore.delete).toHaveBeenCalledWith("diversified_offline_mock");
  });

  it("real sign-in: signs out without touching cookies", async () => {
    await signOutAction();
    expect(mocks.signOut).toHaveBeenCalledWith(undefined);
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("preview deployments return to their own origin", async () => {
    mocks.headers.mockResolvedValueOnce(new Headers({ "x-forwarded-host": "ragbot-abc.vercel.app" }));
    mocks.resolvePreviewOrigin.mockReturnValue("https://ragbot-abc.vercel.app");
    await signOutAction();
    expect(mocks.resolvePreviewOrigin).toHaveBeenCalledWith("ragbot-abc.vercel.app");
    expect(mocks.signOut).toHaveBeenCalledWith({ returnTo: "https://ragbot-abc.vercel.app/" });
  });
});
