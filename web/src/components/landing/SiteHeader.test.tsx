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
  it("renders .rex-glass-nav header (without double .lg-glass), .lg-glass-segment primary links, Start Learning CTA, and ThemeToggle when signed out", () => {
    const { container } = renderHeader({
      enabled: true,
      loading: false,
      user: null,
    });

    const header = container.querySelector("header")!;
    expect(header.className).toContain("rex-glass-nav");
    expect(header.className).not.toContain("lg-glass");

    const navEl = screen.getByRole("navigation", { name: "Primary" });
    expect(navEl.className).toContain("lg-glass-segment");
    expect(navEl.className).toContain("h-9");
    const desktopNav = within(navEl);
    const navLinks = desktopNav.getAllByRole("link");
    expect(navLinks.map((link) => link.textContent)).toEqual(["Curriculum", "How It Works"]);
    expect(navLinks.map((link) => link.getAttribute("href"))).toEqual([
      "/curriculum",
      "/how-it-works",
    ]);

    expect(screen.getByRole("link", { name: "Start Learning" })).toHaveAttribute(
      "href",
      "/learn",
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

  it("hides standalone ThemeToggle and renders ONLY a quiet 36px avatar button with .lg-glass-popover menu when signed in", () => {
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
    expect(avatarBtn.className).toContain("h-9");
    expect(avatarBtn.className).toContain("w-9");
    expect(avatarBtn).toHaveAttribute("aria-haspopup", "menu");
    expect(avatarBtn).toHaveAttribute("aria-expanded", "false");

    // Clicking opens the Liquid Glass popover containing profile, Light/Dark, Lessons link, and Sign out
    fireEvent.click(avatarBtn);
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(menu.className).toContain("lg-glass-popover");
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

  it("opens a floating .lg-glass-sheet mobile drawer with plain links, Light/Dark Appearance switcher, and zero jargon", () => {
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
      "/learn",
    );
    expect(within(dialog).getByRole("link", { name: "All Lessons" })).toHaveAttribute(
      "href",
      "/learn",
    );

    // Mobile drawer includes Light/Dark Appearance switcher
    const appearance = within(dialog).getByRole("group", { name: "Appearance" });
    const lightBtn = within(appearance).getByRole("button", { name: "Light" });
    const darkBtn = within(appearance).getByRole("button", { name: "Dark" });
    expect(lightBtn).toHaveAttribute("aria-pressed", "true");
    expect(darkBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(darkBtn);
    expect(darkBtn).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    fireEvent.click(lightBtn);
    expect(lightBtn).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");

    expect(dialog.textContent).not.toMatch(/studio|pure-svg|widgets|ACC-101/i);

    // Uses iOS-safe body scroll lock, .lg-scrim backdrop, safe-area sheet offsets, and overscroll-contain
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.overflow).toBe("hidden");
    expect(dialog.className).toContain("overscroll-contain");
    expect(dialog.className).toContain("var(--safe-top)");
    const backdrop = document.querySelector('[data-sheet-backdrop="true"]');
    expect(backdrop?.className).toContain("lg-scrim");
  });
});
