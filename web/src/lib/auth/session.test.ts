import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { withAuthMock, unstableRethrowMock, cookiesMock } = vi.hoisted(() => ({
  withAuthMock: vi.fn(),
  unstableRethrowMock: vi.fn(),
  cookiesMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
}));

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

vi.mock("next/navigation", () => ({
  unstable_rethrow: unstableRethrowMock,
}));

import { getServerAuthSession } from "./session";

const ENV_KEYS = [
  "RAGBOT_OFFLINE",
  "RAGBOT_OFFLINE_MOCK_USER",
  "WORKOS_CLIENT_ID",
  "WORKOS_API_KEY",
  "WORKOS_COOKIE_PASSWORD",
  "NEXT_PUBLIC_WORKOS_REDIRECT_URI",
] as const;

const savedEnv = new Map<string, string | undefined>();

function setWorkosEnv() {
  process.env.WORKOS_CLIENT_ID = "client_test_123";
  process.env.WORKOS_API_KEY = "sk_test_123";
  process.env.WORKOS_COOKIE_PASSWORD = "a".repeat(32);
  process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI = "http://localhost:3000/auth/callback";
}

describe("getServerAuthSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookiesMock.mockResolvedValue({ get: () => undefined });
    for (const key of ENV_KEYS) {
      savedEnv.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = savedEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("returns the deterministic offline mock learner only when BOTH offline and mock flags are set", async () => {
    process.env.RAGBOT_OFFLINE = "1";
    process.env.RAGBOT_OFFLINE_MOCK_USER = "1";

    const session = await getServerAuthSession();
    expect(session.enabled).toBe(true);
    expect(session.isOfflineMock).toBe(true);
    expect(session.user?.email).toBe("alex@example.com");
    expect(withAuthMock).not.toHaveBeenCalled();
  });

  it("respects the signed-out offline mock cookie and duplicate/malformed values (B6)", async () => {
    process.env.RAGBOT_OFFLINE = "1";
    process.env.RAGBOT_OFFLINE_MOCK_USER = "1";
    cookiesMock.mockResolvedValueOnce({
      get: (name: string) => (name === "diversified_offline_mock" ? { value: "0" } : undefined),
    });

    const session = await getServerAuthSession();
    expect(session).toEqual({ enabled: true, user: null, isOfflineMock: true });
    expect(withAuthMock).not.toHaveBeenCalled();

    cookiesMock.mockResolvedValueOnce({
      getAll: (name: string) =>
        name === "diversified_offline_mock" ? [{ value: "1" }, { value: "0" }] : [],
    });
    const dupSession = await getServerAuthSession();
    expect(dupSession).toEqual({ enabled: true, user: null, isOfflineMock: true });
  });

  it("returns disabled auth in standard offline bypass mode", async () => {
    process.env.RAGBOT_OFFLINE = "1";
    setWorkosEnv();

    const session = await getServerAuthSession();
    expect(session).toEqual({ enabled: false, user: null, isOfflineMock: false });
    expect(withAuthMock).not.toHaveBeenCalled();
  });

  it("returns disabled auth when WorkOS is not configured", async () => {
    process.env.RAGBOT_OFFLINE_MOCK_USER = "1"; // ignored without RAGBOT_OFFLINE=1

    const session = await getServerAuthSession();
    expect(session).toEqual({ enabled: false, user: null, isOfflineMock: false });
    expect(withAuthMock).not.toHaveBeenCalled();
  });

  it("resolves a signed-in WorkOS user and normalizes optional name fields", async () => {
    setWorkosEnv();
    withAuthMock.mockResolvedValueOnce({
      user: {
        id: "user_1",
        email: "ada@example.com",
        firstName: "Ada",
        lastName: undefined,
      },
    });

    const session = await getServerAuthSession();
    expect(session).toEqual({
      enabled: true,
      user: { id: "user_1", email: "ada@example.com", firstName: "Ada", lastName: null },
      isOfflineMock: false,
    });
  });

  it("resolves a signed-out WorkOS session when withAuth returns null user", async () => {
    setWorkosEnv();
    withAuthMock.mockResolvedValueOnce({ user: null });

    const session = await getServerAuthSession();
    expect(session).toEqual({ enabled: true, user: null, isOfflineMock: false });
  });

  it("falls back to signed-out when withAuth throws a non-control-flow error", async () => {
    setWorkosEnv();
    const err = new Error("session cookie invalid");
    withAuthMock.mockRejectedValueOnce(err);

    const session = await getServerAuthSession();
    expect(unstableRethrowMock).toHaveBeenCalledWith(err);
    expect(session).toEqual({ enabled: true, user: null, isOfflineMock: false });
  });

  it("rethrows Next.js control-flow errors via unstable_rethrow", async () => {
    setWorkosEnv();
    const redirectErr = new Error("NEXT_REDIRECT");
    withAuthMock.mockRejectedValueOnce(redirectErr);
    unstableRethrowMock.mockImplementationOnce((e: unknown) => {
      throw e;
    });

    await expect(getServerAuthSession()).rejects.toThrow("NEXT_REDIRECT");
  });
});
