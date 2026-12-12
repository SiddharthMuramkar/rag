import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetIosBridgeForTests } from "@/lib/ios/bridge";
import { _resetIosBridgeStoreForTests } from "@/lib/ios/useIosBridge";
import { LoginCardActions } from "./LoginCardActions";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function clearNativeBridge() {
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "__DIVERSIFIED_NATIVE_ENV__");
}

describe("LoginCardActions (Apple + Google OAuth & native iOS bridge)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    clearNativeBridge();
    _resetIosBridgeForTests();
    _resetIosBridgeStoreForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearNativeBridge();
    _resetIosBridgeForTests();
    _resetIosBridgeStoreForTests();
  });

  it("renders Continue with Apple ABOVE Continue with Google with >= 46px height", () => {
    render(<LoginCardActions />);

    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveTextContent("Continue with Apple");
    expect(buttons[1]).toHaveTextContent("Continue with Google");
    expect(buttons[0]?.className).toContain("min-h-[46px]");
    expect(buttons[1]?.className).toContain("min-h-[46px]");
    expect(screen.getByTestId("apple-logo")).toBeInTheDocument();
    expect(screen.getByTestId("google-logo")).toBeInTheDocument();
  });

  it("starts Apple OAuth via POST /api/auth/apple on web and navigates to AppleOAuth URL", async () => {
    const onNavigate = vi.fn();
    const authUrl = "https://api.workos.com/user_management/authorize?provider=AppleOAuth&state=a1";
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, provider: "AppleOAuth", url: authUrl }));

    render(<LoginCardActions returnTo="/learn/accounting" onNavigate={onNavigate} />);
    const appleBtn = screen.getByRole("button", { name: "Continue with Apple" });
    fireEvent.click(appleBtn);

    expect(appleBtn).toBeDisabled();
    expect(appleBtn).toHaveAttribute("aria-busy", "true");
    expect(appleBtn).toHaveTextContent("Redirecting to Apple…");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/auth/apple",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ returnTo: "/learn/accounting" }),
        }),
      );
      expect(onNavigate).toHaveBeenCalledWith(authUrl);
    });
  });

  it("routes Apple and Google sign-in through iosBridge.auth.signIn when running inside native WKWebView", async () => {
    const postMessage = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        data: { authenticated: true, redirectTo: "/learn/valuation" },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "user_cancelled", message: "Cancelled" },
      });

    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: { postMessage } } },
    });

    const onNavigate = vi.fn();
    const { rerender } = render(
      <LoginCardActions returnTo="/learn/valuation" onNavigate={onNavigate} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Continue with Apple" }));
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "auth.signIn",
          payload: { provider: "apple", returnTo: "/learn/valuation" },
        }),
      );
      expect(onNavigate).toHaveBeenCalledWith("/learn/valuation");
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Reset via pageshow and test native cancellation on Google
    const pageShow = new Event("pageshow") as PageTransitionEvent;
    Object.defineProperty(pageShow, "persisted", { value: true });
    window.dispatchEvent(pageShow);

    rerender(<LoginCardActions returnTo="/learn" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Google sign-in was canceled/i);
  });
});
