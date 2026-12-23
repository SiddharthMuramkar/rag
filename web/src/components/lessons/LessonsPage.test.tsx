import { act, configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { lessonHref } from "@/lib/links";
import { forgetProgress } from "@/lib/keptProgress";
import { EMPTY, storeKey } from "@/lib/lessonMemory";
import { loadLesson } from "@/lib/lessons";
import { LESSON_ORDER } from "@/lib/progress";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { LessonsPage } from "./LessonsPage";
import { LESSON_TITLES } from "./listInfo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const slow = vi.hoisted(() => ({ lesson: "", arrives: Promise.resolve() }));
vi.mock("@/lib/lessons", async (original) => {
  const real = await original<typeof import("@/lib/lessons")>();
  return { ...real, loadLesson: async (id: string) => {
    if (id === slow.lesson) await slow.arrives;
    return real.loadLesson(id);
  } };
});
vi.mock("./LessonPicture", () => ({ LessonPicture: ({ scene }: { scene: { title: string } }) => <p data-testid="picture">{scene.title}</p> }));

// The whole course is a lot of page for jsdom, so a busy machine gets more time, and these look only where they need to.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });
const top = () => document.querySelector<HTMLElement>(".now")!;
const title = (name: string) => waitFor(() => expect(top().querySelector("h2")).toHaveTextContent(name));
const button = (name: string) => within(top()).getByRole("link", { name });
const line = () => document.querySelector<HTMLElement>(".lost")!;
const keepWork = (id: string, work: object) => window.localStorage.setItem(storeKey(id), JSON.stringify({ ...EMPTY, ...work }));

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("carrying on", () => {
  it("greets someone new and leads to lesson 1, with no counts or scores", async () => {
    fakeBackend();
    renderSignedIn(<LessonsPage />);
    await title(LESSONS.hello);
    expect(button(LESSONS.start)).toHaveAttribute("href", lessonHref(lessonAt(0)));
    expect(top()).toHaveTextContent(LESSONS.threeSteps);
    expect(top().textContent).not.toMatch(/\bof 12\b|%|\b0\b/);
  });

  it("goes back to the step someone was on, with its picture and what they learned before it", async () => {
    const lesson = (await loadLesson(lessonAt(2)))!;
    fakeBackend({ finished: firstLessons(2), begun: { [lessonAt(2)]: 2 } });
    renderSignedIn(<LessonsPage />);
    await title(lesson.steps[1].title);
    expect(top()).toHaveTextContent("Step 2 of 3, about 5 minutes left");
    expect(top()).toHaveTextContent(`From step 1: ${lesson.steps[0].goal}`);
    expect(await screen.findByTestId("picture")).toHaveTextContent(lesson.steps[1].scene.title);
    expect(button(LESSONS.carryOn)).toHaveAttribute("href", lessonHref(lessonAt(2)));
  });

  it("believes this device when it got further than the backend knows", async () => {
    const lesson = (await loadLesson(lessonAt(0)))!;
    keepWork(lessonAt(0), { place: 3, furthest: 3 });
    fakeBackend({ begun: { [lessonAt(0)]: 1 } });
    renderSignedIn(<LessonsPage />);
    await title(lesson.steps[2].title);
    expect(top()).toHaveTextContent("Step 3 of 3, about 3 minutes left");
  });

  it("offers the next lesson when one is done, and recalls the last", async () => {
    const [last, next] = [(await loadLesson(lessonAt(0)))!, (await loadLesson(lessonAt(1)))!];
    fakeBackend({ finished: firstLessons(1) });
    renderSignedIn(<LessonsPage />);
    await title(next.steps[0].title);
    expect(button(LESSONS.startNext)).toHaveAttribute("href", lessonHref(lessonAt(1)));
    await waitFor(() => expect(top()).toHaveTextContent(`From your last lesson: ${last.steps[2].goal}`));
  });

  it("goes on to the next course when one is finished, and only mentions its practice", async () => {
    const count = COURSE_CATALOG[0].lessonCount;
    const first = (await loadLesson(lessonAt(count)))!;
    fakeBackend({ finished: firstLessons(count) });
    renderSignedIn(<LessonsPage />);
    await title(first.steps[0].title);
    expect(button(LESSONS.startNext)).toHaveAttribute("href", lessonHref(lessonAt(count)));
    expect(within(top()).getByRole("link", { name: LAB_TITLES["lab.1_2"] })).toHaveAttribute("href", "/learn/lab/lab.1_2");
  });

  it("says nothing about a practice that's done", async () => {
    const count = COURSE_CATALOG[0].lessonCount;
    fakeBackend({ finished: firstLessons(count), labsDone: ["lab.1_2"] });
    renderSignedIn(<LessonsPage />);
    await title((await loadLesson(lessonAt(count)))!.steps[0].title);
    expect(top()).not.toHaveTextContent(LESSONS.practiceFirst);
  });

  it("shows what they can do once every lesson is done", async () => {
    fakeBackend({ finished: [...LESSON_ORDER], openAll: true });
    renderSignedIn(<LessonsPage />);
    await title(LESSONS.allDone);
    expect(button(LESSONS.seeProgress)).toHaveAttribute("href", "/progress");
  });

  it("changes once: it waits for the lesson's file, but never longer than a second", async () => {
    vi.useFakeTimers();
    let arrive = () => {};
    Object.assign(slow, { lesson: lessonAt(6), arrives: new Promise<void>((done) => { arrive = done; }) });
    fakeBackend({ finished: firstLessons(6) });
    renderSignedIn(<LessonsPage />);
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(document.querySelector(".row[data-mark='here']")).not.toBeNull();
    expect(top()).toHaveTextContent(LESSONS.finding);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(top().querySelector("h2")).toHaveTextContent(LESSON_TITLES.get(lessonAt(6))!);
    expect(button(LESSONS.startNext)).toHaveAttribute("href", lessonHref(lessonAt(6)));
    await act(async () => arrive());
  });

  it("offers to finish a short test that was left half done", async () => {
    fakeBackend({ finished: firstLessons(1), halfTest: { lesson: lessonAt(0), test: "asmt.7" } });
    renderSignedIn(<LessonsPage />);
    expect((await screen.findByText(LESSONS.finishTest)).closest("a")).toHaveAttribute("href", "/test/asmt.7");
  });
});

describe("a lesson finished on this device that the backend hasn't counted", () => {
  const LAST_STEP = { place: 4, furthest: 3 };

  it("counts as done at once, and is passed on once", async () => {
    keepWork(lessonAt(0), LAST_STEP);
    const next = (await loadLesson(lessonAt(1)))!;
    const backend = fakeBackend({ begun: { [lessonAt(0)]: 3 } });
    renderSignedIn(<LessonsPage />);
    await title(next.steps[0].title);
    await waitFor(() => expect(backend.learner.finished).toEqual([lessonAt(0)]));
    await waitFor(() => expect(backend.calls.filter((c) => c === "GET /api/curriculum")).toHaveLength(2));
    const path = `/api/classroom/${encodeURIComponent(lessonAt(0))}`;
    expect(backend.calls.slice(1, 4)).toEqual([`GET ${path}`, `PUT ${path}/progress`, `POST ${path}/finish`]);
    expect(backend.calls).toHaveLength(5);
  });

  it("is dropped, not passed on, when someone else left it on this computer", async () => {
    keepWork(lessonAt(0), { ...LAST_STEP, learner: "someone else" });
    const backend = fakeBackend({ begun: { [lessonAt(0)]: 2 } });
    renderSignedIn(<LessonsPage />);
    await waitFor(() => expect(window.localStorage.getItem(storeKey(lessonAt(0)))).toBeNull());
    await waitFor(() => expect(top()).toHaveTextContent(LESSONS.stepsLeft(2)));
    expect(backend.learner.finished).toBeUndefined();
  });

  it("counts while the backend is down, and is passed on when it is back", async () => {
    keepWork(lessonAt(0), LAST_STEP);
    const next = (await loadLesson(lessonAt(1)))!;
    const backend = fakeBackend({}, "down");
    renderSignedIn(<LessonsPage />);
    await title(next.steps[0].title);
    expect(backend.calls.some((c) => c.includes("/finish"))).toBe(false);
    backend.state = "up";
    fireEvent.click(await within(line()).findByRole("button", { name: LESSONS.tryAgain }));
    await waitFor(() => expect(backend.learner.finished).toEqual([lessonAt(0)]));
  });
});

describe("a backend that is slow, down or wants a sign-in", () => {
  it("shows every course straight away, says hello after a second and says so once after six", async () => {
    vi.useFakeTimers();
    fakeBackend({}, "silent");
    renderSignedIn(<LessonsPage />);
    expect(document.querySelectorAll(".course h3")).toHaveLength(7);
    expect(top()).toHaveTextContent(LESSONS.finding);
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(top()).toHaveTextContent(LESSONS.hello);
    expect(line()).toBeEmptyDOMElement();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(line()).toHaveTextContent(LESSONS.lostNew);
  });

  it("shows where they were last time before the backend has said a word", async () => {
    const lesson = (await loadLesson(lessonAt(1)))!;
    const backend = fakeBackend({ finished: firstLessons(1), begun: { [lessonAt(1)]: 2 } });
    const visit = renderSignedIn(<LessonsPage />);
    await title(lesson.steps[1].title);
    visit.unmount();
    backend.state = "silent";
    renderSignedIn(<LessonsPage />);
    expect(top()).toHaveTextContent(lesson.steps[1].title);
    expect(button(LESSONS.carryOn)).toBeInTheDocument();
  });

  it("holds no lesson back while the backend is down, and recovers with Try again", async () => {
    const rows = () => document.querySelectorAll("a.row");
    const backend = fakeBackend();
    const visit = renderSignedIn(<LessonsPage />);
    await waitFor(() => expect(rows()).toHaveLength(1));
    visit.unmount();
    backend.state = "down";
    const { container } = renderSignedIn(<LessonsPage />);
    const again = await within(line()).findByRole("button", { name: LESSONS.tryAgain });
    expect(line()).toHaveTextContent(LESSONS.lost);
    expect(rows()).toHaveLength(LESSON_ORDER.length + 2);
    assertNoJargon(container);
    backend.state = "up";
    fireEvent.click(again);
    await waitFor(() => expect(line()).toBeEmptyDOMElement());
    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it("asks someone whose sign-in ran out to sign in again, unless sign-in is already saying so", async () => {
    fakeBackend({}, "signedOut");
    const { unmount } = renderSignedIn(<LessonsPage />);
    expect(await within(line()).findByRole("link", { name: LESSONS.signIn })).toHaveAttribute("href", expect.stringMatching(/^\/login\?returnTo=/));
    unmount();
    renderSignedIn(<LessonsPage />, { sessionExpired: true });
    await title(LESSONS.hello);
    expect(line()).toBeEmptyDOMElement();
  });
});

describe("the page around it", () => {
  it("is quiet: no tabs, bars, scores or jargon, and valuing a business waits at the bottom", async () => {
    fakeBackend({ finished: firstLessons(3) });
    const { container } = renderSignedIn(<LessonsPage />);
    await waitFor(() => expect(button(LESSONS.startNext)).toBeInTheDocument());
    expect(container.querySelector('[role="tablist"], [role="progressbar"], progress, meter')).toBeNull();
    const further = screen.getByText(LESSONS.further).closest("section")!;
    expect(within(further).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/value"]);
    expect(within(container.querySelector("header")!).queryByRole("link", { name: /value/i })).toBeNull();
    assertNoJargon(container);
  });
});
