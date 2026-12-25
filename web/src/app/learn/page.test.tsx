import { act, configure, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { LAB_TITLES } from "@/copy/lessons";
import { COURSE_CATALOG, COURSE_STATS } from "@/lib/curriculum/courseCatalog";
import { forgetProgress } from "@/lib/keptProgress";
import { lessonHref } from "@/lib/links";
import { assertNoJargon } from "@/test/assertNoJargon";
import { fakeBackend, firstLessons, lessonAt } from "@/test/learner";
import { renderSignedIn } from "@/test/signedIn";
import * as learnPageModule from "./page";
import LearnPage from "./page";

let currentSearchParams = new URLSearchParams();
const routerRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => currentSearchParams,
  useRouter: () => ({ refresh: routerRefresh }),
}));

vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

beforeEach(() => {
  window.localStorage.clear();
  forgetProgress();
  currentSearchParams = new URLSearchParams();
  routerRefresh.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("/learn page (CourseJourneyView)", () => {
  it("exports page metadata and default component only, kept out of search engines", () => {
    expect(learnPageModule.metadata).toMatchObject({
      title: "Lessons · Diversified",
      robots: { index: false, follow: false },
    });
    expect(Object.keys(learnPageModule).sort()).toEqual(["default", "metadata"]);
  });

  it("renders Liquid Glass header, hero progress card, 3-track 7-course list, Valuation Workbench, and zero jargon", async () => {
    fakeBackend({
      finished: firstLessons(2),
      begun: { [lessonAt(2)]: 2 },
    });

    const { container } = renderSignedIn(<LearnPage />);

    await screen.findByRole("heading", { level: 1, name: "Your course journey" });

    // Header navigation links: Lessons, Progress, Value (never /map or /learn/beta)
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Lessons" })).toHaveAttribute("href", "/learn");
    expect(within(nav).getByRole("link", { name: "Lessons" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Progress" })).toHaveAttribute("href", "/progress");
    expect(within(nav).getByRole("link", { name: "Value" })).toHaveAttribute("href", "/value");
    expect(within(nav).queryByRole("link", { name: /map/i })).toBeNull();

    // Signed-in account popover holds Curriculum, Progress, History, Valuation Workbench (/value), Unlock all
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    const accountMenu = await screen.findByRole("menu", { name: "Account menu" });
    expect(within(accountMenu).getByRole("menuitem", { name: /Browse Curriculum/i })).toHaveAttribute(
      "href",
      "/curriculum",
    );
    expect(within(accountMenu).getByRole("menuitem", { name: /^Progress/i })).toHaveAttribute(
      "href",
      "/progress",
    );
    expect(within(accountMenu).getByRole("menuitem", { name: /History/i })).toHaveAttribute(
      "href",
      "/history",
    );
    expect(within(accountMenu).getByRole("menuitem", { name: /Valuation Workbench/i })).toHaveAttribute(
      "href",
      "/value",
    );
    expect(within(accountMenu).getByRole("menuitemcheckbox", { name: /Unlock all lessons/i })).toBeInTheDocument();
    expect(within(accountMenu).queryByRole("menuitem", { name: /Concept Map/i })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });

    // Hero card stats, progress bar, Up next row, and Continue CTA
    const hero = screen.getByTestId("journey-hero");
    expect(hero).toHaveTextContent(
      `${COURSE_STATS.courses} courses · ${COURSE_STATS.lessons} lessons · ${COURSE_STATS.tests} short tests`,
    );
    await waitFor(() => {
      expect(screen.getByTestId("journey-summary")).toHaveTextContent(
        `2 of ${COURSE_STATS.lessons} lessons complete · 0 of ${COURSE_STATS.courses} courses complete`,
      );
    });
    const overallBar = within(hero).getByRole("progressbar", {
      name: "Overall course journey progress",
    });
    expect(overallBar).toHaveAttribute("aria-valuenow", "2");
    expect(overallBar).toHaveAttribute("aria-valuemax", String(COURSE_STATS.lessons));

    expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Up next");
    expect(screen.getByTestId("journey-up-next")).toHaveTextContent("Step 2 of 3");
    const cta = screen.getByTestId("journey-primary-cta");
    expect(cta).toHaveTextContent("Continue");
    expect(cta).toHaveAttribute("href", lessonHref(lessonAt(2)));

    // 3 track groups + 7 courses
    const courseList = screen.getByRole("list", { name: "Courses in order" });
    expect(within(courseList).getByText("Foundations")).toBeInTheDocument();
    expect(within(courseList).getAllByText("Corporate Finance").length).toBeGreaterThanOrEqual(2);
    expect(within(courseList).getByText("Valuation & Investing")).toBeInTheDocument();
    expect(screen.getByTestId("journey-course-accounting")).toHaveAttribute("data-locked", "false");
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "true");

    // Valuation Workbench card points to /value; no /map, /learn/beta, /dev, or "Studio"
    const workbench = screen.getByTestId("valuation-workbench-card");
    expect(within(workbench).getByRole("heading", { name: "Valuation Workbench" })).toBeInTheDocument();
    expect(within(workbench).getByRole("link")).toHaveAttribute("href", "/value");

    const allHrefs = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[href]")).map((a) =>
      a.getAttribute("href"),
    );
    expect(allHrefs.some((href) => href?.startsWith("/map"))).toBe(false);
    expect(allHrefs.some((href) => href?.startsWith("/learn/beta"))).toBe(false);
    expect(allHrefs.some((href) => href?.startsWith("/dev"))).toBe(false);
    expect(container.textContent).not.toContain("Studio");
    assertNoJargon(container);
  });

  it("filters courses with segmented pills and offers calm empty-state recovery", async () => {
    fakeBackend({ finished: firstLessons(2) });
    renderSignedIn(<LearnPage />);

    await waitFor(() => {
      expect(screen.getByTestId("journey-summary")).toHaveTextContent(
        `2 of ${COURSE_STATS.lessons} lessons complete`,
      );
    });

    const filterGroup = screen.getByRole("group", { name: "Filter courses" });
    const inProgressBtn = within(filterGroup).getByRole("button", { name: /In progress/i });
    const completedBtn = within(filterGroup).getByRole("button", { name: /Completed/i });

    fireEvent.click(inProgressBtn);
    expect(inProgressBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("journey-course-accounting")).toBeInTheDocument();
    expect(screen.queryByTestId("journey-course-valuation")).toBeNull();
    expect(screen.getByText("Showing 1 of 7 courses")).toBeInTheDocument();

    fireEvent.click(completedBtn);
    expect(completedBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("No completed courses yet.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show all courses" }));
    expect(screen.getByTestId("journey-course-accounting")).toBeInTheDocument();
    expect(screen.getByTestId("journey-course-valuation")).toBeInTheDocument();
  });

  it("searches lessons live via FindLesson and restores courses on Escape", async () => {
    fakeBackend({ finished: firstLessons(2) });
    renderSignedIn(<LearnPage />);

    await screen.findByRole("list", { name: "Courses in order" });

    const searchInput = screen.getByRole("searchbox");
    fireEvent.change(searchInput, { target: { value: "income statement" } });

    await waitFor(() => {
      expect(screen.queryByRole("list", { name: "Courses in order" })).toBeNull();
    });
    expect(document.querySelector(".found-say")).toHaveTextContent(/\d+ lessons?/i);

    fireEvent.keyDown(searchInput, { key: "Escape" });
    await screen.findByRole("list", { name: "Courses in order" });
    expect(screen.getByTestId("journey-course-valuation")).toBeInTheDocument();
  });

  it("toggles UnlockAllToggle via PUT /api/curriculum/preferences and syncs on external preference events", async () => {
    const backend = fakeBackend({ finished: firstLessons(1), openAll: false });
    const { container } = renderSignedIn(<LearnPage />);

    const toggle = await screen.findByTestId("unlock-all-toggle");
    await waitFor(() => expect(toggle).not.toBeDisabled());
    expect(toggle).toHaveAttribute("role", "switch");
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "true");

    // 1. Toggle UnlockAllToggle directly
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "true");
    });
    expect(backend.calls).toContain("PUT /api/curriculum/preferences");
    await waitFor(() => {
      expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "false");
    });
    expect(
      screen.getByText(`Free-explore mode · All ${COURSE_STATS.lessons} lessons open`),
    ).toBeInTheDocument();
    assertNoJargon(container);

    // 2. External PREFERENCES_CHANGED_EVENT triggers fresh GET /api/curriculum
    const getCountBefore = backend.calls.filter((call) => call === "GET /api/curriculum").length;
    backend.learner = { ...backend.learner, openAll: false };

    act(() => {
      dispatchPreferencesChanged({ unlock_all: false });
    });

    await waitFor(() => {
      const getCountAfter = backend.calls.filter((call) => call === "GET /api/curriculum").length;
      expect(getCountAfter).toBeGreaterThan(getCountBefore);
    });
    await waitFor(() => {
      expect(toggle).toHaveAttribute("aria-checked", "false");
    });
    expect(screen.getByTestId("journey-course-valuation")).toHaveAttribute("data-locked", "true");
  });

  it("expands and scrolls to the matching course when ?course=<slug> query param is present", async () => {
    currentSearchParams = new URLSearchParams("course=valuation");
    fakeBackend();

    const { container } = renderSignedIn(<LearnPage />);
    await screen.findByRole("list", { name: "Courses in order" });

    expect(screen.getByTestId("journey-toggle-valuation")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("journey-toggle-accounting")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    assertNoJargon(container);
  });

  it("surfaces optional non-blocking practice labs inside Accounting without raw ids or jargon", async () => {
    const course1Count = COURSE_CATALOG[0].lessonCount;
    fakeBackend({ finished: firstLessons(course1Count) });

    const { container } = renderSignedIn(<LearnPage />);
    await waitFor(() => {
      expect(screen.getByTestId("journey-summary")).toHaveTextContent(
        `${course1Count} of ${COURSE_STATS.lessons} lessons complete`,
      );
    });

    // Open Accounting so its optional practice labs are visible and accessible
    const accountingToggle = screen.getByTestId("journey-toggle-accounting");
    if (accountingToggle.getAttribute("aria-expanded") !== "true") {
      fireEvent.click(accountingToggle);
    }

    const midLab = screen.getByTestId("journey-lab-lab.1_1");
    expect(midLab).toHaveAttribute("data-optional", "true");
    expect(midLab).toHaveAttribute("data-gate", "false");
    expect(midLab).toHaveTextContent(LAB_TITLES["lab.1_1"]);
    expect(midLab).toHaveTextContent("Optional lab");

    const endLab = screen.getByTestId("journey-lab-lab.1_2");
    expect(endLab).toHaveAttribute("data-optional", "true");
    expect(endLab).toHaveAttribute("data-gate", "false");
    expect(endLab).toHaveTextContent(LAB_TITLES["lab.1_2"]);
    expect(endLab).toHaveTextContent("Optional lab");
    expect(within(endLab).getByRole("link")).toHaveAttribute("href", "/learn/lab/lab.1_2");

    // Course 2 is unlocked even though lab.1_2 is not completed (labs never block progression)
    expect(screen.getByTestId(`journey-course-${COURSE_CATALOG[1].slug}`)).toHaveAttribute(
      "data-locked",
      "false",
    );

    expect(container.textContent).not.toMatch(/\blab\.1_[12]\b/);
    assertNoJargon(container);
  });
});
