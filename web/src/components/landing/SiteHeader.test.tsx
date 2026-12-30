import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DISABLED_AUTH_STATE,
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "@/components/auth/authContext";
import {
  CURRICULUM_HREF,
  HISTORY_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
  NOTEBOOK_HREF,
} from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";
import { SiteHeader, type SiteHeaderProps } from "./SiteHeader";

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: {
    id: "user_alex",
    email: "alex@example.com",
    firstName: "Alex",
    lastName: "Learner",
  },
  signOutAction: vi.fn(() => Promise.resolve()),
};

interface DesktopMediaController {
  setDesktopMatches: (matches: boolean) => void;
}

function installMatchMedia(initialDesktopMatches: boolean): DesktopMediaController {
  let desktopMatches = initialDesktopMatches;
  const desktopListeners = new Set<(event: MediaQueryListEvent) => void>();

  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string): MediaQueryList => {
      const isDesktopQuery = query === "(min-width: 48rem)";
      return {
        get matches() {
          return isDesktopQuery ? desktopMatches : false;
        },
        media: query,
        onchange: null,
        addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
          if (type === "change" && isDesktopQuery && typeof listener === "function") {
            desktopListeners.add(listener as (event: MediaQueryListEvent) => void);
          }
        },
        removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
          if (type === "change" && isDesktopQuery && typeof listener === "function") {
            desktopListeners.delete(listener as (event: MediaQueryListEvent) => void);
          }
        },
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(() => true),
      };
    }),
  );

  return {
    setDesktopMatches(matches: boolean) {
      desktopMatches = matches;
      const event = { matches, media: "(min-width: 48rem)" } as MediaQueryListEvent;
      act(() => {
        for (const listener of Array.from(desktopListeners)) {
          listener(event);
        }
      });
    },
  };
}

function renderHeader(
  auth: DiversifiedAuthState = GUEST,
  props: SiteHeaderProps = {},
  withSiblingMain = false,
) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <SiteHeader {...props} />
      {withSiblingMain ? (
        <main>
          <button type="button">Outside control</button>
        </main>
      ) : null}
    </DiversifiedAuthContext.Provider>,
  );
}

beforeEach(() => {
  mockPathname = "/";
  document.documentElement.classList.remove("dark");
  delete document.documentElement.dataset.theme;
  document.body.style.overflow = "";
  window.localStorage.clear();
  installMatchMedia(false);
});

afterEach(() => {
  document.body.style.overflow = "";
  vi.unstubAllGlobals();
});

describe("SiteHeader desktop navigation", () => {
  it("renders Liquid Glass bar, Curriculum, How it works, Sign in, Start Learning, and Dark mode with no Map link or jargon", () => {
    mockPathname = "/curriculum";
    const { container } = renderHeader(GUEST);
    assertNoJargon(container);

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("rex-glass-nav", "lg-glass-bar");

    const primaryNav = screen.getByRole("navigation", { name: "Primary" });
    expect(primaryNav).toHaveClass("lg-glass-segment");

    const curriculumLink = within(primaryNav).getByRole("link", { name: "Curriculum" });
    const howItWorksLink = within(primaryNav).getByRole("link", { name: "How it works" });

    expect(curriculumLink).toHaveAttribute("href", CURRICULUM_HREF);
    expect(curriculumLink).toHaveAttribute("aria-current", "page");
    expect(curriculumLink).toHaveClass("lg-glass-segment-active");
    expect(howItWorksLink).toHaveAttribute("href", HOW_IT_WORKS_HREF);
    expect(howItWorksLink).not.toHaveAttribute("aria-current");
    expect(within(primaryNav).queryByRole("link", { name: "Notebook" })).toBeNull();
    expect(within(primaryNav).queryByRole("link", { name: "Progress" })).toBeNull();
    expect(within(primaryNav).queryByRole("link", { name: "History" })).toBeNull();
    expect(screen.queryByRole("link", { name: /map/i })).toBeNull();
    expect(container.querySelector('a[href="/map"]')).toBeNull();

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );
    const startLearning = screen.getByRole("link", { name: "Start Learning" });
    expect(startLearning).toHaveAttribute("href", JOURNEY_HREF);
    expect(startLearning).toHaveClass("lg-btn-ink");

    const themeBtn = screen.getByRole("button", { name: "Dark mode" });
    expect(themeBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(themeBtn);
    expect(themeBtn).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
  });

  it("supports both `at` and `activeNav` props and omits Sign in on the login page", () => {
    const { unmount } = renderHeader(GUEST, { at: "courses" });
    const nav1 = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav1).getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav1).getByRole("link", { name: "How it works" })).not.toHaveAttribute(
      "aria-current",
    );
    unmount();

    const second = renderHeader(GUEST, { activeNav: "how-it-works" });
    const nav2 = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav2).getByRole("link", { name: "How it works" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav2).getByRole("link", { name: "Curriculum" })).not.toHaveAttribute(
      "aria-current",
    );
    second.unmount();

    renderHeader(GUEST, { at: "login" });
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.getByRole("button", { name: "Dark mode" })).toBeInTheDocument();
  });

  it("omits auth controls when auth is disabled while keeping primary links and theme toggle", () => {
    const { container } = renderHeader(DISABLED_AUTH_STATE);
    assertNoJargon(container);

    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Account menu" })).toBeNull();
    expect(screen.getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );
    expect(screen.getByRole("link", { name: "Start Learning" })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );
    expect(screen.getByRole("button", { name: "Dark mode" })).toBeInTheDocument();
  });

  it("shows Notebook nav link and compact account popover (without standalone theme button) when signed in", () => {
    mockPathname = "/notebook";
    const { container } = renderHeader(SIGNED_IN);
    assertNoJargon(container);

    const primaryNav = screen.getByRole("navigation", { name: "Primary" });
    const notebookLink = within(primaryNav).getByRole("link", { name: "Notebook" });
    expect(notebookLink).toHaveAttribute("href", NOTEBOOK_HREF);
    expect(notebookLink).toHaveAttribute("aria-current", "page");

    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Dark mode" })).toBeNull();

    const accountBtn = screen.getByRole("button", { name: "Account menu" });
    expect(accountBtn).toHaveTextContent("A");
    fireEvent.click(accountBtn);

    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(menu).getByText("Alex Learner")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Go to Lessons" })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );
    expect(within(menu).getByRole("menuitem", { name: "Notebook" })).toHaveAttribute(
      "href",
      NOTEBOOK_HREF,
    );
    expect(within(menu).getByRole("menuitem", { name: "History" })).toHaveAttribute(
      "href",
      HISTORY_HREF,
    );
    expect(within(menu).getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });
});

describe("SiteHeader mobile navigation sheet", () => {
  it("opens, locks scroll, inerts siblings, traps Tab focus, and restores focus on close", () => {
    mockPathname = "/how-it-works";
    const { container } = renderHeader(GUEST, {}, true);
    const main = container.querySelector("main")!;
    const openBtn = screen.getByRole("button", { name: "Open navigation menu" });

    expect(openBtn).toHaveAttribute("aria-expanded", "false");
    expect(openBtn).toHaveAttribute("aria-controls", "mobile-nav-sheet");

    fireEvent.click(openBtn);
    const dialog = screen.getByRole("dialog", { name: "Mobile navigation" });
    expect(dialog).toHaveAttribute("id", "mobile-nav-sheet");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("lg-glass-sheet");
    expect(document.body.style.overflow).toBe("hidden");
    expect(main).toHaveAttribute("inert", "");
    expect(main).toHaveAttribute("aria-hidden", "true");

    const drawerHomeLink = within(dialog).getByRole("link", { name: "Diversified home" });
    const drawerSignInLink = within(dialog).getByRole("link", { name: "Sign in" });
    expect(document.activeElement).toBe(drawerHomeLink);

    const mobileNav = within(dialog).getByRole("navigation", { name: "Mobile sections" });
    expect(within(mobileNav).getByRole("link", { name: "Curriculum" })).toHaveAttribute(
      "href",
      CURRICULUM_HREF,
    );
    const activeHowItWorks = within(mobileNav).getByRole("link", { name: /How it works/ });
    expect(activeHowItWorks).toHaveAttribute("href", HOW_IT_WORKS_HREF);
    expect(activeHowItWorks).toHaveAttribute("aria-current", "page");
    expect(within(mobileNav).getByRole("link", { name: "All Lessons" })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );
    expect(within(mobileNav).queryByRole("link", { name: /map/i })).toBeNull();

    // Focus trap wraps backward from first focusable to last, and forward from last to first.
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(drawerSignInLink);
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(drawerHomeLink);

    assertNoJargon(container);

    // Escape closes, restores scroll + sibling inertness, and returns focus to opener button.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(main).not.toHaveAttribute("inert");
    expect(main).not.toHaveAttribute("aria-hidden");
    expect(document.activeElement).toBe(openBtn);

    // Dismiss button closes and restores focus.
    fireEvent.click(openBtn);
    const dismissBtn = within(
      screen.getByRole("dialog", { name: "Mobile navigation" }),
    ).getByRole("button", { name: "Dismiss menu" });
    fireEvent.click(dismissBtn);
    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).toBeNull();
    expect(document.activeElement).toBe(openBtn);

    // Backdrop click closes and restores focus.
    fireEvent.click(openBtn);
    const backdrop = container.querySelector('[data-sheet-backdrop="true"]');
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).toBeNull();
    expect(document.activeElement).toBe(openBtn);

    // Clicking a navigation link inside the sheet closes it.
    fireEvent.click(openBtn);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Mobile navigation" })).getByRole("link", {
        name: "Curriculum",
      }),
    );
    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).toBeNull();
  });

  it("shows signed-in links in mobile drawer and hands focus to desktop nav across the md breakpoint", () => {
    const media = installMatchMedia(false);
    const { container } = renderHeader(SIGNED_IN);
    const openBtn = screen.getByRole("button", { name: "Open navigation menu" });

    fireEvent.click(openBtn);
    const dialog = screen.getByRole("dialog", { name: "Mobile navigation" });
    const mobileNav = within(dialog).getByRole("navigation", { name: "Mobile sections" });

    expect(within(mobileNav).getByRole("link", { name: "Notebook" })).toHaveAttribute(
      "href",
      NOTEBOOK_HREF,
    );
    expect(within(mobileNav).queryByRole("link", { name: "History" })).toBeNull();
    expect(within(dialog).getByText("Alex Learner")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    assertNoJargon(container);

    // Transitioning to desktop closes the mobile sheet and focuses the first desktop nav link.
    media.setDesktopMatches(true);
    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).toBeNull();
    const firstDesktopLink = within(screen.getByRole("navigation", { name: "Primary" })).getByRole(
      "link",
      { name: "Curriculum" },
    );
    expect(document.activeElement).toBe(firstDesktopLink);

    // Clicking the mobile menu trigger at desktop widths refuses to open the sheet.
    fireEvent.click(openBtn);
    expect(screen.queryByRole("dialog", { name: "Mobile navigation" })).toBeNull();
  });
});
