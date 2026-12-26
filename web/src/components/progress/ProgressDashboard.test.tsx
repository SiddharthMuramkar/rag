import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROGRESS_COPY } from "@/copy/glass/progress";
import { HISTORY } from "@/copy/history";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { forgetProgress } from "@/lib/keptProgress";
import { lessonHref, lessonSlug, stepHref } from "@/lib/links";
import { LESSON_ORDER } from "@/lib/progress";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt, type FakeBackend, type Learner } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { ProgressDashboard } from "./ProgressDashboard";

const goal = (id: string, step: number) => `You can do ${lessonSlug(id)} step ${step}.`;

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/lessons", async (original) => ({
  ...(await original<typeof import("@/lib/lessons")>()),
  loadOutline: async () =>
    Object.fromEntries(
      LESSON_ORDER.map((id) => [
        lessonSlug(id),
        [1, 2, 3].map((step) => ({ title: `Step ${step}`, goal: goal(id, step) })),
      ]),
    ),
}));

const FORBIDDEN =
  /ledger|stored|effective|decay|certified|confidence|recall|frontier|\d+(\.\d+)?\s*d\b|days?\b|ago|schedule|2026|streak|badge|leaderboard|countdown/i;

function mountDashboard(learner: Learner = {}, state?: FakeBackend["state"]) {
  const backend = fakeBackend(learner, state);
  return { backend, ...renderSignedIn(<ProgressDashboard />) };
}

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProgressDashboard", () => {
  it("shows a calm loading state, then renders hero stats, next-step CTA, and all 7 course bars with zero /map chrome", async () => {
    const { container } = mountDashboard({
      finished: firstLessons(3),
      tests: { [lessonAt(0)]: true, [lessonAt(1)]: true },
    });
    expect(screen.getByRole("status")).toHaveTextContent(PROGRESS_COPY.loading);

    const classes = await screen.findByTestId("progress-classes");
    expect(
      within(classes).getByRole("heading", { name: PROGRESS_COPY.classesHeading }),
    ).toBeInTheDocument();

    const bars = within(classes).getAllByRole("progressbar");
    expect(bars).toHaveLength(COURSE_STATS.courses);
    expect(bars[0]).toHaveAttribute("aria-valuenow", "3");
    expect(bars[0]).toHaveAttribute("aria-valuemax", String(COURSE_CATALOG[0]!.lessons.length));
    expect(bars[0]).toHaveAttribute(
      "aria-valuetext",
      `3 of ${COURSE_CATALOG[0]!.lessons.length} lessons done`,
    );
    expect(within(classes).getByRole("link", { name: /Course 1.*Accounting/ })).toHaveAttribute(
      "href",
      "/learn?course=accounting",
    );

    const hero = screen.getByTestId("progress-hero");
    expect(within(hero).getByRole("heading", { level: 1, name: PROGRESS_COPY.title })).toBeInTheDocument();
    expect(within(hero).getByRole("progressbar", { name: "Overall course progress" })).toHaveAttribute(
      "aria-valuetext",
      `3 of ${COURSE_STATS.lessons} lessons done`,
    );
    expect(hero).toHaveTextContent(`3 of ${COURSE_STATS.lessons}`);
    expect(hero).toHaveTextContent("2 taken");
    expect(hero).toHaveTextContent(`1 of ${COURSE_STATS.courses} started`);
    expect(within(hero).getByRole("link", { name: LESSONS.startNext })).toHaveAttribute(
      "href",
      lessonHref(lessonAt(3)),
    );

    // Zero Concept Map, /map links, percentages, or gamification.
    expect(screen.queryByTestId("progress-concept-map-summary")).toBeNull();
    expect(container.querySelector('a[href^="/map"]')).toBeNull();
    expect(container.textContent).not.toMatch(/%/);
    expect(container.textContent).not.toMatch(FORBIDDEN);
    expect(container.textContent).not.toMatch(/concept\.|track\.|session\.|brief\.|user_/);
    assertNoJargon(container);
  });

  it("shows Carry on in the hero CTA when the next lesson has already been started", async () => {
    const { container } = mountDashboard({
      finished: firstLessons(1),
      begun: { [lessonAt(1)]: 2 },
    });
    const hero = await screen.findByTestId("progress-hero");
    await waitFor(() =>
      expect(within(hero).getByRole("link", { name: LESSONS.carryOn })).toHaveAttribute(
        "href",
        lessonHref(lessonAt(1)),
      ),
    );
    assertNoJargon(container);
  });

  it("shows FirstLines empty state in WhatYouKnow before lesson 1 is finished", async () => {
    const { container } = mountDashboard({ begun: { [lessonAt(0)]: 3 } });
    const know = await screen.findByTestId("progress-know");
    expect(within(know).getByText(PROGRESS.halfwayText)).toBeInTheDocument();
    expect(within(know).getAllByRole("listitem")).toHaveLength(3);
    expect(within(know).getAllByRole("img", { name: PROGRESS.earned })).toHaveLength(2);
    expect(within(know).getByRole("link", { name: LESSONS.carryOn })).toHaveAttribute(
      "href",
      lessonHref(lessonAt(0)),
    );

    // Hero card links calmly to /learn without duplicating the primary Start/Carry on CTA.
    const hero = screen.getByTestId("progress-hero");
    expect(within(hero).getByRole("link", { name: PROGRESS_COPY.goToLessons })).toHaveAttribute(
      "href",
      "/learn",
    );
    assertNoJargon(container);
  });

  it("renders WhatYouKnow from abilities.ts with step links and RefreshList from mastery due_for_refresh", async () => {
    const { container } = mountDashboard({
      finished: firstLessons(4),
      tests: { [lessonAt(2)]: false },
      due: [lessonAt(0), lessonAt(9), lessonAt(2), lessonAt(1)],
    });

    const know = await screen.findByTestId("progress-know");
    expect(within(know).getByRole("heading", { name: PROGRESS_COPY.whatYouKnow })).toBeInTheDocument();
    const accounting = within(know).getByRole("region", { name: COURSE_CATALOG[0]!.title });
    expect(within(accounting).getByRole("link", { name: goal(lessonAt(3), 2) })).toHaveAttribute(
      "href",
      stepHref(lessonAt(3), 2),
    );

    const refresh = await screen.findByTestId("progress-refresh");
    expect(
      within(refresh).getByRole("heading", { name: PROGRESS_COPY.refreshHeading }),
    ).toBeInTheDocument();
    const revisitLinks = within(refresh).getAllByRole("link", { name: PROGRESS_COPY.revisit });
    expect(revisitLinks.map((link) => link.getAttribute("href"))).toEqual([
      stepHref(lessonAt(2), 1),
      stepHref(lessonAt(0), 1),
      stepHref(lessonAt(1), 1),
    ]);
    expect(refresh.querySelector("time")).toBeNull();
    expect(refresh.textContent).not.toMatch(FORBIDDEN);
    assertNoJargon(container);
  });

  it("renders calm empty Decision Brief timeline and populated newest-first decisions without baselines", async () => {
    const empty = mountDashboard();
    const emptyTimeline = await screen.findByTestId("progress-decision-briefs");
    expect(
      within(emptyTimeline).getByRole("heading", { name: PROGRESS_COPY.briefsHeading }),
    ).toBeInTheDocument();
    expect(within(emptyTimeline).getByText(PROGRESS_COPY.briefsEmpty)).toBeInTheDocument();
    assertNoJargon(empty.container);
    empty.unmount();

    const populated = mountDashboard({
      finished: firstLessons(12),
      decided: [
        {
          lab: "lab.1_1",
          ticker: "CMG",
          first: "Mixed — Watch Closely",
          changeMind: "Cash falls below profit two years running.",
        },
        {
          lab: "lab.1_2",
          ticker: "COST",
          first: "Safe Cushion",
          skipped: true,
        },
        {
          lab: "lab.1_2",
          ticker: "DAL",
          first: "Fragile Credit",
          second: "Pass",
          changeMind: "Fuel gets cheaper.",
        },
      ],
    });
    const timeline = await screen.findByTestId("progress-decision-briefs");
    const cards = within(timeline).getAllByTestId("decision-brief-card");
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent(LAB_TITLES["lab.1_2"]);
    expect(cards[0]).toHaveTextContent(
      "You looked at Delta and decided it's risky to lend to, and you wouldn't own it.",
    );
    expect(cards[0]).toHaveTextContent("“Fuel gets cheaper.”");
    expect(cards[1]).toHaveTextContent(LAB_TITLES["lab.1_1"]);
    expect(within(cards[1]!).getByRole("link", { name: LAB_TITLES["lab.1_1"] })).toHaveAttribute(
      "href",
      "/learn/lab/lab.1_1/chipotle",
    );
    expect(timeline.textContent).not.toMatch(/2026|brief\.|lab\.1_/);
    expect(timeline.querySelector("time")).toBeNull();
    assertNoJargon(populated.container);
  });

  it("shows the /history link only when the learner has legacy history", async () => {
    const newcomer = mountDashboard({ finished: firstLessons(1), wasHereBefore: false });
    await screen.findByTestId("progress-decision-briefs");
    expect(screen.queryByRole("link", { name: HISTORY.title })).toBeNull();
    newcomer.unmount();

    const returning = mountDashboard({ wasHereBefore: true });
    expect(await screen.findByRole("link", { name: HISTORY.title })).toHaveAttribute(
      "href",
      "/history",
    );
    assertNoJargon(returning.container);
  });

  it("recovers cleanly when the backend comes back after an error", async () => {
    const { backend, container } = mountDashboard({ finished: firstLessons(1) }, "down");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PROGRESS_COPY.errorTitle);
    expect(alert).toHaveTextContent(PROGRESS.unreached);
    assertNoJargon(container);

    backend.state = "up";
    fireEvent.click(within(alert).getByRole("button", { name: PROGRESS.tryAgain }));
    expect(await screen.findByTestId("progress-classes")).toBeInTheDocument();
    expect(await screen.findByTestId("progress-know")).toBeInTheDocument();
  });

  it("renders a single plain sign-in link when signed out with no cached progress", async () => {
    const { container } = mountDashboard({}, "signedOut");
    expect(await screen.findByRole("alert")).toHaveTextContent(LESSONS.signedOut);
    const signIn = screen.getByRole("link", { name: LESSONS.signIn });
    expect(signIn).toHaveAttribute("href", "/login?returnTo=%2Fprogress");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    assertNoJargon(container);
  });

  it("silently omits RefreshList when /api/mastery fails and keeps the rest of the dashboard", async () => {
    fakeBackend({ finished: firstLessons(1), wasHereBefore: true });
    const baseFetch = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/api/mastery")
        ? Promise.reject(new TypeError("mastery down"))
        : baseFetch(input, init),
    );

    const { container } = renderSignedIn(<ProgressDashboard />);
    expect(await screen.findByTestId("progress-classes")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: HISTORY.title })).toBeInTheDocument();
    expect(screen.queryByTestId("progress-refresh")).toBeNull();
    expect(container.querySelector(".lost")).toBeEmptyDOMElement();
    assertNoJargon(container);
  });
});
