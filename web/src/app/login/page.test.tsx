import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginCardActions } from "@/components/auth/LoginCardActions";
import { SignInCard } from "@/components/auth/SignInCard";
import { LOGIN } from "@/copy/landing";
import { assertNoJargon } from "@/test/assertNoJargon";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LoginCardActions (WorkOS Google OAuth)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the Continue with Google button with Google logo and zero internal jargon", () => {
    const { container } = render(<LoginCardActions />);

    const button = screen.getByRole("button", { name: "Continue with Google" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-busy", "false");
    expect(screen.getByTestId("google-logo")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(container.textContent).not.toMatch(/WorkOS|AuthKit|WORKOS_/i);
    assertNoJargon(container);
  });

  it("shows loading state while redirecting, sends sanitized returnTo, and navigates to GoogleOAuth URL", async () => {
    const onNavigate = vi.fn();
    let resolveFetch!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(
      <LoginCardActions
        returnTo="/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers"
        onNavigate={onNavigate}
      />,
    );

    const button = screen.getByRole("button", { name: "Continue with Google" });
    fireEvent.click(button);

    // Loading state is active immediately while waiting for authorization URL.
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveTextContent("Redirecting to Google…");

    // Duplicate click while in flight is ignored.
    fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/google",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({
          returnTo: "/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers",
        }),
      }),
    );

    const authUrl =
      "https://api.workos.com/user_management/authorize?provider=GoogleOAuth&state=sealed";
    await act(async () => {
      resolveFetch(jsonResponse({ ok: true, provider: "GoogleOAuth", url: authUrl }));
    });

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith(authUrl);
    });
    // Remains in loading state while browser performs the redirect.
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Redirecting to Google…");
  });

  it("sanitizes unsafe returnTo to /learn dashboard before starting sign-in", async () => {
    const onNavigate = vi.fn();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ok: true,
        provider: "GoogleOAuth",
        url: "https://api.workos.com/user_management/authorize?provider=GoogleOAuth",
      }),
    );

    render(<LoginCardActions returnTo="//evil.example" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/google",
        expect.objectContaining({
          body: JSON.stringify({ returnTo: "/learn" }),
        }),
      );
    });
    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledTimes(1);
    });
  });

  it("displays friendly error messages for query-string error states", () => {
    const { container, rerender } = render(<LoginCardActions error="auth_unconfigured" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.auth_unconfigured);
    expect(container.textContent).not.toMatch(/configured|environment|WorkOS|WORKOS_/i);
    assertNoJargon(container);

    rerender(<LoginCardActions error="oauth_cancelled" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.oauth_cancelled);

    rerender(<LoginCardActions error="access_denied" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.oauth_cancelled);

    rerender(<LoginCardActions error="session_expired" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.session_expired);

    rerender(<LoginCardActions error="missing_pkce_cookie" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.session_expired);

    rerender(<LoginCardActions error="auth_failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.auth_failed);

    rerender(<LoginCardActions error="something_unknown" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.auth_failed);
  });

  it("exits loading state and displays friendly error on API failure or network error", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          {
            ok: false,
            code: "oauth_failed",
            message: "WorkOS WORKOS_CLIENT_ID error",
          },
          502,
        ),
      )
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<LoginCardActions />);

    const button = screen.getByRole("button", { name: "Continue with Google" });
    fireEvent.click(button);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(LOGIN.errors.oauth_failed);
    expect(alert.textContent).not.toMatch(/WorkOS|WORKOS_/i);
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent("Continue with Google");

    // Second click triggers network failure -> friendly connection error
    fireEvent.click(button);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.network);
    });
    expect(button).toBeEnabled();
  });

  it("shows the plain 'not available' message when the sign-in API says it is not set up", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          ok: false,
          code: "auth_unconfigured",
          message: "Sign-in is temporarily unavailable — authentication is not configured in this environment yet.",
        },
        503,
      ),
    );
    render(<LoginCardActions />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(LOGIN.errors.auth_unconfigured);
    expect(alert.textContent).not.toMatch(/configured|environment/i);
  });

  it("resets loading state when restored from browser bfcache via pageshow", async () => {
    const onNavigate = vi.fn();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ok: true,
        url: "https://api.workos.com/user_management/authorize?provider=GoogleOAuth",
      }),
    );

    render(<LoginCardActions onNavigate={onNavigate} />);
    const button = screen.getByRole("button", { name: "Continue with Google" });
    fireEvent.click(button);

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledTimes(1);
    });
    expect(button).toBeDisabled();

    const pageShowEvent = new Event("pageshow") as PageTransitionEvent;
    Object.defineProperty(pageShowEvent, "persisted", { value: true });
    act(() => {
      window.dispatchEvent(pageShowEvent);
    });

    expect(button).toBeEnabled();
    expect(button).toHaveTextContent("Continue with Google");
  });
});

describe("SignInCard", () => {
  it("renders centered card with app name, welcome copy, Google button, and Terms & Privacy links", () => {
    const { container } = render(
      <SignInCard>
        <LoginCardActions />
      </SignInCard>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /Sign in to Diversified/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(LOGIN.welcome)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByTestId("google-logo")).toBeInTheDocument();

    const termsLink = screen.getByRole("link", { name: "Terms" });
    expect(termsLink).toHaveAttribute("href", "/terms");

    const privacyLink = screen.getByRole("link", { name: "Privacy" });
    expect(privacyLink).toHaveAttribute("href", "/privacy");

    expect(container.textContent).not.toMatch(/WorkOS|AuthKit|WORKOS_/i);
    assertNoJargon(container);
  });
});
