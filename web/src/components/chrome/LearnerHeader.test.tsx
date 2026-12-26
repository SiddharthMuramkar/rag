import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  DISABLED_AUTH_STATE,
  DiversifiedAuthContext,
  type DiversifiedAuthState,
} from "@/components/auth/authContext";
import { AppHeader } from "@/components/chrome/AppHeader";
import { LearnerHeader } from "@/components/chrome/LearnerHeader";
import {
  HISTORY_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
  VALUE_HREF,
} from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const nav = () => screen.getByRole("navigation", { name: "Main" });

describe("LearnerHeader", () => {
  it("renders a Liquid Glass bar with brand, Lessons, Progress, Value, account avatar, and no Map link or jargon", () => {
    const { container } = renderSignedIn(<LearnerHeader current="lessons" returnTo="/learn" />);

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("lg-glass-bar");

    expect(screen.getByRole("link", { name: "Diversified home" })).toHaveAttribute("href", "/");
    expect(within(nav()).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      JOURNEY_HREF,
      PROGRESS_HREF,
      VALUE_HREF,
    ]);
    expect(within(nav()).getByRole("link", { name: "Lessons" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav()).getByRole("link", { name: "Lessons" })).toHaveClass(
      "lg-glass-pill",
      "lg-glass-tint",
    );
    expect(within(nav()).getByRole("link", { name: "Progress" })).toHaveClass("lg-btn-ghost");
    expect(within(nav()).getByRole("link", { name: "Value" })).toHaveClass("lg-btn-ghost");

    // No Map link anywhere in the signed-in chrome.
    expect(screen.queryByRole("link", { name: /map/i })).toBeNull();
    expect(container.querySelector('a[href="/map"]')).toBeNull();

    // Round account avatar button with History inside popover.
    const accountBtn = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(accountBtn);
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(menu).getByRole("menuitem", { name: "History" })).toHaveAttribute(
      "href",
      HISTORY_HREF,
    );

    assertNoJargon(container);
  });

  it("marks Progress, Value, and History sections accurately via `current`", () => {
    const progressView = renderSignedIn(<LearnerHeader current="progress" returnTo="/progress" />);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Progress");
    progressView.unmount();

    const valueView = renderSignedIn(<LearnerHeader current="value" returnTo="/value" />);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Value");
    valueView.unmount();

    const historyView = renderSignedIn(<LearnerHeader current="history" returnTo="/history" />);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("History");
    expect(within(nav()).getByRole("link", { name: "History" })).toHaveAttribute(
      "href",
      HISTORY_HREF,
    );
    assertNoJargon(historyView.container);
  });

  it("shows theme toggle and Sign in with returnTo when signed out, and omits Sign in when auth is disabled", () => {
    const guest = render(
      <DiversifiedAuthContext.Provider value={GUEST}>
        <LearnerHeader current="value" />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByRole("button", { name: "Dark mode" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fvalue",
    );
    expect(screen.queryByRole("button", { name: "More navigation" })).toBeNull();
    guest.unmount();

    render(
      <DiversifiedAuthContext.Provider value={DISABLED_AUTH_STATE}>
        <LearnerHeader current="lessons" />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.getByRole("button", { name: "Dark mode" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

describe("AppHeader compatibility wrapper", () => {
  it("adapts both `active` and `current` props onto LearnerHeader", () => {
    const first = renderSignedIn(<AppHeader active="progress" />);
    expect(screen.getByRole("banner")).toHaveClass("lg-glass-bar");
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Progress");
    expect(within(nav()).getByRole("link", { name: "Value" })).toHaveAttribute("href", VALUE_HREF);
    expect(screen.queryByRole("link", { name: /map/i })).toBeNull();
    first.unmount();

    const second = renderSignedIn(<AppHeader variant="app" current="value" />);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Value");
    assertNoJargon(second.container);
  });

  it("supports lesson variant with back link, title, and step slot without any Map link", () => {
    const { container } = renderSignedIn(
      <AppHeader
        variant="lesson"
        lessonTitle="Reading a Balance Sheet"
        stepSlot={<span>Step 1 of 3</span>}
      />,
    );
    expect(screen.getByRole("banner")).toHaveClass("lg-glass-bar");
    expect(screen.getByRole("link", { name: "Lessons" })).toHaveAttribute("href", JOURNEY_HREF);
    expect(screen.getByText("Reading a Balance Sheet")).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /map/i })).toBeNull();
    assertNoJargon(container);
  });
});
