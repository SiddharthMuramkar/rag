import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("keeps the button's place while auth is loading, with nothing to press or read out", () => {
    const { container } = renderWithAuth({ enabled: true, loading: true, user: null });
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstElementChild).toHaveClass("account-button");
    expect(screen.queryByRole("button")).toBeNull();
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

  it("shows only a round button when signed in, and opens a menu with everything else", () => {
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
      },
    );

    // Closed: no name, address or sign out on the page.
    expect(screen.queryByText("Siddharth M")).not.toBeInTheDocument();
    expect(screen.queryByText("siddharth@example.com")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent("S");

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(menu).getByText("Siddharth M")).toBeInTheDocument();
    expect(within(menu).getByText("siddharth@example.com")).toBeInTheDocument();

    // Appearance Light / Dark radio controls toggle theme cleanly
    const lightRadio = within(menu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(menu).getByRole("menuitemradio", { name: "Dark" });
    expect(lightRadio).toHaveAttribute("aria-checked", "true");
    expect(darkRadio).toHaveAttribute("aria-checked", "false");

    fireEvent.click(darkRadio);
    expect(darkRadio).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // The page's own links are in the menu too.
    expect(within(menu).getByRole("menuitem", { name: "All Lessons" })).toHaveAttribute(
      "href",
      "/learn",
    );

    // Sign out is a POST Server Action form submit button inside the menu
    const signOutBtn = within(menu).getByRole("menuitem", { name: "Sign out" });
    expect(signOutBtn).toHaveAttribute("type", "submit");
    expect(menu.querySelector("form")).toContainElement(signOutBtn);

    // Clicking an extra button item fires onSelect and closes menu
    const unlockItem = within(menu).getByRole("menuitemcheckbox", { name: "Unlock all lessons" });
    fireEvent.click(unlockItem);
    expect(onRestart).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("supports ArrowDown/ArrowUp/Home/End roving focus, Escape focus restoration, and outside pointerdown close", () => {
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
    trigger.focus();

    // ArrowDown on trigger opens menu and focuses first menu item (Light radio)
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const menu = screen.getByRole("menu", { name: "Account menu" });
    const lightRadio = within(menu).getByRole("menuitemradio", { name: "Light" });
    const darkRadio = within(menu).getByRole("menuitemradio", { name: "Dark" });
    const lessonsItem = within(menu).getByRole("menuitem", { name: "Go to Lessons" });
    const signOutBtn = within(menu).getByRole("menuitem", { name: "Sign out" });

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

    // ArrowUp on trigger opens menu and focuses last item (Sign out)
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    const reopenedMenu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(reopenedMenu).getByRole("menuitem", { name: "Sign out" })).toHaveFocus();

    // Outside pointerdown closes menu cleanly
    fireEvent.pointerDown(document.body);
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
  });
});
