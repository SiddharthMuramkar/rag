import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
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

afterEach(() => {
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("AuthNavControl", () => {
  it("renders nothing when auth is disabled (offline/test mode)", () => {
    const { container } = renderWithAuth({ enabled: false, loading: false, user: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the button's place with a quiet circular skeleton while auth is loading", () => {
    const { container, rerender } = renderWithAuth({ enabled: true, loading: true, user: null });
    const skeleton = container.firstElementChild as HTMLElement;
    expect(skeleton).toHaveAttribute("aria-hidden", "true");
    expect(skeleton).toHaveAttribute("data-testid", "account-placeholder");
    expect(skeleton).toHaveClass("account-button", "h-[30px]", "w-[30px]", "rounded-full");
    expect(screen.queryByRole("button")).toBeNull();

    rerender(
      <DiversifiedAuthContext.Provider value={{ enabled: true, loading: true, user: null }}>
        <AuthNavControl variant="header" />
      </DiversifiedAuthContext.Provider>,
    );
    expect(container.firstElementChild).toHaveClass("account-button", "h-8", "w-8", "rounded-full");
  });

  it("renders a native anchor Liquid Glass pill link to /login (with sanitized returnTo) when signed out", () => {
    const { rerender } = renderWithAuth(
      { enabled: true, loading: false, user: null },
      { variant: "header" },
    );

    const signInLink = screen.getByRole("link", { name: "Sign in" });
    expect(signInLink.tagName).toBe("A");
    expect(signInLink).toHaveAttribute("href", "/login");
    expect(signInLink).toHaveClass("lg-btn-glass");

    rerender(
      <DiversifiedAuthContext.Provider value={{ enabled: true, loading: false, user: null }}>
        <AuthNavControl variant="studio" returnTo="/learn/valuation" />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn%2Fvaluation",
    );

    // Unsafe protocol-relative returnTo is sanitized back to /learn.
    rerender(
      <DiversifiedAuthContext.Provider value={{ enabled: true, loading: false, user: null }}>
        <AuthNavControl variant="studio" returnTo="//evil.example/steal" />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );
  });

  it("shows only a quiet 30px Liquid Glass avatar when signed in, and opens a Liquid Glass popover menu", () => {
    const onRestart = vi.fn();
    const signOutAction = vi.fn();

    const { container } = renderWithAuth(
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
          {
            id: "unlock",
            label: "Unlock all lessons",
            active: false,
            separatorBefore: true,
            onSelect: onRestart,
          },
        ],
        extraMenuContent: <div>Export progress helper</div>,
      },
    );

    // Closed: no name, address, or sign out on the page.
    expect(screen.queryByText("Siddharth M")).not.toBeInTheDocument();
    expect(screen.queryByText("siddharth@example.com")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toHaveClass("lg-btn-icon", "h-[30px]", "w-[30px]", "rounded-full");
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent("S");
    assertNoJargon(container);

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).toHaveClass("account-button-open");
    expect(trigger).not.toHaveClass("lg-btn-ink");

    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu).toHaveClass("lg-glass-popover");
    expect(menu.querySelector(".lg-glass-divider")).not.toBeNull();
    expect(menu.querySelector(".lg-glass-segment")).not.toBeNull();
    expect(within(menu).getByText("Siddharth M")).toBeInTheDocument();
    expect(within(menu).getByText("siddharth@example.com")).toBeInTheDocument();
    assertNoJargon(container);

    // Appearance Light / Dark radio controls toggle theme cleanly with active glass segment pill
    const lightRadio = within(menu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(menu).getByRole("menuitemradio", { name: "Dark" });
    expect(lightRadio).toHaveAttribute("aria-checked", "true");
    expect(lightRadio).toHaveClass("lg-glass-segment-active");
    expect(darkRadio).toHaveAttribute("aria-checked", "false");

    fireEvent.click(darkRadio);
    expect(darkRadio).toHaveAttribute("aria-checked", "true");
    expect(darkRadio).toHaveClass("lg-glass-segment-active");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // Contextual links, custom content, and separators render inside the menu
    expect(within(menu).getByRole("menuitem", { name: "All Lessons" })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(within(menu).getByText("Export progress helper")).toBeInTheDocument();
    expect(within(menu).getAllByRole("separator").length).toBeGreaterThanOrEqual(4);

    // Sign out is a POST Server Action form submit button inside the menu
    const signOutBtn = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOutBtn).toHaveAttribute("type", "submit");
    expect(menu.querySelector("form")).toContainElement(signOutBtn);

    // Clicking an extra button item fires onSelect and closes menu
    const unlockItem = within(menu).getByRole("menuitemcheckbox", { name: "Unlock all lessons" });
    expect(unlockItem.querySelector('[data-state="off"]')).toHaveClass(
      "bg-[color-mix(in_srgb,var(--ink)_50%,transparent)]",
    );
    fireEvent.click(unlockItem);
    expect(onRestart).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("supports ArrowDown/ArrowUp/ArrowLeft/ArrowRight/Home/End roving focus, Escape focus restoration, Tab, closeSignal, and outside pointerdown close", () => {
    const onOpenChange = vi.fn();
    const { rerender } = renderWithAuth(
      {
        enabled: true,
        loading: false,
        user: SIGNED_IN_USER,
        signOutAction: vi.fn(),
      },
      {
        variant: "header",
        closeSignal: 0,
        onOpenChange,
        extraMenuItems: [{ id: "lessons", label: "Go to Lessons", href: "/learn" }],
      },
    );

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toHaveClass("h-8", "w-8", "lg-btn-icon");
    trigger.focus();

    // ArrowDown on trigger opens menu and focuses first menu item (Light radio)
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    const menu = screen.getByRole("menu", { name: "Account menu" });
    const lightRadio = within(menu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(menu).getByRole("menuitemradio", { name: "Dark" });
    const lessonsItem = within(menu).getByRole("menuitem", { name: "Go to Lessons" });
    const signOutBtn = within(menu).getByRole("menuitem", { name: "Sign out" });

    expect(lightRadio).toHaveFocus();

    // ArrowRight / ArrowLeft move between appearance radios
    fireEvent.keyDown(menu, { key: "ArrowRight" });
    expect(darkRadio).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowLeft" });
    expect(lightRadio).toHaveFocus();

    // ArrowDown cycles forward
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(darkRadio).toHaveFocus();

    // End jumps to last item (Sign out)
    fireEvent.keyDown(menu, { key: "End" });
    expect(signOutBtn).toHaveFocus();

    // ArrowUp moves backward to Go to Lessons
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(lessonsItem).toHaveFocus();

    // Home jumps back to first item (Light)
    fireEvent.keyDown(menu, { key: "Home" });
    expect(lightRadio).toHaveFocus();

    // Escape closes menu and restores focus to avatar trigger
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);

    // ArrowUp on trigger opens menu and focuses last item (Sign out)
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    const reopenedMenu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(reopenedMenu).getByRole("menuitem", { name: "Sign out" })).toHaveFocus();

    // Tab closes the menu cleanly
    fireEvent.keyDown(reopenedMenu, { key: "Tab" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Outside pointerdown closes menu cleanly
    fireEvent.click(trigger);
    expect(screen.getByRole("menu", { name: "Account menu" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Incrementing closeSignal closes an open menu
    fireEvent.click(trigger);
    expect(screen.getByRole("menu", { name: "Account menu" })).toBeInTheDocument();
    rerender(
      <DiversifiedAuthContext.Provider
        value={{ enabled: true, loading: false, user: SIGNED_IN_USER, signOutAction: vi.fn() }}
      >
        <AuthNavControl variant="header" closeSignal={1} onOpenChange={onOpenChange} />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("signs out from the account menu, and forgets the progress kept on this device", async () => {
    const signOutAction = vi.fn();
    window.localStorage.setItem("diversified:progress:1", "{}");
    renderWithAuth({ enabled: true, loading: false, user: SIGNED_IN_USER, signOutAction });
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const menu = screen.getByRole("menu", { name: "Account menu" });
    fireEvent.submit(within(menu).getByRole("menuitem", { name: "Sign out" }).closest("form")!);
    await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem("diversified:progress:1")).toBeNull();
  });

  it("renders a compact Liquid Glass row without exposing raw email in mobile variant and forgets progress on sign out", async () => {
    const signOutAction = vi.fn();
    window.localStorage.setItem("diversified:progress:1", "{}");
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
        signOutAction,
      },
      { variant: "mobile" },
    );

    expect(container.firstElementChild).toHaveClass("lg-glass-tile");
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("analyst")).toBeInTheDocument();
    expect(screen.queryByText("analyst@example.com")).not.toBeInTheDocument();
    const signOutBtn = screen.getByRole("button", { name: "Sign out" });
    expect(signOutBtn).toHaveAttribute("type", "submit");
    expect(signOutBtn).toHaveClass("lg-btn-ghost");
    const form = container.querySelector("form")!;
    expect(form).toContainElement(signOutBtn);

    fireEvent.submit(form);
    await waitFor(() => expect(signOutAction).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem("diversified:progress:1")).toBeNull();
  });
});
