import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "@/components/auth/authContext";
import { SiteHeader } from "./SiteHeader";

function renderHeader(auth: DiversifiedAuthState) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <SiteHeader />
    </DiversifiedAuthContext.Provider>,
  );
}

afterEach(() => {
  document.body.style.overflow = "";
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("data-theme");
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("SiteHeader", () => {
  it("renders .lg-glass nav with 2 primary links, Start Learning CTA, and ThemeToggle when signed out", () => {
    const { container } = renderHeader({
      enabled: true,
      loading: false,
      user: null,
    });

    const header = container.querySelector("header")!;
    expect(header.className).toContain("lg-glass");
    expect(header.className).toContain("rex-glass-nav");

    const desktopNav = within(screen.getByRole("navigation", { name: "Primary" }));
    const navLinks = desktopNav.getAllByRole("link");
    expect(navLinks.map((link) => link.textContent)).toEqual(["Curriculum", "How It Works"]);
    expect(navLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/curriculum",
      "/how-it-works",
    ]);

    expect(screen.getByRole("link", { name: "Start Learning" })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("button", { name: "Dark mode" })).toBeInTheDocument();

    expect(screen.queryByRole("link", { name: /Widgets/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Studio/i })).not.toBeInTheDocument();
  });

  it("keeps standalone ThemeToggle visible in offline mode when auth is disabled", () => {
    renderHeader({
      enabled: false,
      loading: false,
      user: null,
    });

    expect(screen.getByRole("button", { name: "Dark mode" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Account menu" })).not.toBeInTheDocument();
  });

  it("hides standalone ThemeToggle and renders ONLY a quiet 30px avatar button when signed in", () => {
    const signOutAction = vi.fn();
    renderHeader({
      enabled: true,
      loading: false,
      user: {
        id: "user_42",
        email: "alex@example.com",
        firstName: "Alex",
        lastName: "Learner",
      },
      signOutAction,
    });

    // Zero standalone ThemeToggle, zero inline email/name or Sign out text
    expect(screen.queryByRole("button", { name: "Dark mode" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Light mode" })).not.toBeInTheDocument();
    expect(screen.queryByText("alex@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("Alex Learner")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();

    const avatarBtn = screen.getByRole("button", { name: "Account menu" });
    expect(avatarBtn.className).toContain("h-[30px]");
    expect(avatarBtn.className).toContain("w-[30px]");
    expect(avatarBtn).toHaveAttribute("aria-haspopup", "menu");
    expect(avatarBtn).toHaveAttribute("aria-expanded", "false");

    // Clicking opens the Liquid Glass popover containing profile, Light/Dark, Lessons link, and Sign out
    fireEvent.click(avatarBtn);
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu.className).toContain("lg-glass-sheet");
    expect(within(menu).getByText("Alex Learner")).toBeInTheDocument();
    expect(within(menu).getByText("alex@example.com")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "Light" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Go to Lessons" })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(within(menu).getByRole("menuitem", { name: "Sign out" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it("opens a .lg-glass-sheet mobile drawer with plain links and zero jargon", () => {
    renderHeader({
      enabled: true,
      loading: false,
      user: null,
    });

    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));

    const dialog = screen.getByRole("dialog", { name: "Mobile navigation" });
    expect(dialog.className).toContain("lg-glass-sheet");
    expect(within(dialog).getByRole("link", { name: "Start Learning" })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(within(dialog).getByRole("link", { name: "All Lessons" })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(dialog.textContent).not.toMatch(/studio|pure-svg|widgets|ACC-101/i);
  });
});
