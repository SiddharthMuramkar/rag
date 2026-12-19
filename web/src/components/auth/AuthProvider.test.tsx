import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";

const { signOutActionMock, authKitState } = vi.hoisted(() => ({
  signOutActionMock: vi.fn(async () => undefined),
  authKitState: {
    onSessionExpired: undefined as undefined | false | (() => void),
  },
}));
vi.mock("@/app/auth/actions", () => ({ signOutAction: signOutActionMock }));
vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  AuthKitProvider: ({
    children,
    onSessionExpired,
  }: {
    children: ReactNode;
    onSessionExpired?: false | (() => void);
  }) => {
    authKitState.onSessionExpired = onSessionExpired;
    return children;
  },
  useAuth: () => ({ user: null, loading: false }),
}));

import { AuthProvider } from "./AuthProvider";
import { useDiversifiedAuth } from "./authContext";

const MOCK_USER = { id: "offline-learner", email: "alex@example.com", firstName: "Alex", lastName: "Learner" };

function Probe() {
  const { enabled, user, signOutAction } = useDiversifiedAuth();
  return (
    <div>
      <p>{user ? "signed in" : "signed out"}</p>
      <p data-testid="auth-enabled">{enabled ? "enabled" : "disabled"}</p>
      {signOutAction ? (
        <button type="button" onClick={() => void signOutAction()}>
          Sign out
        </button>
      ) : null}
    </div>
  );
}

beforeEach(() => {
  document.cookie = "diversified_offline_mock=1; path=/";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ enabled: true, user: MOCK_USER }), { status: 200 })),
  );
});

afterEach(() => {
  document.cookie = "diversified_offline_mock=; path=/; max-age=0";
  vi.unstubAllGlobals();
  signOutActionMock.mockClear();
});

describe("AuthProvider offline mock learner", () => {
  it("hydrates from the cookie, then forgets the learner on sign out", async () => {
    const { container } = render(
      <AuthProvider enabled={false}>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText("signed in")).toBeInTheDocument();
    assertNoJargon(container);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    });
    await waitFor(() => expect(screen.getByText("signed out")).toBeInTheDocument());
    expect(signOutActionMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("stays signed out with sign-in enabled after offline mock sign-out cookie even if mockUser prop is provided", () => {
    document.cookie = "diversified_offline_mock=0; path=/";
    render(
      <AuthProvider enabled={false} mockUser={MOCK_USER}>
        <Probe />
      </AuthProvider>,
    );
    expect(screen.getByText("signed out")).toBeInTheDocument();
    expect(screen.getByTestId("auth-enabled")).toHaveTextContent("enabled");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stays disabled in standard offline mode without any mock cookie", () => {
    document.cookie = "diversified_offline_mock=; path=/; max-age=0";
    render(
      <AuthProvider enabled={false}>
        <Probe />
      </AuthProvider>,
    );
    expect(screen.getByText("signed out")).toBeInTheDocument();
    expect(screen.getByTestId("auth-enabled")).toHaveTextContent("disabled");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows a non-reloading sticky banner when WorkOS session expires (B6)", async () => {
    authKitState.onSessionExpired = undefined;
    const { container } = render(
      <AuthProvider enabled={true}>
        <Probe />
      </AuthProvider>,
    );
    expect(typeof authKitState.onSessionExpired).toBe("function");
    expect(screen.queryByTestId("session-expired-banner")).toBeNull();

    await act(async () => {
      if (typeof authKitState.onSessionExpired === "function") {
        authKitState.onSessionExpired();
      }
    });
    const banner = await screen.findByTestId("session-expired-banner");
    expect(banner).toHaveTextContent(/sign-in timed out/i);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      expect.stringContaining("/login?returnTo="),
    );
    assertNoJargon(container);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("session-expired-banner")).toBeNull();
  });
});
