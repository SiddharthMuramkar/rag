import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LESSON_TITLES } from "@/components/lessons/listInfo";
import { PROGRESS_COPY } from "@/copy/glass/progress";
import { HISTORY } from "@/copy/history";
import { LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { forgetProgress } from "@/lib/keptProgress";
import { lessonHref, lessonSlug, stepHref } from "@/lib/links";
import { LESSON_ORDER } from "@/lib/progress";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt, type FakeBackend, type Learner } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { ProgressPage } from "./ProgressPage";

const goal = (id: string, step: number) => `You can do ${lessonSlug(id)} step ${step}.`;

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/lessons", async (original) => ({
  ...(await original<typeof import("@/lib/lessons")>()),
  // Every lesson has goals here, however many are published today.
  loadOutline: async () =>
    Object.fromEntries(
      LESSON_ORDER.map((id) => [
        lessonSlug(id),
        [1, 2, 3].map((n) => ({ title: `${n}`, goal: goal(id, n) })),
      ]),
    ),
}));

const open = (learner: Learner = {}, state?: FakeBackend["state"]) => {
  const backend = fakeBackend(learner, state);
  return { backend, ...renderSignedIn(<ProgressPage />) };
};

const course = (n: number) => screen.findByRole("region", { name: COURSE_CATALOG[n]!.title });
const abilityLinks = (region: HTMLElement) =>
  within(region)
    .getAllByRole("link")
    .map((a) => a.textContent);

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
});

afterEach(() => vi.unstubAllGlobals());

describe("what someone can do now", () => {
  it("lists the goals of finished lessons, newest first, and each leads back to its step", async () => {
    const { container } = open({ finished: firstLessons(2), begun: { [lessonAt(2)]: 3 } });
    const accounting = await course(0);
    expect(abilityLinks(accounting)).toEqual(
      [1, 0].flatMap((n) => [1, 2, 3].map((step) => goal(lessonAt(n), step))),
    );
    expect(
      within(accounting).getByRole("link", { name: goal(lessonAt(1), 2) }),
    ).toHaveAttribute("href", stepHref(lessonAt(1), 2));
    expect(accounting).toHaveTextContent(`${PROGRESS.from} ${LESSON_TITLES.get(lessonAt(1))}`);
    assertNoJargon(container);
  });

  it("puts the course they were in last first", async () => {
    open({ finished: [lessonAt(60), ...firstLessons(2)], openAll: true });
    await course(0);
    const know = screen.getByTestId("progress-know");
    const headings = [...know.querySelectorAll("h3")].map((h) => h.textContent);
    expect(headings).toEqual([
      `Course 1·${COURSE_CATALOG[0]!.title}`,
      `Course 4·${COURSE_CATALOG[3]!.title}`,
    ]);
  });

  it("shows the latest four lessons of a course, and the rest when asked", async () => {
    open({ finished: firstLessons(9) });
    const accounting = await course(0);
    expect(abilityLinks(accounting)).toHaveLength(12);
    fireEvent.click(within(accounting).getByRole("button", { name: PROGRESS.more(5) }));
    expect(abilityLinks(accounting)).toHaveLength(27);
    expect(within(accounting).queryByRole("button")).toBeNull();
    expect(within(accounting).getByRole("link", { name: goal(lessonAt(4), 1) })).toHaveFocus();
  });

  it("shows plain lesson and short test counts with no scores or percentages, and hides History for newcomers", async () => {
    const { container } = open({
      finished: firstLessons(3),
      tests: { [lessonAt(0)]: true, [lessonAt(1)]: true },
      due: [lessonAt(0)],
    });
    const hero = await screen.findByTestId("progress-hero");
    await screen.findByTestId("progress-refresh");
    expect(hero).toHaveTextContent(`3 of ${COURSE_STATS.lessons}`);
    expect(hero).toHaveTextContent("2 taken");
    expect(container.textContent).not.toMatch(/%|master|evidence|confidence/i);
    // Results from an earlier version would only puzzle someone who never saw one.
    expect(screen.queryByRole("link", { name: HISTORY.title })).toBeNull();
    assertNoJargon(container);
  });

  it("leads someone who was here before the course was rewritten to their old results, even with nothing new finished", async () => {
    open({ wasHereBefore: true });
    expect(await screen.findByRole("link", { name: HISTORY.title })).toHaveAttribute(
      "href",
      "/history",
    );
    expect(screen.getByText(PROGRESS.firstText)).toBeInTheDocument();
  });

  it("suggests up to three finished lessons to look at again: shaky short tests, then faded due lessons", async () => {
    open({
      finished: firstLessons(5),
      tests: { [lessonAt(2)]: false },
      due: [lessonAt(0), lessonAt(9), lessonAt(2), lessonAt(1), lessonAt(3)],
    });
    const refresh = await screen.findByTestId("progress-refresh");
    const links = () => within(refresh).queryAllByRole("link", { name: PROGRESS_COPY.revisit });
    await waitFor(() => expect(links()).toHaveLength(3));
    expect(links().map((a) => a.getAttribute("href"))).toEqual(
      [2, 0, 1].map((n) => stepHref(lessonAt(n), 1)),
    );
    expect(refresh).toHaveTextContent(
      PROGRESS.stillAsk(goal(lessonAt(2), 1).replace("You can ", "")),
    );
  });

  it("doesn't suggest a lesson finished today, unless its short test showed a gap", async () => {
    const ideas = { finished: firstLessons(2), justNow: true, due: [lessonAt(1), lessonAt(0)] };
    const { backend } = open(ideas);
    const refresh = await screen.findByTestId("progress-refresh");
    const suggested = () =>
      within(refresh)
        .queryAllByRole("link", { name: PROGRESS_COPY.revisit })
        .map((a) => a.getAttribute("href"));

    await waitFor(() => expect(suggested()).toEqual([stepHref(lessonAt(0), 1)]));

    backend.learner = { ...ideas, tests: { [lessonAt(1)]: false } };
    fireEvent(window, new Event("focus"));
    await waitFor(() =>
      expect(suggested()).toEqual([1, 0].map((n) => stepHref(lessonAt(n), 1))),
    );
  });
});

describe("what someone decided in practice", () => {
  const FIRST = {
    lab: "lab.1_1",
    ticker: "CMG",
    first: "Mixed — Watch Closely",
    changeMind: "Cash falls below profit two years running.",
  };
  const SECOND = {
    lab: "lab.1_2",
    ticker: "DAL",
    first: "Fragile Credit",
    second: "Pass",
    changeMind: "Fuel gets cheaper.",
  };

  it("is there in plain words, newest first, with their own words about changing their mind", async () => {
    const { container } = open({ finished: firstLessons(12), decided: [FIRST, SECOND] });
    const timeline = await screen.findByTestId("progress-decision-briefs");
    const [latest, earlier] = within(timeline).getAllByTestId("decision-brief-card");
    expect(latest).toHaveTextContent(
      "You looked at Delta and decided it's risky to lend to, and you wouldn't own it.",
    );
    expect(latest).toHaveTextContent("“Fuel gets cheaper.”");
    expect(earlier).toHaveTextContent(
      "You looked at Chipotle and decided its profit is only partly backed by cash.",
    );
    expect(within(earlier!).getByRole("link")).toHaveAttribute("href", "/learn/lab/lab.1_1/chipotle");
    assertNoJargon(container);
  });

  it("is there before any lesson is finished, and never for a practice that was skipped", async () => {
    open({ openAll: true, decided: [FIRST, { ...SECOND, skipped: true }] });
    expect(await screen.findByText(PROGRESS.firstText)).toBeInTheDocument();
    const timeline = await screen.findByTestId("progress-decision-briefs");
    expect(within(timeline).getAllByTestId("decision-brief-card")).toHaveLength(1);
  });

  it("shows the calm empty state when nothing was decided yet", async () => {
    open({ finished: firstLessons(2), wasHereBefore: true });
    const timeline = await screen.findByTestId("progress-decision-briefs");
    expect(within(timeline).getByText(PROGRESS_COPY.briefsEmpty)).toBeInTheDocument();
    expect(within(timeline).queryAllByTestId("decision-brief-card")).toHaveLength(0);
  });
});

describe("before the first lesson is finished", () => {
  it("shows the three lines lesson 1 will add, and starts it", async () => {
    open();
    const know = await screen.findByTestId("progress-know");
    expect(within(know).getByText(PROGRESS.firstText)).toBeInTheDocument();
    expect(within(know).getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      [1, 2, 3].map((n) => goal(lessonAt(0), n)),
    );
    expect(within(know).queryByRole("img", { name: PROGRESS.earned })).toBeNull();
    expect(within(know).getByRole("link", { name: LESSONS.start })).toHaveAttribute(
      "href",
      lessonHref(lessonAt(0)),
    );
  });

  it("ticks off the steps someone has already been through", async () => {
    open({ begun: { [lessonAt(0)]: 3 } });
    const know = await screen.findByTestId("progress-know");
    expect(within(know).getByText(PROGRESS.halfwayText)).toBeInTheDocument();
    expect(within(know).getAllByRole("img", { name: PROGRESS.earned })).toHaveLength(2);
    expect(within(know).getByRole("link", { name: LESSONS.carryOn })).toHaveAttribute(
      "href",
      lessonHref(lessonAt(0)),
    );
  });
});

describe("when progress can't be reached", () => {
  it("says it's safe, and shows it as soon as Try again works", async () => {
    const { backend, container } = open({ finished: firstLessons(1) }, "down");
    expect(await screen.findByText(PROGRESS.unreached)).toBeInTheDocument();
    assertNoJargon(container);
    backend.state = "up";
    fireEvent.click(screen.getByRole("button", { name: PROGRESS.tryAgain }));
    expect(abilityLinks(await course(0))).toHaveLength(3);
  });

  it("gives someone who is signed out one thing to press inside main, and it signs them in", async () => {
    const { container } = open({}, "signedOut");
    expect(await screen.findByRole("alert")).toHaveTextContent(LESSONS.signedOut);
    const main = within(container.querySelector("main")!);
    expect(main.getByRole("link", { name: LESSONS.signIn })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Fprogress",
    );
    expect([...main.queryAllByRole("button"), ...main.getAllByRole("link")]).toHaveLength(1);
  });

  it("shows what this device remembers when the backend is down on the next visit", async () => {
    const first = open({ finished: firstLessons(1) });
    await course(0);
    first.unmount();
    open({}, "down");
    expect(abilityLinks(await course(0))).toHaveLength(3);
    expect(await screen.findByText(LESSONS.lost, { exact: false })).toBeInTheDocument();
  });

  it("leaves out refresh suggestions it can't have, without a word", async () => {
    fakeBackend({ finished: firstLessons(1), wasHereBefore: true });
    const others = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/api/mastery")
        ? Promise.reject(new TypeError("down"))
        : others(input, init),
    );
    renderSignedIn(<ProgressPage />);
    await screen.findByRole("link", { name: HISTORY.title });
    expect(screen.queryByTestId("progress-refresh")).toBeNull();
    expect(document.querySelector(".lost")).toBeEmptyDOMElement();
  });
});
