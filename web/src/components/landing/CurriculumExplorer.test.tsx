import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { COURSE_CATALOG, lessonHref } from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";
import { CurriculumExplorer } from "./CurriculumExplorer";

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
};

const fetchSpy = vi.fn<typeof fetch>();
const scrollIntoViewMock = vi.fn();
let originalScrollIntoView: typeof Element.prototype.scrollIntoView | undefined;

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
  scrollIntoViewMock.mockReset();
  originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scrollIntoViewMock;
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalScrollIntoView) {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  } else {
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  }
});

function renderExplorer(auth: DiversifiedAuthState = GUEST) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <CurriculumExplorer />
    </DiversifiedAuthContext.Provider>,
  );
}

function buildSignedInOverview(): CurriculumOverviewResponse {
  return {
    tracks: [
      {
        track: {
          track_id: "track.1_accounting",
          number: 1,
          title: "Accounting",
          purpose: "Read financial statements.",
          module_ids: ["module.1_basics"],
        },
        completed_count: 1,
        total_count: 12,
        unlocked: true,
        labs: [],
        modules: [
          {
            module: {
              module_id: "module.1_basics",
              track_id: "track.1_accounting",
              order: 1,
              title: "Basics",
              summary: "Core statements.",
              session_ids: [
                "session.1_00_preview",
                "session.1_01_financial_statements_overview",
              ],
            },
            sessions: [
              {
                session: {
                  session_id: "session.1_00_preview",
                  module_id: "module.1_basics",
                  track_id: "track.1_accounting",
                  order: 1,
                  name: "What's really yours in a business",
                  title: "Preview: Why Accounting Matters in Finance",
                  summary: "Preview.",
                  lesson_id: "lesson.1_00",
                  objective_ids: [],
                  has_test: true,
                },
                unlocked: true,
                completed: true,
                completed_at: "2026-01-10T12:00:00Z",
                locked_reason: null,
                started: true,
                current_beat_id: null,
                assessment_passed: true,
                in_progress_assessment_id: null,
              },
              {
                session: {
                  session_id: "session.1_01_financial_statements_overview",
                  module_id: "module.1_basics",
                  track_id: "track.1_accounting",
                  order: 2,
                  name: "Why profit isn't the same as cash",
                  title: "1. Financial Statements: An Overview",
                  summary: "Overview.",
                  lesson_id: "lesson.1_01",
                  objective_ids: [],
                  has_test: true,
                },
                unlocked: true,
                completed: false,
                completed_at: null,
                locked_reason: null,
                started: true,
                current_beat_id: "beat.2",
                assessment_passed: null,
                in_progress_assessment_id: null,
              },
            ],
          },
        ],
      },
    ],
    unlock_all: false,
    resume_session_id: "session.1_01_financial_statements_overview",
  };
}

describe("CurriculumExplorer", () => {
  it("renders the 7-course stepper, all 163 lessons with plain names, lecture titles, and short tests, zero API calls when signed out, and zero jargon", () => {
    const { container } = renderExplorer(GUEST);
    assertNoJargon(container);
    expect(fetchSpy).not.toHaveBeenCalled();

    const stepper = screen.getByRole("list", {
      name: "Course sequence from Course 1 to Course 7",
    });
    const stepperButtons = within(stepper).getAllByRole("button");
    expect(stepperButtons).toHaveLength(7);
    expect(stepperButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(stepperButtons[0]).toHaveTextContent("Course 1");
    expect(stepperButtons[0]).toHaveTextContent("12 lessons · 12 tests");
    expect(stepperButtons[6]).toHaveTextContent("Course 7");
    expect(stepperButtons[6]).toHaveTextContent("21 lessons · 21 tests");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 163 of 163 lessons across 7 courses",
    );

    for (const course of COURSE_CATALOG) {
      expect(screen.getByTestId(`syllabus-course-${course.slug}`)).toBeInTheDocument();
    }
    const lessonItems = container.querySelectorAll('[data-testid^="syllabus-lesson-"]');
    expect(lessonItems).toHaveLength(163);

    const accountingCard = screen.getByTestId("syllabus-course-accounting");
    expect(within(accountingCard).getByText("12 lessons · 12 short tests")).toBeInTheDocument();
    expect(within(accountingCard).getByRole("button", { name: "Hide lessons" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const firstLesson = within(accountingCard).getByTestId(
      "syllabus-lesson-session.1_00_preview",
    );
    expect(
      within(firstLesson).getByRole("heading", { name: "What's really yours in a business" }),
    ).toBeInTheDocument();
    expect(
      within(firstLesson).getByText("Preview: Why Accounting Matters in Finance"),
    ).toBeInTheDocument();
    // Every lesson has a short test, so the course header states the count once instead of a per-row pill.
    expect(within(firstLesson).queryByText("Short test")).toBeNull();
    expect(within(firstLesson).getByRole("link", { name: "Start lesson" })).toHaveAttribute(
      "href",
      lessonHref("session.1_00_preview"),
    );

    const statsCard = screen.getByTestId("syllabus-course-statistics");
    expect(within(statsCard).getByText("14 lessons · 14 short tests")).toBeInTheDocument();
    expect(within(statsCard).getByRole("button", { name: "Show 14 lessons" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );

    const lifeCycleCard = screen.getByTestId("syllabus-course-corporate-life-cycle");
    expect(within(lifeCycleCard).getByText("21 lessons · 21 short tests")).toBeInTheDocument();

    // Every one of the 163 lessons includes a 5-question short test; old counts never appear.
    expect(container.textContent).not.toContain("136");
    expect(container.textContent).not.toContain("681");
  });

  it("supports Expand all, Collapse all, and individual course toggles", () => {
    renderExplorer(GUEST);

    const toggleAllBtn = screen.getByRole("button", { name: "Expand all" });
    fireEvent.click(toggleAllBtn);

    expect(screen.getByRole("button", { name: "Collapse all" })).toBeInTheDocument();
    const hideButtons = screen.getAllByRole("button", { name: "Hide lessons" });
    expect(hideButtons).toHaveLength(7);
    for (const button of hideButtons) {
      expect(button).toHaveAttribute("aria-expanded", "true");
    }

    // All 163 lessons render as quiet rows without a repeated per-row "Short test" pill.
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(163);
    expect(screen.queryAllByText("Short test")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.getByRole("button", { name: "Expand all" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide lessons" })).toBeNull();

    const statsCard = screen.getByTestId("syllabus-course-statistics");
    const showStats = within(statsCard).getByRole("button", { name: "Show 14 lessons" });
    fireEvent.click(showStats);
    expect(within(statsCard).getByRole("button", { name: "Hide lessons" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("filters by curriculum track and difficulty level and resets via Clear filters", () => {
    const { container } = renderExplorer(GUEST);

    const trackGroup = screen.getByRole("group", { name: "Filter by curriculum track" });
    const levelGroup = screen.getByRole("group", { name: "Filter by difficulty level" });

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Foundations" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 38 of 163 lessons across 3 courses",
    );
    expect(screen.getByTestId("syllabus-course-accounting")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-statistics")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-foundations-of-finance")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-valuation")).toBeNull();

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Corporate Finance" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 37 of 163 lessons across 1 course",
    );

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Valuation & Investing" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 88 of 163 lessons across 3 courses",
    );

    fireEvent.click(within(trackGroup).getByRole("button", { name: "All 7 Courses" }));
    fireEvent.click(within(levelGroup).getByRole("button", { name: "Introductory" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 38 of 163 lessons across 3 courses",
    );

    fireEvent.click(within(levelGroup).getByRole("button", { name: "Core" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 104 of 163 lessons across 3 courses",
    );

    fireEvent.click(within(levelGroup).getByRole("button", { name: "Advanced" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 21 of 163 lessons across 1 course",
    );
    expect(screen.getByTestId("syllabus-course-corporate-life-cycle")).toBeInTheDocument();

    // Combining incompatible track + level renders the empty state cleanly.
    fireEvent.click(within(trackGroup).getByRole("button", { name: "Foundations" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 0 of 163 lessons across 0 courses",
    );
    const emptyState = screen.getByRole("region", { name: "No matching syllabus results" });
    expect(
      within(emptyState).getByText("No lessons match your current filters."),
    ).toBeInTheDocument();
    assertNoJargon(container);

    fireEvent.click(within(emptyState).getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 163 of 163 lessons across 7 courses",
    );
  });

  it("searches live across plain lesson names and lecture titles, clears search, and supports empty-state suggestion chips", () => {
    const { container } = renderExplorer(GUEST);

    const searchbox = screen.getByRole("searchbox", {
      name: "Search courses and lesson topics",
    });

    fireEvent.change(searchbox, { target: { value: "Bitcoin" } });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 1 of 163 lessons across 1 course",
    );
    const invCard = screen.getByTestId("syllabus-course-investment-philosophies");
    expect(within(invCard).getByText(/1 of 42 lessons/)).toBeInTheDocument();
    const bitcoinLesson = within(invCard).getByTestId(
      "syllabus-lesson-session.6_40_bitcoin_and_crypto",
    );
    expect(
      within(bitcoinLesson).getByRole("heading", { name: "What is bitcoin, really?" }),
    ).toBeInTheDocument();
    expect(within(bitcoinLesson).getByText("40. Bitcoin and Crypto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Expand all" })).toBeNull();

    // Also matches by NEW's plain-English lesson name when absent from the lecture title.
    fireEvent.change(searchbox, { target: { value: "Hunting for bargains" } });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 2 of 163 lessons across 1 course",
    );
    expect(
      screen.getByTestId("syllabus-lesson-session.6_12_intro_value_investing"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("syllabus-lesson-session.6_16_value_where_is_beef"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(searchbox).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 163 of 163 lessons across 7 courses",
    );

    fireEvent.change(searchbox, { target: { value: "zzzznonexistenttopic" } });
    const emptyState = screen.getByRole("region", { name: "No matching syllabus results" });
    fireEvent.click(within(emptyState).getByRole("button", { name: "Cash flow" }));
    expect(searchbox).toHaveValue("Cash flow");
    expect(screen.queryByRole("region", { name: "No matching syllabus results" })).toBeNull();
    assertNoJargon(container);
  });

  it("clears active filters, focuses, expands, and scrolls when selecting a filtered-out course from the stepper", () => {
    renderExplorer(GUEST);

    const levelGroup = screen.getByRole("group", { name: "Filter by difficulty level" });
    fireEvent.click(within(levelGroup).getByRole("button", { name: "Advanced" }));
    expect(screen.queryByTestId("syllabus-course-accounting")).toBeNull();

    const stepper = screen.getByRole("list", {
      name: "Course sequence from Course 1 to Course 7",
    });
    const course1Button = within(stepper).getByRole("button", { name: /Course 1/ });
    expect(course1Button).toHaveAttribute(
      "title",
      "Clear filters and jump to Course 1: Accounting",
    );

    fireEvent.click(course1Button);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 163 of 163 lessons across 7 courses",
    );
    const accountingCard = screen.getByTestId("syllabus-course-accounting");
    expect(accountingCard).toHaveAttribute("data-focused", "true");
    expect(within(accountingCard).getByRole("button", { name: "Hide lessons" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(scrollIntoViewMock).toHaveBeenCalled();
  });

  it("hydrates learner progress from /api/bff/api/curriculum when signed in and falls back silently on error", async () => {
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(buildSignedInOverview()), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const firstRender = renderExplorer(SIGNED_IN);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/bff/api/curriculum",
        expect.objectContaining({ method: "GET" }),
      );
    });

    const accountingCard = screen.getByTestId("syllabus-course-accounting");
    expect(await within(accountingCard).findByText(/1 of 12 completed/)).toBeInTheDocument();
    expect(within(accountingCard).getByRole("link", { name: "Resume course" })).toHaveAttribute(
      "href",
      lessonHref("session.1_01_financial_statements_overview"),
    );

    const doneLesson = within(accountingCard).getByTestId("syllabus-lesson-session.1_00_preview");
    expect(within(doneLesson).getByText("Completed")).toBeInTheDocument();
    expect(within(doneLesson).getByRole("link", { name: "Review lesson" })).toBeInTheDocument();

    const startedLesson = within(accountingCard).getByTestId(
      "syllabus-lesson-session.1_01_financial_statements_overview",
    );
    expect(within(startedLesson).getByText("In progress")).toBeInTheDocument();
    expect(within(startedLesson).getByRole("link", { name: "Resume lesson" })).toBeInTheDocument();
    assertNoJargon(firstRender.container);

    firstRender.unmount();

    fetchSpy.mockRejectedValueOnce(new Error("offline"));
    const fallbackRender = renderExplorer(SIGNED_IN);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 163 of 163 lessons across 7 courses",
    );
    assertNoJargon(fallbackRender.container);
  });
});
