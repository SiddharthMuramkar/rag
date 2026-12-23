import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LESSON_TITLES } from "@/components/lessons/listInfo";
import { HISTORY } from "@/copy/history";
import { LESSONS } from "@/copy/lessons";
import { PROGRESS } from "@/copy/progress";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { lessonHref, lessonSlug } from "@/lib/links";
import { forgetProgress } from "@/lib/keptProgress";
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
  loadOutline: async () => Object.fromEntries(LESSON_ORDER.map((id) => [lessonSlug(id), [1, 2, 3].map((n) => ({ title: `${n}`, goal: goal(id, n) }))])),
}));

const open = (learner: Learner = {}, state?: FakeBackend["state"]) => {
  const backend = fakeBackend(learner, state);
  return { backend, ...renderSignedIn(<ProgressPage />) };
};
const lines = (el: ParentNode = document) => [...el.querySelectorAll(".can-lesson .can")].map((a) => a.textContent);
const course = (n: number) => screen.findByRole("region", { name: COURSE_CATALOG[n].title });

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
});
afterEach(() => vi.unstubAllGlobals());

describe("what someone can do now", () => {
  it("lists the goals of finished lessons, newest first, and each leads back to its step", async () => {
    const { container } = open({ finished: firstLessons(2), begun: { [lessonAt(2)]: 3 } });
    const accounting = await course(0);
    expect(lines(accounting)).toEqual([1, 0].flatMap((n) => [1, 2, 3].map((step) => goal(lessonAt(n), step))));
    expect(within(accounting).getByRole("link", { name: goal(lessonAt(1), 2) })).toHaveAttribute("href", `${lessonHref(lessonAt(1))}?step=2`);
    expect(accounting).toHaveTextContent(`${PROGRESS.from} ${LESSON_TITLES.get(lessonAt(1))}`);
    assertNoJargon(container);
  });

  it("puts the course they were in last first", async () => {
    open({ finished: [lessonAt(60), ...firstLessons(2)], openAll: true });
    await course(0);
    expect([...document.querySelectorAll(".can-list h2")].map((h) => h.textContent)).toEqual([COURSE_CATALOG[0].title, COURSE_CATALOG[3].title]);
  });

  it("shows the latest four lessons of a course, and the rest when asked", async () => {
    open({ finished: firstLessons(9) });
    const accounting = await course(0);
    expect(lines(accounting)).toHaveLength(12);
    fireEvent.click(within(accounting).getByRole("button", { name: PROGRESS.more(5) }));
    expect(lines(accounting)).toHaveLength(27);
    expect(within(accounting).queryByRole("button")).toBeNull();
    expect(within(accounting).getByRole("link", { name: goal(lessonAt(4), 1) })).toHaveFocus();
  });

  it("says how many lessons and short tests, with no scores or percentages", async () => {
    const { container } = open({ finished: firstLessons(3), tests: { [lessonAt(0)]: true, [lessonAt(1)]: true }, due: [lessonAt(0)] });
    const soFar = await screen.findByRole("complementary", { name: PROGRESS.soFar });
    expect(soFar).toHaveTextContent("3 lessons done2 short tests taken");
    await within(soFar).findByRole("heading", { name: PROGRESS.again });
    expect(container.textContent).not.toMatch(/%|master|evidence|confidence/i);
    // Results from an earlier version would only puzzle someone who never saw one.
    expect(screen.queryByRole("link", { name: HISTORY.title })).toBeNull();
  });

  it("leads someone who was here before the course was rewritten to their old results, even with nothing new finished", async () => {
    open({ wasHereBefore: true });
    expect(await screen.findByRole("link", { name: HISTORY.title })).toHaveAttribute("href", "/history");
    expect(screen.getByText(PROGRESS.firstText)).toBeInTheDocument();
    expect(screen.queryByText(/lessons? done/)).toBeNull();
  });

  it("suggests a few finished lessons to look at again: shaky short tests, then the ones likeliest forgotten", async () => {
    open({ finished: firstLessons(5), tests: { [lessonAt(2)]: false }, due: [lessonAt(0), lessonAt(9), lessonAt(2), lessonAt(1), lessonAt(3)] });
    const soFar = await screen.findByRole("complementary", { name: PROGRESS.soFar });
    const again = () => within(soFar).queryAllByRole("link").filter((a) => a.classList.contains("can"));
    await waitFor(() => expect(again()).toHaveLength(3));
    expect(again().map((a) => a.getAttribute("href"))).toEqual([2, 0, 1].map((n) => `${lessonHref(lessonAt(n))}?step=1`));
    expect(again()[0]).toHaveTextContent(PROGRESS.stillAsk(goal(lessonAt(2), 1).replace("You can ", "")));
  });

  it("doesn't suggest a lesson finished today, unless its short test showed a gap", async () => {
    const ideas = { finished: firstLessons(2), justNow: true, due: [lessonAt(1), lessonAt(0)] };
    const { backend } = open(ideas);
    const suggested = () => [...document.querySelectorAll(".so-far li .can")].map((a) => a.getAttribute("href"));
    await waitFor(() => expect(suggested()).toEqual([`${lessonHref(lessonAt(0))}?step=1`]));
    backend.learner = { ...ideas, tests: { [lessonAt(1)]: false } };
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(suggested()).toEqual([1, 0].map((n) => `${lessonHref(lessonAt(n))}?step=1`)));
  });
});

describe("what someone decided in practice", () => {
  const FIRST = { lab: "lab.1_1", ticker: "CMG", first: "Mixed — Watch Closely", changeMind: "Cash falls below profit two years running." };
  const SECOND = { lab: "lab.1_2", ticker: "DAL", first: "Fragile Credit", second: "Pass", changeMind: "Fuel gets cheaper." };

  it("is there in plain words, newest first, with their own words about changing their mind", async () => {
    const { container } = open({ finished: firstLessons(12), decided: [FIRST, SECOND] });
    const heading = await screen.findByRole("heading", { name: PROGRESS.decided });
    const [latest, earlier] = [...heading.nextElementSibling!.querySelectorAll("li")];
    expect(latest).toHaveTextContent("You looked at Delta and decided it's risky to lend to, and you wouldn't own it.");
    expect(latest).toHaveTextContent("What would change your mind: “Fuel gets cheaper.”");
    expect(earlier).toHaveTextContent("You looked at Chipotle and decided its profit is only partly backed by cash.");
    expect(within(earlier).getByRole("link")).toHaveAttribute("href", "/learn/lab/lab.1_1/chipotle");
    assertNoJargon(container);
  });

  it("is there before any lesson is finished, and never for a practice that was skipped", async () => {
    open({ openAll: true, decided: [FIRST, { ...SECOND, skipped: true }] });
    expect(await screen.findByText(PROGRESS.firstText)).toBeInTheDocument();
    const heading = await screen.findByRole("heading", { name: PROGRESS.decided });
    expect(heading.nextElementSibling!.querySelectorAll("li")).toHaveLength(1);
    expect(screen.queryByText(/lessons done/)).toBeNull();
  });

  it("leaves no empty heading behind when nothing was decided", async () => {
    open({ finished: firstLessons(2), wasHereBefore: true });
    await screen.findByRole("link", { name: HISTORY.title });
    expect(screen.queryByText(PROGRESS.decided)).toBeNull();
  });
});

describe("before the first lesson is finished", () => {
  it("shows the three lines lesson 1 will add, and starts it", async () => {
    open();
    expect(await screen.findByText(PROGRESS.firstText)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([1, 2, 3].map((n) => goal(lessonAt(0), n)));
    expect(screen.queryByRole("img", { name: PROGRESS.earned })).toBeNull();
    expect(screen.getByRole("link", { name: LESSONS.start })).toHaveAttribute("href", lessonHref(lessonAt(0)));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("ticks off the steps someone has already been through", async () => {
    open({ begun: { [lessonAt(0)]: 3 } });
    expect(await screen.findByText(PROGRESS.halfwayText)).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: PROGRESS.earned })).toHaveLength(2);
    expect(screen.getByRole("link", { name: LESSONS.carryOn })).toHaveAttribute("href", lessonHref(lessonAt(0)));
  });
});

describe("when progress can't be reached", () => {
  it("says it's safe, and shows it as soon as Try again works", async () => {
    const { backend, container } = open({ finished: firstLessons(1) }, "down");
    expect(await screen.findByText(PROGRESS.unreached)).toBeInTheDocument();
    assertNoJargon(container);
    backend.state = "up";
    fireEvent.click(screen.getByRole("button", { name: PROGRESS.tryAgain }));
    expect(lines(await course(0))).toHaveLength(3);
  });

  it("gives someone who is signed out one thing to press, and it signs them in", async () => {
    const { container } = open({}, "signedOut");
    expect(await screen.findByRole("alert")).toHaveTextContent(LESSONS.signedOut);
    const main = within(container.querySelector("main")!);
    expect(main.getByRole("link", { name: LESSONS.signIn })).toHaveAttribute("href", "/login?returnTo=%2Fprogress");
    expect([...main.queryAllByRole("button"), ...main.getAllByRole("link")]).toHaveLength(1);
  });

  it("shows what this device remembers when the backend is down on the next visit", async () => {
    const first = open({ finished: firstLessons(1) });
    await course(0);
    first.unmount();
    open({}, "down");
    expect(lines(await course(0))).toHaveLength(3);
    expect(await screen.findByText(LESSONS.lost, { exact: false })).toBeInTheDocument();
  });

  it("leaves out suggestions it can't have, without a word", async () => {
    fakeBackend({ finished: firstLessons(1), wasHereBefore: true });
    const others = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) => (input.endsWith("/api/mastery") ? Promise.reject(new TypeError("down")) : others(input, init)));
    renderSignedIn(<ProgressPage />);
    const soFar = await screen.findByRole("complementary", { name: PROGRESS.soFar });
    expect(soFar).toHaveTextContent("1 lesson done");
    await within(soFar).findByRole("link", { name: HISTORY.title });
    expect(soFar).not.toHaveTextContent(PROGRESS.again);
    expect(document.querySelector(".lost")).toBeEmptyDOMElement();
  });
});
