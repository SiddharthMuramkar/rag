import { act, configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAB_TITLES, LESSONS } from "@/copy/lessons";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { forgetProgress } from "@/lib/keptProgress";
import { EMPTY, storeKey } from "@/lib/lessonMemory";
import { lessonHref } from "@/lib/links";
import { LESSON_ORDER } from "@/lib/progress";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import { LessonsPage } from "./LessonsPage";
import { LESSON_TITLES } from "./listInfo";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// The whole 7-course journey is a lot of page for jsdom, so give busy runners room.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

const hero = () => screen.getByTestId("journey-hero");
const primaryCta = () => screen.getByTestId("journey-primary-cta");
const banner = () => screen.queryByTestId("journey-connection-banner");
const findBanner = () => screen.findByTestId("journey-connection-banner");
const keepWork = (id: string, work: object) =>
  window.localStorage.setItem(storeKey(id), JSON.stringify({ ...EMPTY, ...work }));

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
  it("welcomes a new learner and leads straight to lesson 1", async () => {
    fakeBackend();
    const { container } = renderSignedIn(<LessonsPage />);

    await screen.findByRole("heading", { level: 1, name: "Your course journey" });
    await waitFor(() => expect(primaryCta()).toHaveTextContent("Start learning"));

    expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(0)));
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      `0 of ${COURSE_STATS.lessons} lessons complete · 0 of ${COURSE_STATS.courses} courses complete`,
    );
    expect(screen.getByTestId("journey-up-next")).toHaveTextContent(LESSON_TITLES.get(lessonAt(0))!);
    assertNoJargon(container);
  });

  it("resumes the lesson and step someone was on", async () => {
    fakeBackend({ finished: firstLessons(2), begun: { [lessonAt(2)]: 2 } });
    renderSignedIn(<LessonsPage />);

    await waitFor(() => {
      expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Step 2 of 3");
    });
    expect(screen.getByTestId("journey-up-next")).toHaveTextContent(LESSON_TITLES.get(lessonAt(2))!);
    expect(primaryCta()).toHaveTextContent("Continue");
    expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(2)));
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      `2 of ${COURSE_STATS.lessons} lessons complete · 0 of ${COURSE_STATS.courses} courses complete`,
    );
  });

  it("believes this device when it got further than the backend knows", async () => {
    keepWork(lessonAt(0), { place: 3, furthest: 3 });
    fakeBackend({ begun: { [lessonAt(0)]: 1 } });
    renderSignedIn(<LessonsPage />);

    await waitFor(() => {
      expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Step 3 of 3");
    });
    expect(primaryCta()).toHaveTextContent("Continue");
    expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(0)));
  });

  it("moves straight on to Course 2 when Course 1 is finished, and offers its optional practice lab", async () => {
    const count = COURSE_CATALOG[0].lessonCount;
    fakeBackend({ finished: firstLessons(count) });
    renderSignedIn(<LessonsPage />);

    await waitFor(() => {
      expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(count)));
    });
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      `${count} of ${COURSE_STATS.lessons} lessons complete · 1 of ${COURSE_STATS.courses} courses complete`,
    );
    const offer = screen.getByTestId("journey-practice-offer");
    expect(offer).toHaveTextContent("Optional lab");
    expect(within(offer).getByRole("link", { name: LAB_TITLES["lab.1_2"] })).toHaveAttribute(
      "href",
      "/learn/lab/lab.1_2",
    );
  });

  it("says nothing about a practice lab that is already done", async () => {
    const count = COURSE_CATALOG[0].lessonCount;
    fakeBackend({ finished: firstLessons(count), labsDone: ["lab.1_2"] });
    renderSignedIn(<LessonsPage />);

    await waitFor(() => {
      expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(count)));
    });
    expect(screen.queryByTestId("journey-practice-offer")).toBeNull();
  });

  it("celebrates once every lesson is complete and links to Notebook review", async () => {
    fakeBackend({ finished: [...LESSON_ORDER], openAll: true });
    renderSignedIn(<LessonsPage />);

    const complete = await screen.findByTestId("journey-complete");
    expect(complete).toHaveTextContent(`All ${COURSE_STATS.courses} courses complete`);
    expect(screen.getByTestId("journey-complete-action")).toHaveAttribute(
      "href",
      "/notebook?tab=review",
    );
    expect(within(complete).getByRole("link", { name: "Review from Course 1" })).toHaveAttribute(
      "href",
      lessonHref(lessonAt(0)),
    );
  });

  it("offers to finish a short test that was left half done", async () => {
    fakeBackend({ finished: firstLessons(1), halfTest: { lesson: lessonAt(0), test: "asmt.7" } });
    renderSignedIn(<LessonsPage />);

    const finishTestLink = await screen.findByTestId("journey-finish-test");
    expect(finishTestLink).toHaveAttribute("href", "/test/asmt.7");
    expect(finishTestLink).toHaveTextContent("Finish your short test");
  });
});

describe("a lesson finished on this device that the backend hasn't counted", () => {
  const LAST_STEP = { place: 4, furthest: 3 };

  it("counts as done at once, and is passed on once", async () => {
    keepWork(lessonAt(0), LAST_STEP);
    const backend = fakeBackend({ begun: { [lessonAt(0)]: 3 } });
    renderSignedIn(<LessonsPage />);

    await waitFor(() => {
      expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(1)));
    });
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      `1 of ${COURSE_STATS.lessons} lessons complete`,
    );

    await waitFor(() => expect(backend.learner.finished).toEqual([lessonAt(0)]));
    await waitFor(() =>
      expect(backend.calls.filter((c) => c === "GET /api/curriculum")).toHaveLength(2),
    );
    const path = `/api/classroom/${encodeURIComponent(lessonAt(0))}`;
    expect(backend.calls.slice(1, 3)).toEqual([`PUT ${path}/progress`, `POST ${path}/finish`]);
    expect(backend.calls).toHaveLength(4);
  });

  it("is dropped, not passed on, when someone else left it on this computer", async () => {
    keepWork(lessonAt(0), { ...LAST_STEP, learner: "someone else" });
    const backend = fakeBackend({ begun: { [lessonAt(0)]: 2 } });
    renderSignedIn(<LessonsPage />);

    await waitFor(() => expect(window.localStorage.getItem(storeKey(lessonAt(0)))).toBeNull());
    await waitFor(() => {
      expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Step 2 of 3");
    });
    expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(0)));
    expect(backend.learner.finished).toBeUndefined();
  });

  it("counts while the backend is down, and is passed on when it is back", async () => {
    keepWork(lessonAt(0), LAST_STEP);
    const backend = fakeBackend({}, "down");
    renderSignedIn(<LessonsPage />);

    await waitFor(() => {
      expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(1)));
    });
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      `1 of ${COURSE_STATS.lessons} lessons complete`,
    );
    expect(backend.calls.some((c) => c.includes("/finish"))).toBe(false);

    backend.state = "up";
    fireEvent.click(await within(await findBanner()).findByRole("button", { name: LESSONS.tryAgain }));
    await waitFor(() => expect(backend.learner.finished).toEqual([lessonAt(0)]));
  });
});

describe("a backend that is slow, down or wants a sign-in", () => {
  it("shows every course straight away, waits at most a second before offering lesson 1, and shows one offline note after six", async () => {
    vi.useFakeTimers();
    fakeBackend({}, "silent");
    renderSignedIn(<LessonsPage />);

    expect(screen.getAllByTestId(/^journey-course-/)).toHaveLength(COURSE_STATS.courses);
    expect(hero()).toHaveTextContent(LESSONS.finding);

    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(primaryCta()).toHaveTextContent("Start learning");
    expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(0)));
    expect(banner()).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(banner()).toHaveAttribute("role", "alert");
    expect(banner()).toHaveTextContent(LESSONS.lostNew);
    expect(document.querySelector(".lost")).toBeNull();
  });

  it("shows where they were last time before a silent backend answers", async () => {
    const backend = fakeBackend({ finished: firstLessons(1), begun: { [lessonAt(1)]: 2 } });
    const visit = renderSignedIn(<LessonsPage />);
    await waitFor(() => {
      expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Step 2 of 3");
    });
    visit.unmount();

    backend.state = "silent";
    renderSignedIn(<LessonsPage />);
    expect(screen.getByTestId("journey-up-next")).toHaveTextContent(LESSON_TITLES.get(lessonAt(1))!);
    expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Step 2 of 3");
    expect(primaryCta()).toHaveTextContent("Continue");
    expect(primaryCta()).toHaveAttribute("href", lessonHref(lessonAt(1)));
  });

  it("holds no lesson back while the backend is down, and recovers with Try again", async () => {
    const lockedCourses = () =>
      screen
        .getAllByTestId(/^journey-course-/)
        .filter((el) => el.getAttribute("data-locked") === "true");

    const backend = fakeBackend();
    const visit = renderSignedIn(<LessonsPage />);
    await waitFor(() => expect(lockedCourses()).toHaveLength(COURSE_STATS.courses - 1));
    visit.unmount();

    backend.state = "down";
    const { container } = renderSignedIn(<LessonsPage />);
    const shownBanner = await findBanner();
    expect(shownBanner).toHaveAttribute("role", "alert");
    expect(shownBanner).toHaveTextContent(LESSONS.lost);
    const courseList = screen.getByRole("list", { name: "Courses in order" });
    expect(
      Boolean(shownBanner.compareDocumentPosition(courseList) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(document.querySelector(".lost")).toBeNull();
    const again = within(shownBanner).getByRole("button", { name: LESSONS.tryAgain });
    expect(lockedCourses()).toHaveLength(0);
    assertNoJargon(container);

    backend.state = "up";
    fireEvent.click(again);
    await waitFor(() => expect(banner()).toBeNull());
    await waitFor(() => expect(lockedCourses()).toHaveLength(COURSE_STATS.courses - 1));
  });

  it("asks someone whose sign-in ran out to sign in again", async () => {
    fakeBackend({}, "signedOut");
    renderSignedIn(<LessonsPage />);

    expect(await within(await findBanner()).findByRole("link", { name: LESSONS.signIn })).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/login\?returnTo=/),
    );
    expect(document.querySelector(".lost")).toBeNull();
  });
});

describe("the page around it", () => {
  it("shows Valuation Workbench pointing to /value with no /map, /learn/beta, Studio, or jargon", async () => {
    fakeBackend({ finished: firstLessons(3) });
    const { container } = renderSignedIn(<LessonsPage />);

    await waitFor(() => expect(primaryCta()).toHaveTextContent("Continue"));

    const workbench = screen.getByTestId("valuation-workbench-card");
    expect(within(workbench).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/value",
    ]);

    const hrefs = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[href]")).map((a) =>
      a.getAttribute("href"),
    );
    expect(hrefs.some((h) => h?.startsWith("/map"))).toBe(false);
    expect(hrefs.some((h) => h?.startsWith("/learn/beta"))).toBe(false);
    expect(hrefs.some((h) => h?.startsWith("/dev"))).toBe(false);
    expect(container.textContent).not.toContain("Studio");
    assertNoJargon(container);
  });
});
