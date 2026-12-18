import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";

const { signOutActionMock } = vi.hoisted(() => ({ signOutActionMock: vi.fn(async () => undefined) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: signOutActionMock }));
vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  AuthKitProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({ user: null, loading: false }),
}));

import { AuthProvider } from "./AuthProvider";
import { useDiversifiedAuth } from "./authContext";

const MOCK_USER = { id: "offline-learner", email: "alex@example.com", firstName: "Alex", lastName: "Learner" };

function Probe() {
  const { user, signOutAction } = useDiversifiedAuth();
  return (
    <div>
      <p>{user ? "signed in" : "signed out"}</p>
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

  it("stays signed out without the mock cookie", () => {
    document.cookie = "diversified_offline_mock=0; path=/";
    render(
      <AuthProvider enabled={false}>
        <Probe />
      </AuthProvider>,
    );
    expect(screen.getByText("signed out")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
