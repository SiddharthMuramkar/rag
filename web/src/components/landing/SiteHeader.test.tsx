import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DISABLED_AUTH_STATE, DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { SITE } from "@/copy/landing";
import { SiteHeader } from "./SiteHeader";

const VISITOR: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const LEARNER: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "user_alex", email: "alex@example.com", firstName: "Alex", lastName: "Learner" },
  signOutAction: vi.fn(() => Promise.resolve()),
};
const show = (auth: DiversifiedAuthState, at?: "courses" | "login") =>
  render(<DiversifiedAuthContext.Provider value={auth}><SiteHeader at={at} /></DiversifiedAuthContext.Provider>);

beforeEach(() => {
  document.documentElement.classList.remove("dark");
  document.documentElement.dataset.theme = "light";
});

describe("the header of the public pages", () => {
  it("gives a visitor the courses, a way in and a light switch", () => {
    show(VISITOR);
    expect(screen.getByRole("link", { name: "Diversified home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: SITE.courses })).toHaveAttribute("href", "/curriculum");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login?returnTo=%2Flearn");
    const light = screen.getByRole("button", { name: SITE.darkMode });
    expect(light).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(light);
    expect(light).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
  });

  it("says which page you are on, and leaves the sign-in link off the sign-in page", () => {
    const { unmount } = show(VISITOR, "courses");
    expect(screen.getByRole("link", { name: SITE.courses })).toHaveAttribute("aria-current", "page");
    unmount();
    show(VISITOR, "login");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByRole("link", { name: SITE.courses })).not.toHaveAttribute("aria-current");
  });

  it("offers no sign-in where sign-in is switched off", () => {
    show(DISABLED_AUTH_STATE);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByRole("button", { name: SITE.darkMode })).toBeInTheDocument();
  });

  it("gives a learner their own menu, starting with the way back to their lessons", async () => {
    show(LEARNER);
    fireEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([SITE.yourLessons, "Progress", "Sign out"]);
    expect(within(menu).getByRole("menuitem", { name: SITE.yourLessons })).toHaveAttribute("href", "/learn");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("button", { name: SITE.darkMode })).toBeNull();
  });
});
