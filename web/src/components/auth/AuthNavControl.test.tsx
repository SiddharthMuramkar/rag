import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { progressStorageKey } from "@/lib/curriculum/useCourseProgress";
import { _resetIosBridgeForTests } from "@/lib/ios/bridge";
import { _resetIosBridgeStoreForTests } from "@/lib/ios/useIosBridge";
import { AuthNavControl, type AuthNavControlProps } from "./AuthNavControl";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "./authContext";

const SIGNED_IN_USER = {
  id: "user_1",
  email: "siddharth@example.com",
  firstName: "Siddharth",
  lastName: "M",
};

function renderWithAuth(
  state: DiversifiedAuthState,
  props: AuthNavControlProps = {},
) {
  return render(
    <DiversifiedAuthContext.Provider value={state}>
      <AuthNavControl {...props} />
    </DiversifiedAuthContext.Provider>,
  );
}

function mockCompactViewport(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("max-width: 767px") ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

afterEach(() => {
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
  _resetIosBridgeForTests();
  _resetIosBridgeStoreForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AuthNavControl", () => {
  it("renders nothing when auth is disabled (offline/test mode)", () => {
    const { container } = renderWithAuth({ enabled: false, loading: false, user: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a quiet 30px circular skeleton while auth is loading", () => {
    const { container } = renderWithAuth({ enabled: true, loading: true, user: null });
    const skeleton = container.firstElementChild as HTMLElement;
    expect(skeleton).toHaveAttribute("aria-hidden", "true");
    expect(skeleton.className).toContain("h-[30px]");
    expect(skeleton.className).toContain("w-[30px]");
    expect(skeleton.className).toContain("rounded-full");
  });

  it("renders a native anchor link to /login (with sanitized returnTo) when signed out", () => {
    const { rerender } = renderWithAuth(
      { enabled: true, loading: false, user: null },
      { variant: "header" },
    );

    const signInLink = screen.getByRole("link", { name: "Sign in" });
    expect(signInLink.tagName).toBe("A");
    expect(signInLink).toHaveAttribute("href", "/login");

    rerender(
      <DiversifiedAuthContext.Provider value={{ enabled: true, loading: false, user: null }}>
        <AuthNavControl variant="studio" returnTo="/learn/valuation" />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn%2Fvaluation",
    );
  });

  it("preserves 30px visual avatar box with 44px after:-inset-[7px] touch expansion and opens Liquid Glass popover on desktop", () => {
    mockCompactViewport(false);
    const onRestart = vi.fn();
    const signOutAction = vi.fn();

    renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: SIGNED_IN_USER,
        signOutAction,
      },
      {
        variant: "studio",
        extraMenuItems: [
          { id: "lessons", label: "All Lessons", href: "/learn" },
          { id: "unlock", label: "Unlock all lessons", active: false, onSelect: onRestart },
        ],
        extraMenuContent: <div>Export progress helper</div>,
      },
    );

    expect(screen.queryByText("Siddharth M")).not.toBeInTheDocument();
    expect(screen.queryByText("siddharth@example.com")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger.className).toContain("h-[30px]");
    expect(trigger.className).toContain("w-[30px]");
    expect(trigger.className).toContain("after:-inset-[7px]");
    expect(trigger.className).toContain("rounded-full");
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent("S");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu.className).toContain("lg-glass-popover");
    expect(menu.querySelector(".lg-glass-divider")).not.toBeNull();
    expect(menu.querySelector(".lg-glass-segment")).not.toBeNull();
    expect(within(menu).getByText("Siddharth M")).toBeInTheDocument();
    expect(within(menu).getByText("siddharth@example.com")).toBeInTheDocument();

    const lightRadio = within(menu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(menu).getByRole("menuitemradio", { name: "Dark" });
    expect(lightRadio).toHaveAttribute("aria-checked", "true");
    expect(darkRadio).toHaveAttribute("aria-checked", "false");

    fireEvent.click(darkRadio);
    expect(darkRadio).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    expect(within(menu).getByRole("menuitem", { name: "All Lessons" })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(within(menu).getByText("Export progress helper")).toBeInTheDocument();

    const signOutBtn = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOutBtn).toHaveAttribute("type", "submit");
    expect(menu.querySelector("form")).toContainElement(signOutBtn);
    expect(within(menu).getByRole("menuitem", { name: "Delete account" })).toBeInTheDocument();

    const unlockItem = within(menu).getByRole("menuitemcheckbox", { name: "Unlock all lessons" });
    fireEvent.click(unlockItem);
    expect(onRestart).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("supports ArrowDown/ArrowUp/Home/End roving focus, Escape focus restoration, and outside pointerdown close", () => {
    mockCompactViewport(false);
    renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: SIGNED_IN_USER,
        signOutAction: vi.fn(),
      },
      {
        variant: "header",
        extraMenuItems: [{ id: "lessons", label: "Go to Lessons", href: "/learn" }],
      },
    );

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger.className).toContain("h-9");
    expect(trigger.className).toContain("w-9");
    expect(trigger.className).toContain("after:-inset-[4px]");
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const menu = screen.getByRole("menu", { name: "Account menu" });
    const lightRadio = within(menu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(menu).getByRole("menuitemradio", { name: "Dark" });
    const signOutBtn = within(menu).getByRole("menuitem", { name: "Sign out" });
    const deleteBtn = within(menu).getByRole("menuitem", { name: "Delete account" });

    expect(lightRadio).toHaveFocus();

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(darkRadio).toHaveFocus();

    fireEvent.keyDown(menu, { key: "End" });
    expect(signOutBtn).toHaveFocus();

    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(deleteBtn).toHaveFocus();

    fireEvent.keyDown(menu, { key: "Home" });
    expect(lightRadio).toHaveFocus();

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    const reopenedMenu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(reopenedMenu).getByRole("menuitem", { name: "Sign out" })).toHaveFocus();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("renders account menu inside IosBottomSheet on compact (< 768px) viewports", () => {
    mockCompactViewport(true);
    renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: SIGNED_IN_USER,
        signOutAction: vi.fn(),
      },
      { variant: "studio" },
    );

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const sheet = screen.getByRole("dialog", { name: "Siddharth M" });
    expect(sheet).toBeInTheDocument();
    expect(within(sheet).getByRole("menu", { name: "Account menu" })).toBeInTheDocument();
  });

  it("clears only the current account's progress before submitting the existing sign-out action", async () => {
    mockCompactViewport(false);
    const ownKey = progressStorageKey(SIGNED_IN_USER.id);
    const otherKey = progressStorageKey("user_2");
    window.localStorage.setItem(ownKey, JSON.stringify({ userId: SIGNED_IN_USER.id }));
    window.localStorage.setItem(otherKey, JSON.stringify({ userId: "user_2" }));
    const signOutAction = vi.fn(async () => {
      expect(window.localStorage.getItem(ownKey)).toBeNull();
      expect(window.localStorage.getItem(otherKey)).toContain("user_2");
    });
    renderWithAuth({ enabled: true, loading: false, user: SIGNED_IN_USER, signOutAction });
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const menu = screen.getByRole("menu", { name: "Account menu" });
    fireEvent.submit(within(menu).getByRole("menuitem", { name: "Sign out" }).closest("form")!);
    await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
  });

  it("runs the 2-step Delete Account flow calling POST /api/account/delete + clearing progress", async () => {
    mockCompactViewport(false);
    const ownKey = progressStorageKey(SIGNED_IN_USER.id);
    window.localStorage.setItem(ownKey, JSON.stringify({ userId: SIGNED_IN_USER.id }));

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, deleted: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();

    renderWithAuth(
      { enabled: true, loading: false, user: SIGNED_IN_USER, signOutAction: vi.fn() },
      { onNavigate },
    );

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete account" }));

    // Step 1: warning dialog
    const dialog = screen.getByRole("alertdialog", { name: "Delete account" });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Continue to delete" }));

    // Step 2: must type DELETE before final button enables
    const confirmBtn = within(dialog).getByRole("button", { name: "Permanently delete account" });
    expect(confirmBtn).toBeDisabled();

    const input = within(dialog).getByLabelText("Type DELETE to confirm");
    expect(input.className).toContain("text-[16px]");
    fireEvent.change(input, { target: { value: "DELETE" } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/account/delete",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ confirm: "DELETE" }),
        }),
      );
      expect(onNavigate).toHaveBeenCalledWith("/");
    });
    expect(window.localStorage.getItem(ownKey)).toBeNull();
  });

  it("uses JSON POST /api/auth/sign-out and native Apple reauth retry on 409 inside WKWebView", async () => {
    mockCompactViewport(false);
    const postMessage = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: { signedOut: true } })
      .mockResolvedValueOnce({ ok: true, data: { authorizationCode: "apple_reauth_code" } })
      .mockResolvedValueOnce({ ok: true, data: { deleted: true } });

    Object.defineProperty(window, "webkit", {
      configurable: true,
      writable: true,
      value: { messageHandlers: { diversifiedBridge: { postMessage } } },
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, code: "apple_reauth_required", message: "Confirm Apple" }),
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, deleted: true }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const onNavigate = vi.fn();

    renderWithAuth(
      { enabled: true, loading: false, user: SIGNED_IN_USER, signOutAction: vi.fn() },
      { onNavigate },
    );

    // Native sign-out
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.submit(screen.getByRole("menuitem", { name: "Sign out" }).closest("form")!);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/auth/sign-out", expect.objectContaining({ method: "POST" }));
      expect(onNavigate).toHaveBeenCalledWith("/");
    });

    // Native Apple reauth 409 -> retry with appleAuthorizationCode
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete account" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to delete" }));
    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Permanently delete account" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/account/delete",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ confirm: "DELETE", appleAuthorizationCode: "apple_reauth_code" }),
        }),
      );
    });
  });

  it("renders a compact quiet row without exposing raw email in mobile variant", () => {
    const { container } = renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: {
          id: "user_2",
          email: "analyst@example.com",
          firstName: null,
          lastName: null,
        },
        signOutAction: vi.fn(),
      },
      { variant: "mobile" },
    );

    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("analyst")).toBeInTheDocument();
    expect(screen.queryByText("analyst@example.com")).not.toBeInTheDocument();
    const signOutBtn = screen.getByRole("button", { name: "Sign out" });
    expect(signOutBtn).toHaveAttribute("type", "submit");
    expect(container.querySelector("form")).toContainElement(signOutBtn);
    expect(screen.getByRole("button", { name: "Delete account" })).toBeInTheDocument();
  });
});
