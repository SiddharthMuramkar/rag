import { cloneElement, isValidElement, type ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage, { metadata as loginMetadata } from "./page";
import { LoginCardActions, plainLoginError } from "@/components/auth/LoginCardActions";
import { SignInCard } from "@/components/auth/SignInCard";
import { LOGIN } from "@/copy/landing";
import { BRAND } from "@/copy/strings";
import { assertNoJargon } from "@/test/assertNoJargon";

const { getServerAuthSessionMock, redirectMock } = vi.hoisted(() => ({
  getServerAuthSessionMock: vi.fn(),
  redirectMock: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getServerAuthSession: getServerAuthSessionMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

async function resolveServerElements(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    return Promise.all(node.map((child) => resolveServerElements(child)));
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) {
    return node;
  }
  if (typeof node.type === "function" && node.type.constructor.name === "AsyncFunction") {
    const asyncComponent = node.type as (props: Record<string, unknown>) => Promise<ReactNode>;
    return resolveServerElements(await asyncComponent(node.props));
  }
  if (node.props.children === undefined) {
    return node;
  }
  const resolvedChildren = await resolveServerElements(node.props.children);
  return Array.isArray(resolvedChildren)
    ? cloneElement(node, undefined, ...resolvedChildren)
    : cloneElement(node, undefined, resolvedChildren);
}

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

  it("renders the Continue with Google Liquid Glass button with Google logo and zero internal jargon", () => {
    const { container } = render(<LoginCardActions />);

    const button = screen.getByRole("button", { name: "Continue with Google" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-busy", "false");
    expect(button).toHaveClass("lg-btn-glass");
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

    rerender(<LoginCardActions error="oauth_state_mismatch" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.session_expired);

    rerender(<LoginCardActions error="oauth_failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.oauth_failed);

    rerender(<LoginCardActions error="auth_failed" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.auth_failed);

    rerender(<LoginCardActions error="something_unknown" />);
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.auth_failed);

    expect(plainLoginError(null)).toBeNull();
    expect(plainLoginError("   ")).toBeNull();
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
  it("renders centered Liquid Glass sheet with app mark, welcome copy, Google button, and Terms & Privacy links", () => {
    const { container } = render(
      <SignInCard>
        <LoginCardActions />
      </SignInCard>,
    );

    const card = container.querySelector("section.lg-glass-sheet");
    expect(card).not.toBeNull();
    expect(card?.querySelector('[data-brand-mark="vertical-app-mark"]')).not.toBeNull();
    expect(card?.querySelector("hr.lg-glass-divider")).not.toBeNull();

    expect(
      screen.getByRole("heading", { level: 1, name: /Sign in to Diversified/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(LOGIN.welcome)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toHaveClass(
      "lg-btn-glass",
    );
    expect(screen.getByTestId("google-logo")).toBeInTheDocument();

    const termsLink = screen.getByRole("link", { name: "Terms" });
    expect(termsLink).toHaveAttribute("href", "/terms");

    const privacyLink = screen.getByRole("link", { name: "Privacy" });
    expect(privacyLink).toHaveAttribute("href", "/privacy");

    expect(container.textContent).not.toMatch(/WorkOS|AuthKit|WORKOS_/i);
    assertNoJargon(container);
  });
});

describe("LoginPage", () => {
  beforeEach(() => {
    getServerAuthSessionMock.mockReset();
    redirectMock.mockReset();
    getServerAuthSessionMock.mockResolvedValue({ user: null });
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sets noindex metadata and renders minimal Liquid Glass header with centered SignInCard", async () => {
    expect(loginMetadata.title).toBe(`Sign in · ${BRAND.name}`);
    expect(loginMetadata.description).toBe(LOGIN.metaDescription);
    expect(loginMetadata.robots).toEqual({ index: false, follow: false });

    const tree = await resolveServerElements(
      LoginPage({ searchParams: Promise.resolve({ returnTo: "/progress" }) }),
    );
    const { container } = render(tree);

    const banner = screen.getByRole("banner");
    expect(banner).toHaveClass("lg-glass-bar");
    expect(within(banner).getByRole("link", { name: BRAND.homeLabel })).toHaveAttribute("href", "/");
    expect(within(banner).getByRole("button", { name: "Dark mode" })).toBeInTheDocument();

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main.querySelector("section.lg-glass-sheet")).not.toBeNull();
    expect(
      within(main).getByRole("heading", { level: 1, name: LOGIN.heading }),
    ).toBeInTheDocument();
    expect(
      within(main).getByRole("button", { name: "Continue with Google" }),
    ).toBeInTheDocument();
    expect(redirectMock).not.toHaveBeenCalled();
    assertNoJargon(container);
  });

  it("redirects signed-in visitors to sanitized returnTo unless an error query param is present", async () => {
    getServerAuthSessionMock.mockResolvedValue({
      user: { id: "user_1", email: "a@example.com" },
    });
    redirectMock.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });

    await expect(
      resolveServerElements(
        LoginPage({ searchParams: Promise.resolve({ returnTo: ["//evil.example", "/ignored"] }) }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/learn");

    redirectMock.mockReset();
    const errorTree = await resolveServerElements(
      LoginPage({ searchParams: Promise.resolve({ error: "oauth_cancelled" }) }),
    );
    render(errorTree);
    expect(redirectMock).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(LOGIN.errors.oauth_cancelled);
  });
});
