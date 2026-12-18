import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "@/components/auth/authContext";
import { assertNoJargon } from "@/test/assertNoJargon";
import { AppHeader, SIGN_IN_HREF, type AppHeaderProps } from "./AppHeader";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const USER = { id: "u1", email: "alex@example.com", firstName: "Alex", lastName: "Learner" };
const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: USER,
  signOutAction: async () => {},
};
const SIGNED_OUT: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const LOADING: DiversifiedAuthState = { enabled: true, loading: true, user: null };
const AUTH_OFF: DiversifiedAuthState = { enabled: false, loading: false, user: null };

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => vi.unstubAllGlobals());

function renderHeader(props: AppHeaderProps, auth: DiversifiedAuthState = SIGNED_IN) {
  const utils = render(
    <DiversifiedAuthContext.Provider value={auth}>
      <AppHeader {...props} />
    </DiversifiedAuthContext.Provider>,
  );
  const header = utils.container.querySelector("header");
  if (!header) throw new Error("header not rendered");
  return { ...utils, header };
}

/** Interactive controls other than the logo link. */
function controls(header: HTMLElement): HTMLElement[] {
  return Array.from(header.querySelectorAll<HTMLElement>("a, button")).filter(
    (el) => el.getAttribute("aria-label") !== "Diversified home",
  );
}

function expectQuietChrome(header: HTMLElement) {
  expect(header.className).toContain("lg-glass-bar");
  expect(header.className).toContain("sticky");
  expect(header.className).toContain("top-0");
  expect(header.className).toContain("z-40");
  expect(header.className).toContain("h-[52px]");
  expect(header.textContent).not.toMatch(/alex@example\.com|Alex|Learner|signed in as/i);
  expect(within(header).queryByRole("button", { name: /dark mode|theme/i })).toBeNull();
  expect(header.querySelector('a[href^="/dev"]')).toBeNull();
  expect(() => assertNoJargon(header)).not.toThrow();
}

describe("AppHeader public", () => {
  it("shows logo, public nav links, mobile menu button, and native Sign in when signed out", () => {
    const { header } = renderHeader({ variant: "public", active: "home" }, SIGNED_OUT);
    expect(screen.getByRole("link", { name: "Diversified home" })).toHaveAttribute("href", "/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Lessons" })).toHaveAttribute("href", "/lessons");
    expect(within(nav).getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      "#how-it-works",
    );
    const signIn = screen.getByRole("link", { name: "Sign in" });
    expect(signIn).toHaveAttribute("href", SIGN_IN_HREF);
    expect(SIGN_IN_HREF).toBe("/login?returnTo=%2Flearn");
    expect(screen.getByRole("button", { name: "Open navigation menu" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expectQuietChrome(header);
  });

  it("shows Continue learning and the avatar menu instead of Sign in when someone is signed in", () => {
    const { header } = renderHeader({ variant: "public", active: "lessons" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Lessons" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      "/#how-it-works",
    );
    expect(screen.getByRole("link", { name: "Continue learning" })).toHaveAttribute("href", "/learn");
    expect(screen.getByRole("button", { name: "Account" })).toHaveTextContent("A");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expectQuietChrome(header);
  });

  it("opens and closes the mobile navigation drawer, portals outside the header backdrop root, and closes on Escape or outside focus", () => {
    const { header } = renderHeader({ variant: "public", active: "home" }, SIGNED_OUT);
    const toggle = screen.getByRole("button", { name: "Open navigation menu" });
    expect(toggle.className).toContain("lg-btn-icon");
    expect(toggle.className).toContain("text-[var(--ink)]");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle.className).toContain("lg-btn-ink");
    expect(toggle.className).not.toContain("text-[var(--ink)]");

    const mobileNav = screen.getByRole("navigation", { name: "Navigation menu" });
    expect(header.contains(mobileNav)).toBe(false);
    expect(within(mobileNav).getByRole("link", { name: "Lessons" })).toHaveAttribute("href", "/lessons");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Navigation menu" })).toBeNull();
    expect(document.activeElement).toBe(toggle);

    // Tabbing / focusing an element outside header + drawer closes the drawer
    const outsideBtn = document.createElement("button");
    outsideBtn.textContent = "Outside";
    document.body.appendChild(outsideBtn);
    try {
      fireEvent.click(toggle);
      expect(screen.getByRole("navigation", { name: "Navigation menu" })).toBeInTheDocument();
      fireEvent.focusIn(outsideBtn);
      expect(screen.queryByRole("navigation", { name: "Navigation menu" })).toBeNull();
    } finally {
      outsideBtn.remove();
    }
  });

  it("keeps signed-in mobile navigation drawer and Account menu mutually exclusive with clean keyboard focus", () => {
    renderHeader({ variant: "public", active: "home" }, SIGNED_IN);
    const navToggle = screen.getByRole("button", { name: "Open navigation menu" });
    const accountTrigger = screen.getByRole("button", { name: "Account" });

    // Open Navigation then open Account -> Navigation closes, Account opens & takes roving focus
    fireEvent.click(navToggle);
    expect(screen.getByRole("navigation", { name: "Navigation menu" })).toBeInTheDocument();
    expect(screen.queryByRole("menu", { name: "Account" })).toBeNull();

    fireEvent.click(accountTrigger);
    expect(screen.queryByRole("navigation", { name: "Navigation menu" })).toBeNull();
    expect(navToggle).toHaveAttribute("aria-expanded", "false");
    const accountMenu = screen.getByRole("menu", { name: "Account" });
    expect(accountMenu).toBeInTheDocument();
    expect(within(accountMenu).getByRole("menuitemradio", { name: "Light" })).toHaveFocus();

    // Reverse: open Navigation while Account is open -> Account closes, only Navigation remains open & focused
    fireEvent.click(navToggle);
    expect(screen.queryByRole("menu", { name: "Account" })).toBeNull();
    expect(accountTrigger).toHaveAttribute("aria-expanded", "false");
    const mobileNav = screen.getByRole("navigation", { name: "Navigation menu" });
    expect(mobileNav).toBeInTheDocument();
    expect(within(mobileNav).getByRole("link", { name: "Home" })).toHaveFocus();

    // Escape closes Navigation and restores focus to the Navigation button
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Navigation menu" })).toBeNull();
    expect(document.activeElement).toBe(navToggle);
  });

  it("keeps Sign in when sign-in is switched off, and a quiet placeholder while checking", () => {
    renderHeader({ variant: "public" }, AUTH_OFF);
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    const { header } = renderHeader({ variant: "public" }, LOADING);
    expect(within(header).getByTestId("account-placeholder")).toHaveAttribute("aria-hidden", "true");
    expect(within(header).queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("hides nav and redundant Sign in link when hideSignIn is set (e.g. on /login)", () => {
    const { header } = renderHeader({ variant: "public", hideSignIn: true }, SIGNED_OUT);
    expect(within(header).queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(controls(header)).toHaveLength(0);
    expectQuietChrome(header);
  });
});

describe("AppHeader app", () => {
  it("links the logo quietly to home and marks the active section", () => {
    const { header } = renderHeader({ variant: "app", active: "progress" });
    expect(screen.getByRole("link", { name: "Diversified home" })).toHaveAttribute("href", "/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    const lessons = within(nav).getByRole("link", { name: "Lessons" });
    const progress = within(nav).getByRole("link", { name: "Progress" });
    expect(lessons).toHaveAttribute("href", "/learn");
    expect(progress).toHaveAttribute("href", "/progress");
    expect(progress).toHaveAttribute("aria-current", "page");
    expect(lessons).not.toHaveAttribute("aria-current");
    expect(controls(header)).toHaveLength(3);
    expectQuietChrome(header);
  });

  it("marks nothing when no section is active", () => {
    renderHeader({ variant: "app" });
    expect(document.querySelector('[aria-current="page"]')).toBeNull();
    renderHeader({ variant: "app", active: "lessons" });
    expect(document.querySelector('[aria-current="page"]')).toHaveTextContent("Lessons");
  });

  it("offers Sign in when signed out and a person avatar when sign-in is off", () => {
    renderHeader({ variant: "app" }, SIGNED_OUT);
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    const { header } = renderHeader({ variant: "app" }, AUTH_OFF);
    const avatar = within(header).getByRole("button", { name: "Account" });
    expect(avatar.textContent).toBe("");
    expect(controls(header)).toHaveLength(3);
    expectQuietChrome(header);
  });
});

describe("AppHeader lesson", () => {
  const TITLE = "Why a project must beat the hurdle rate before it earns its keep";

  it("shows back link, truncated title (not a heading), step slot and avatar", () => {
    const { header } = renderHeader({
      variant: "lesson",
      lessonTitle: TITLE,
      stepSlot: <span>Step 2 of 5</span>,
    });
    const back = screen.getByRole("link", { name: "Lessons" });
    expect(back).toHaveAttribute("href", "/learn");
    expect(back.querySelector("svg")).not.toBeNull();
    const title = screen.getByTitle(TITLE);
    expect(title).toHaveTextContent(TITLE);
    expect(title.className).toContain("truncate");
    expect(title).toHaveAttribute("data-course-content");
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Step 2 of 5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Account" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Diversified home" })).toBeNull();
    expect(controls(header)).toHaveLength(2);
    expectQuietChrome(header);
  });

  it("uses a custom back link and still catches chrome jargon in the step slot", () => {
    const { header } = renderHeader({
      variant: "lesson",
      lessonTitle: "Valuing a bond",
      backHref: "/learn#track-2",
      stepSlot: <span>Turn 3</span>,
    });
    expect(screen.getByRole("link", { name: "Lessons" })).toHaveAttribute("href", "/learn#track-2");
    expect(() => assertNoJargon(header)).toThrow(/turn-n/);
  });
});
