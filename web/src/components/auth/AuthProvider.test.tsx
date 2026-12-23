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

import { ACCOUNT_MENU, NAV } from "@/copy/strings";
import { bffGet } from "@/lib/bff";
import { signedIn } from "@/lib/signIn";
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

});

describe("someone who has been signed out", () => {
  const answers = (status: number) => vi.mocked(fetch).mockImplementation(async () => new Response("{}", { status }));
  const notice = () => screen.queryByTestId("signed-out");
  afterEach(() => signedIn());

  it("hears it once, with a way back to the very page they're on, wherever they've gone since", async () => {
    answers(401);
    window.history.replaceState(null, "", "/learn/a");
    const { container } = render(<AuthProvider enabled={false}><Probe /></AuthProvider>);
    expect(notice()).toBeNull();
    await act(async () => void (await bffGet("/api/anything").catch(() => undefined)));
    expect(notice()).toHaveTextContent(ACCOUNT_MENU.signedOut);
    assertNoJargon(container);
    window.history.replaceState(null, "", "/learn/b?own=2");
    const link = screen.getByRole("link", { name: NAV.signIn });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(link).toHaveAttribute("href", `/login?returnTo=${encodeURIComponent("/learn/b?own=2")}`);

    fireEvent.click(screen.getByRole("button", { name: ACCOUNT_MENU.dismiss }));
    await act(async () => void (await bffGet("/api/anything").catch(() => undefined)));
    expect(notice()).toBeNull();
  });

  it("isn't told so when AuthKit just couldn't ask, as without a connection", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<AuthProvider enabled><Probe /></AuthProvider>);
    await act(async () => void (authKitState.onSessionExpired as () => void)());
    expect(notice()).toBeNull();
    answers(401);
    await act(async () => void (authKitState.onSessionExpired as () => void)());
    await waitFor(() => expect(notice()).toBeInTheDocument());
  });
});
