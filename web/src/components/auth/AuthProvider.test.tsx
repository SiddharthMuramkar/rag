import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const { capturedOnSessionExpired, useAuthMock } = vi.hoisted(() => ({
  capturedOnSessionExpired: { current: undefined as undefined | false | (() => void) },
  useAuthMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  AuthKitProvider: ({
    children,
    onSessionExpired,
  }: {
    children: ReactNode;
    onSessionExpired?: false | (() => void);
  }) => {
    capturedOnSessionExpired.current = onSessionExpired;
    return <div data-testid="authkit-provider">{children}</div>;
  },
  useAuth: useAuthMock,
}));

vi.mock("@/app/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

import { AuthProvider } from "./AuthProvider";
import { useDiversifiedAuth } from "./authContext";

function AuthConsumer() {
  const { enabled, loading, user } = useDiversifiedAuth();
  return (
    <div data-testid="auth-state">
      {enabled ? "enabled" : "disabled"}:{loading ? "loading" : "ready"}:{user?.email ?? "none"}
    </div>
  );
}

beforeEach(() => {
  capturedOnSessionExpired.current = undefined;
  useAuthMock.mockReset();
  useAuthMock.mockReturnValue({
    user: { id: "user_1", email: "sid@example.com", firstName: "Sid", lastName: null },
    loading: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
});

describe("AuthProvider", () => {
  it("passes a non-reloading onSessionExpired handler to AuthKitProvider and triggers native refreshSession when hosted in WKWebView", () => {
    vi.useFakeTimers();
    const postMessage = vi.fn().mockResolvedValue({ ok: true, data: { authenticated: true } });
    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: { postMessage } } },
    });

    const { unmount } = render(
      <AuthProvider enabled>
        <AuthConsumer />
      </AuthProvider>,
    );

    expect(screen.getByTestId("auth-state")).toHaveTextContent(
      "enabled:ready:sid@example.com",
    );
    expect(typeof capturedOnSessionExpired.current).toBe("function");

    // Firing onSessionExpired while offline does nothing
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    act(() => {
      (capturedOnSessionExpired.current as () => void)();
      vi.advanceTimersByTime(2000);
    });
    expect(postMessage).not.toHaveBeenCalled();

    // Firing while online waits 1.5s then silently refreshes native session (never reloads window)
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    act(() => {
      (capturedOnSessionExpired.current as () => void)();
      (capturedOnSessionExpired.current as () => void)(); // deduplicated while timer pending
      vi.advanceTimersByTime(1600);
    });

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: "auth.refreshSession" }),
    );
    unmount();
  });

  it("renders OfflineAuthBridge with disabled auth when enabled=false and no mock user", () => {
    render(
      <AuthProvider enabled={false}>
        <AuthConsumer />
      </AuthProvider>,
    );
    expect(screen.getByTestId("auth-state")).toHaveTextContent("disabled:ready:none");
  });

  it("renders OfflineAuthBridge with provided mockUser when enabled=false", () => {
    render(
      <AuthProvider
        enabled={false}
        mockUser={{ id: "offline-learner", email: "alex@example.com", firstName: "Alex", lastName: "L" }}
      >
        <AuthConsumer />
      </AuthProvider>,
    );
    expect(screen.getByTestId("auth-state")).toHaveTextContent("enabled:ready:alex@example.com");
  });

  it("hydrates offline mock user when diversified_offline_mock=1 cookie is present", async () => {
    document.cookie = "diversified_offline_mock=1; path=/";
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          enabled: true,
          user: {
            id: "offline-learner",
            email: "alex@example.com",
            firstName: "Alex",
            lastName: "Learner",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider enabled={false}>
        <AuthConsumer />
      </AuthProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("auth-state")).toHaveTextContent("enabled:ready:alex@example.com");
    document.cookie = "diversified_offline_mock=; path=/; max-age=0";
    vi.unstubAllGlobals();
  });
});
