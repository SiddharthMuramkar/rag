import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPEN_QA_HREF } from "@/lib/course/routes";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { ProgressTestAuth } from "@/test/progressAuth";
import { resetProgressMemoryCache } from "@/lib/curriculum/useCourseProgress";
import { CourseJourneyView, journeyCta } from "./CourseJourneyView";
import { installCourseBackend as installBackend, journeyOf } from "@/test/journeyFixture";

const ALL_LESSON_IDS = COURSE_MODULES.flatMap((item) => item.units.map((unit) => unit.id));
const ACC = COURSE_MODULES[0];
const STAT = COURSE_MODULES[1];

function course(slug: string): HTMLElement {
  return screen.getByTestId(`journey-course-${slug}`);
}

function lesson(lessonId: string): HTMLElement {
  return screen.getByTestId(`journey-lesson-${lessonId}`);
}

/** The page once the server's journey is on it. */
async function renderReady(): Promise<void> {
  render(<CourseJourneyView />, { wrapper: ProgressTestAuth });
  await waitFor(() =>
    expect(screen.getByRole("list", { name: "Courses in order" })).toHaveAttribute("data-journey", "ready"),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  resetProgressMemoryCache();
});

afterEach(() => {
  resetProgressMemoryCache();
  vi.restoreAllMocks();
});

describe("CourseJourneyView", () => {
  it("lists the 7 courses in order, numbered 01 to 07, without institutional codes, with progress and totals", async () => {
    installBackend({ journey: () => journeyOf() });
    await renderReady();

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);

    const list = screen.getByRole("list", { name: "Courses in order" });
    // Grouped under the 3 curriculum track chapter dividers.
    const trackHeaders = Array.from(list.children)
      .filter((el) => el.getAttribute("role") === "presentation")
      .map((el) => el.textContent?.trim());
    expect(trackHeaders).toEqual(["Foundations", "Corporate Finance", "Valuation & Investing"]);

    const cards = within(list).getAllByTestId(/^journey-course-/);
    expect(cards.map((card) => card.getAttribute("data-testid"))).toEqual(
      COURSE_MODULES.map((item) => `journey-course-${item.slug}`),
    );
    expect(cards).toHaveLength(7);
    for (const [index, item] of COURSE_MODULES.entries()) {
      const card = within(cards[index]);
      expect(card.getByText(`0${index + 1}`)).toBeInTheDocument();
      expect(card.queryByText(item.code)).toBeNull();
      expect(card.getByRole("heading", { level: 2, name: item.title })).toBeInTheDocument();
      // The lessons sit in a controlled accordion button naming the course it opens.
      const toggle = card.getByTestId(`journey-toggle-${item.slug}`);
      expect(toggle.tagName).toBe("BUTTON");
      expect(toggle).toHaveAttribute("aria-expanded", index === 0 ? "true" : "false");
      expect(toggle).toHaveTextContent(
        new RegExp(`${item.title}:\\s*${index === 0 ? "Hide" : "Show"} lessons`),
      );
      const bar = card.getByRole("progressbar", { name: `${item.title} progress` });
      expect(bar).toHaveAttribute("aria-valuemin", "0");
      expect(bar).toHaveAttribute("aria-valuemax", String(item.units.length));
      expect(bar).toHaveAttribute("aria-valuenow", "0");
      expect(bar).toHaveAttribute("aria-valuetext", `0 of ${item.units.length} lessons mastered`);
      expect(card.getByText(`0 of ${item.units.length} lessons mastered`)).toBeInTheDocument();
      // Every lesson of the course, in order, under its curriculum title.
      const rows = within(card.getByRole("list", { name: `${item.title} lessons` })).getAllByTestId(
        /^journey-lesson-/,
      );
      expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual(
        item.units.map((unit) => `journey-lesson-${unit.id}`),
      );
      expect(rows[0]).toHaveTextContent(item.units[0].title);
    }
    expect(screen.getAllByTestId(/^journey-lesson-/)).toHaveLength(ALL_LESSON_IDS.length);
    expect(screen.getByText(`7 courses · ${getTotalUnitCount()} lessons · step by step`)).toBeInTheDocument();
  });

  it("gives a new learner one clear Start Lesson 1 button, single Up next badge, and quiet lock indicators", async () => {
    installBackend({ journey: () => journeyOf() });
    await renderReady();

    const first = ACC.units[0];
    const second = ACC.units[1];
    const cta = screen.getByTestId("journey-primary-cta");
    expect(cta).toHaveTextContent(/^Start Lesson 1: Financial Statements$/);
    expect(cta).toHaveAttribute("href", `/learn/accounting?lesson=${first.id}`);
    expect(screen.getAllByTestId("journey-primary-cta")).toHaveLength(1);

    // Course 1 is open on its first lesson: a real link with merged "Up next" badge.
    expect(course("accounting")).toHaveAttribute("data-locked", "false");
    expect(course("accounting")).toHaveAttribute("data-completed", "false");
    expect(lesson(first.id)).toHaveAttribute("data-locked", "false");
    expect(lesson(first.id)).toHaveAttribute("data-mastered", "false");
    const link = within(lesson(first.id)).getByRole("link", {
      name: new RegExp(`^Lesson 1 ${first.title}\\s*${first.duration}\\s*Up next$`),
    });
    expect(link).toHaveAttribute("href", `/learn/accounting?lesson=${first.id}`);
    // The recommended course starts open; the others keep their lessons in the document, collapsed.
    expect(screen.getByTestId("journey-toggle-accounting")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("journey-toggle-statistics")).toHaveAttribute("aria-expanded", "false");

    // Single calm unlock hint sits above the locked lessons inside Course 1.
    expect(course("accounting")).toHaveTextContent(
      "Complete Lesson 1 to unlock the rest — or unlock all anytime.",
    );

    // Lesson 2 is locked: not a link, shows subtle lock icon & mist-glass expandable preview.
    expect(lesson(second.id)).toHaveAttribute("data-locked", "true");
    expect(within(lesson(second.id)).queryByRole("link")).toBeNull();
    expect(within(lesson(second.id)).getByLabelText("Locked")).toBeInTheDocument();
    const previewBtn = within(lesson(second.id)).getByRole("button", {
      name: new RegExp(second.title),
    });
    expect(previewBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(previewBtn);
    expect(previewBtn).toHaveAttribute("aria-expanded", "true");
    expect(lesson(second.id)).toHaveTextContent(second.summary);

    // Course 2 is locked with a calm prerequisite caption, and none of its lessons is a link.
    expect(course("statistics")).toHaveAttribute("data-locked", "true");
    expect(course("statistics")).toHaveTextContent("Unlocks after Accounting");
    expect(within(course("statistics")).queryAllByRole("link")).toHaveLength(0);
    expect(lesson(STAT.units[0].id)).toHaveAttribute("data-locked", "true");
    // In the whole list exactly one lesson can be opened.
    expect(within(screen.getByRole("list", { name: "Courses in order" })).getAllByRole("link")).toHaveLength(1);
  });

  it("gives a learner mid-course an explicit course and lesson resume CTA", async () => {
    const [one, two, three] = ACC.units;
    installBackend({ journey: () => journeyOf({ mastered: [one.id, two.id], started: [three.id] }) });
    await renderReady();

    const cta = screen.getByTestId("journey-primary-cta");
    const shortThree = three.title.split(":")[0]?.trim() ?? three.title;
    expect(cta).toHaveTextContent(`Continue ${ACC.shortTitle} · Lesson 3: ${shortThree}`);
    expect(cta).toHaveAttribute("href", `/learn/accounting?lesson=${three.id}`);
    expect(cta).toHaveAccessibleDescription(
      new RegExp(`Course 1 · Accounting · Lesson 3: ${three.title}`),
    );

    expect(lesson(one.id)).toHaveAttribute("data-mastered", "true");
    expect(lesson(one.id)).toHaveTextContent("Mastered");
    expect(within(lesson(one.id)).getByRole("link")).toHaveAttribute("href", `/learn/accounting?lesson=${one.id}`);
    expect(lesson(three.id)).toHaveTextContent("In progress");
    expect(within(course("accounting")).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(course("accounting")).toHaveTextContent(`2 of ${ACC.units.length} lessons mastered`);
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(`2 of ${getTotalUnitCount()} lessons mastered`);
  });

  it("labels the button with explicit course and lesson context, whichever course it is in", () => {
    const accounting = ACC.units.map((unit) => unit.id);
    const cta = journeyCta(journeyOf({ mastered: accounting }));
    const statShort = STAT.units[0].title.split(":")[0]?.trim() ?? STAT.units[0].title;
    expect(cta?.label).toBe(`Continue ${STAT.shortTitle} · Lesson 1: ${statShort}`);
    expect(cta?.href).toBe(`/learn/statistics?lesson=${STAT.units[0].id}`);
    expect(cta?.detail).toBe(`Course 2 · Statistics · Lesson 1: ${STAT.units[0].title}`);
    // Unlock All with nothing begun still starts at the lesson the journey recommends.
    expect(journeyCta(journeyOf({ unlockAll: true }))?.label).toBe("Start Lesson 1: Financial Statements");
    expect(journeyCta(journeyOf({ mastered: ALL_LESSON_IDS }))).toBeNull();
  });

  it("posts Unlock All to /preferences and opens every course and lesson from the answer", async () => {
    const calls = installBackend({
      journey: () => journeyOf(),
      preferences: (body) => journeyOf({ unlockAll: body.unlock_all_mode === true }),
    });
    await renderReady();

    const toggle = screen.getByRole("switch", { name: "Unlock all lessons" });
    expect(toggle).toHaveAccessibleDescription(
      /Already know the basics\? Open all 45 lessons in any order\./i,
    );
    expect(screen.getAllByTestId("unlock-all-toggle")).toEqual([toggle]);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getAllByTestId(/^journey-lesson-/).filter((row) => row.dataset.locked === "true")).toHaveLength(
      ALL_LESSON_IDS.length - 1,
    );

    // A second click while the request is on its way sends nothing more.
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-disabled", "true");

    await waitFor(() => expect(course("corporate-life-cycle")).toHaveAttribute("data-locked", "false"));
    const posts = calls.filter((call) => call.path === "/preferences");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      method: "POST",
      body: { unlock_all_mode: true, session_state: { unlock_all_mode: true } },
    });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(toggle).not.toHaveAttribute("aria-disabled"));
    for (const item of COURSE_MODULES) {
      expect(course(item.slug)).toHaveAttribute("data-locked", "false");
    }
    const rows = screen.getAllByTestId(/^journey-lesson-/);
    expect(rows).toHaveLength(ALL_LESSON_IDS.length);
    for (const row of rows) {
      expect(row).toHaveAttribute("data-locked", "false");
      expect(within(row).getByRole("link")).toBeInTheDocument();
    }
    expect(screen.queryByRole("alert")).toBeNull();

    // Off again: the journey that comes back locks them again, with no reload.
    fireEvent.click(toggle);
    await waitFor(() => expect(course("statistics")).toHaveAttribute("data-locked", "true"));
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("says so and leaves the switch off when the preference cannot be saved", async () => {
    const calls = installBackend({ journey: () => journeyOf() });
    await renderReady();

    const toggle = screen.getByTestId("unlock-all-toggle");
    fireEvent.click(toggle);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Couldn't update that setting right now/i);
    expect(calls.filter((call) => call.path === "/preferences")).toHaveLength(1);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).not.toHaveAttribute("aria-disabled");
    expect(course("statistics")).toHaveAttribute("data-locked", "true");
  });

  it("shows the static courses, busy and with nothing to click, until the journey arrives", () => {
    // A server that never answers.
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>(() => undefined));
    render(<CourseJourneyView />, { wrapper: ProgressTestAuth });

    const list = screen.getByRole("list", { name: "Courses in order" });
    expect(list).toHaveAttribute("aria-busy", "true");
    expect(list).toHaveAttribute("data-journey", "static");
    expect(screen.getByRole("status")).toHaveTextContent("Loading your progress");
    expect(within(list).getAllByTestId(/^journey-course-/)).toHaveLength(COURSE_MODULES.length);
    expect(within(list).getAllByTestId(/^journey-lesson-/)).toHaveLength(ALL_LESSON_IDS.length);
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByTestId("journey-primary-cta")).toBeNull();
    // No lock is claimed before the server has said what is open.
    expect(course("statistics")).not.toHaveAttribute("data-locked");
    expect(lesson(ACC.units[1].id)).not.toHaveAttribute("data-locked");
    expect(list).not.toHaveTextContent("Locked");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a journey that could not be loaded and asks again on Try again", async () => {
    let up = false;
    const calls = installBackend({ journey: () => (up ? journeyOf() : undefined) });
    render(<CourseJourneyView />, { wrapper: ProgressTestAuth });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/We couldn't load your saved progress right now\./i);
    const list = screen.getByRole("list", { name: "Courses in order" });
    expect(list).toHaveAttribute("data-journey", "static");
    expect(list).toHaveAttribute("aria-busy", "false");
    expect(within(list).getAllByTestId(/^journey-course-/)).toHaveLength(COURSE_MODULES.length);
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    expect(list).not.toHaveTextContent("Locked");
    expect(screen.queryByTestId("journey-primary-cta")).toBeNull();

    up = true;
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(list).toHaveAttribute("data-journey", "ready"));
    expect(calls.filter((call) => call.path === "/journey")).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("journey-primary-cta")).toHaveTextContent(
      "Start Lesson 1: Financial Statements",
    );
  });

  it("replaces the button with a completion summary once every course is complete", async () => {
    installBackend({ journey: () => journeyOf({ mastered: ALL_LESSON_IDS }) });
    await renderReady();

    expect(screen.queryByTestId("journey-primary-cta")).toBeNull();
    const done = screen.getByTestId("journey-complete");
    expect(done).toHaveTextContent("All 7 courses complete");
    expect(done).toHaveTextContent(`every one of the ${getTotalUnitCount()} lessons`);
    const action = within(done).getByRole("link");
    expect(action).toHaveTextContent("Review from Course 1");
    expect(action).toHaveAttribute("href", `/learn/accounting?lesson=${ACC.units[0].id}`);
    expect(screen.getByTestId("journey-summary")).toHaveTextContent(
      `${getTotalUnitCount()} of ${getTotalUnitCount()} lessons mastered · 7 of 7 courses complete`,
    );
    for (const item of COURSE_MODULES) {
      expect(course(item.slug)).toHaveAttribute("data-completed", "true");
      expect(course(item.slug)).toHaveTextContent("Complete");
    }
  });

  it("keeps the minimal .lg-glass header with Ask a Question, Sign in, and quiet page-bottom Unlock All", async () => {
    installBackend({ journey: () => journeyOf() });
    render(
      <DiversifiedAuthContext.Provider value={{ enabled: true, loading: false, user: null }}>
        <CourseJourneyView />
      </DiversifiedAuthContext.Provider>,
    );
    expect(screen.queryByTestId("journey-primary-cta")).not.toBeInTheDocument();

    const headerEl = screen.getByRole("banner");
    expect(headerEl.className).toContain("lg-glass-bar");
    const header = within(headerEl);
    expect(header.getByRole("link", { name: "Back to Diversified home" })).toHaveAttribute("href", "/");
    // AuthNavControl, signed out: its native link to /login?returnTo=%2Flearn.
    expect(header.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );
    // Unlock All lives quietly at page bottom + inside overflow menu, never cluttering the header.
    expect(header.queryByRole("switch")).toBeNull();
    expect(screen.getByTestId("unlock-all-toggle")).toBeInTheDocument();

    const qa = header.getByRole("link", { name: "Ask a Question" });
    expect(OPEN_QA_HREF).toBe("/learn?mode=qa");
    expect(qa).toHaveAttribute("href", OPEN_QA_HREF);
    // It does not compete with the course path: Ask a Question uses glass chrome while the hero CTA is primary.
    expect(qa.className).toContain("lg-btn-glass");
    expect(qa.className).not.toContain("lg-btn-primary");

  });

  it("hides standalone ThemeToggle and renders ONLY the 30px avatar menu in the header when signed in", async () => {
    installBackend({ journey: () => journeyOf() });
    render(
      <DiversifiedAuthContext.Provider
        value={{
          enabled: true,
          loading: false,
          user: {
            id: "default",
            email: "alex@example.com",
            firstName: "Alex",
            lastName: "Learner",
          },
          signOutAction: vi.fn(),
        }}
      >
        <CourseJourneyView />
      </DiversifiedAuthContext.Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("journey-primary-cta")).toBeInTheDocument());

    const header = within(screen.getByRole("banner"));
    expect(header.queryByRole("button", { name: "Dark mode" })).toBeNull();
    expect(header.queryByRole("button", { name: "Journey options" })).toBeNull();
    expect(header.queryByText("alex@example.com")).toBeNull();
    expect(header.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });

  it("renders the 3-item .ios-glass-dock and mobile More IosBottomSheet on < 768px portrait", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );

    try {
      installBackend({ journey: () => journeyOf() });
      await renderReady();

      const dock = screen.getByTestId("journey-mobile-dock");
      expect(dock.querySelector(".ios-glass-dock")).not.toBeNull();
      expect(within(dock).getByRole("link", { name: /Journey/i })).toHaveAttribute("href", "/learn");
      expect(within(dock).getByRole("link", { name: /Curriculum/i })).toHaveAttribute("href", "/curriculum");
      expect(within(dock).getByRole("link", { name: /Ask Q&A/i })).toHaveAttribute("href", OPEN_QA_HREF);

      // More menu opens inside IosBottomSheet on mobile portrait
      fireEvent.click(screen.getByRole("button", { name: "Journey options" }));
      const sheet = screen.getByRole("dialog", { name: "Journey options" });
      expect(sheet.hasAttribute("data-ios-bottom-sheet")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
