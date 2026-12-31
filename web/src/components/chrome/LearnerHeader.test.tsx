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
  NOTEBOOK_HREF,
  VALUE_HREF,
} from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const nav = () => screen.getByRole("navigation", { name: "Main" });

describe("LearnerHeader", () => {
  it("renders a Liquid Glass bar with brand, Lessons, Notebook, Value, account avatar, and no Map link or jargon", () => {
    const { container } = renderSignedIn(<LearnerHeader current="lessons" returnTo="/learn" />);

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("lg-glass-bar");

    expect(screen.getByRole("link", { name: "Diversified home" })).toHaveAttribute("href", "/");
    expect(within(nav()).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      JOURNEY_HREF,
      NOTEBOOK_HREF,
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
    expect(within(nav()).getByRole("link", { name: "Notebook" })).toHaveClass("lg-btn-ghost");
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

  it("marks Notebook and Value accurately and keeps strictly 3 top nav links when current is null", () => {
    const notebookView = renderSignedIn(<LearnerHeader current="notebook" returnTo="/notebook" />);
    expect(within(nav()).getAllByRole("link")).toHaveLength(3);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Notebook");
    notebookView.unmount();

    const valueView = renderSignedIn(<LearnerHeader current="value" returnTo="/value" />);
    expect(within(nav()).getAllByRole("link")).toHaveLength(3);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Value");
    valueView.unmount();

    const historyView = renderSignedIn(
      <LearnerHeader
        current={null}
        returnTo="/history"
        extraMenuItems={[
          { id: "history", label: "History", href: HISTORY_HREF, active: true },
        ]}
      />,
    );
    expect(within(nav()).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      JOURNEY_HREF,
      NOTEBOOK_HREF,
      VALUE_HREF,
    ]);
    expect(within(nav()).queryByRole("link", { current: "page" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const menu = screen.getByRole("menu", { name: "Account menu" });
    expect(within(menu).getByRole("menuitem", { name: "History" })).toHaveAttribute(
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
    const first = renderSignedIn(<AppHeader active="notebook" />);
    expect(screen.getByRole("banner")).toHaveClass("lg-glass-bar");
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Notebook");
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
