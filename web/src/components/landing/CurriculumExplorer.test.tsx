import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CurriculumPage, { metadata as curriculumMetadata } from "@/app/curriculum/page";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { resetProgressMemoryCache } from "@/lib/curriculum/useCourseProgress";
import { CurriculumBoard, courseEntryHref, lessonHref } from "./CurriculumBoard";
import { CurriculumExplorer } from "./CurriculumExplorer";

type MockWorkosUser = {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
};

let mockWorkosAuthState: {
  user: MockWorkosUser | null;
  loading: boolean;
} = {
  user: null,
  loading: false,
};

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  AuthKitProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => mockWorkosAuthState,
}));

vi.mock("@/app/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

afterEach(() => {
  mockWorkosAuthState = { user: null, loading: false };
  window.localStorage.clear();
  resetProgressMemoryCache();
  vi.restoreAllMocks();
});

describe("CurriculumExplorer", () => {
  it("renders all 7 courses (ACC-101..CLC-501), all 45 lessons, 169 concept steps, and the 01->07 dependency rail by default", () => {
    render(<CurriculumExplorer />);

    const totalLessons = getTotalUnitCount();
    const totalSteps = COURSE_MODULES.reduce(
      (sum, course) =>
        sum + course.units.reduce((unitSum, unit) => unitSum + unit.steps.length, 0),
      0,
    );

    expect(totalLessons).toBe(45);
    expect(totalSteps).toBe(169);

    expect(
      screen.getByText("Showing 45 of 45 lessons across 7 classes"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/7 classes · 45 lessons · 169 concept steps · ~22 hrs · 45 Mastery Tests/i),
    ).toBeInTheDocument();

    // 01 -> 07 interactive dependency rail renders every course in canonical order.
    const rail = screen.getByRole("list", {
      name: "Course dependency sequence from 01 to 07",
    });
    const railButtons = within(rail).getAllByRole("button");
    expect(railButtons).toHaveLength(7);
    for (const [index, course] of COURSE_MODULES.entries()) {
      expect(railButtons[index]).toHaveTextContent(String(index + 1).padStart(2, "0"));
      expect(railButtons[index]).toHaveTextContent(course.code);
      expect(railButtons[index]).toHaveTextContent(`${course.units.length} lessons`);
    }

    // All 7 course cards and 45 lesson rows render in the syllabus section.
    const courseCards = screen.getAllByTestId(/^syllabus-course-/);
    expect(courseCards).toHaveLength(7);
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(45);

    for (const course of COURSE_MODULES) {
      const card = screen.getByTestId(`syllabus-course-${course.slug}`);
      expect(within(card).getByText(course.code)).toBeInTheDocument();
      expect(within(card).getByRole("heading", { level: 3, name: course.title })).toBeInTheDocument();
      expect(within(card).getByRole("link", { name: /Start course/i })).toHaveAttribute(
        "href",
        courseEntryHref(course, () => false),
      );
    }
  });

  it("narrows courses accurately when filtering by curriculum track", () => {
    render(<CurriculumExplorer />);

    const trackGroup = screen.getByRole("group", { name: "Filter by curriculum track" });

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Foundations" }));
    expect(
      screen.getByText("Showing 18 of 45 lessons across 3 classes"),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-course-/)).toHaveLength(3);
    expect(screen.getByTestId("syllabus-course-accounting")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-statistics")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-foundations-of-finance")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-valuation")).not.toBeInTheDocument();

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Valuation & Investing" }));
    expect(
      screen.getByText("Showing 19 of 45 lessons across 3 classes"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-valuation")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-investment-philosophies")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-corporate-life-cycle")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-accounting")).not.toBeInTheDocument();

    fireEvent.click(within(trackGroup).getByRole("button", { name: "All 7 Classes" }));
    expect(
      screen.getByText("Showing 45 of 45 lessons across 7 classes"),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-course-/)).toHaveLength(7);
  });

  it("narrows lessons and courses accurately when filtering by difficulty level", () => {
    render(<CurriculumExplorer />);

    const levelGroup = screen.getByRole("group", { name: "Filter by difficulty level" });

    const expectedAdvancedCourses = COURSE_MODULES.filter((course) =>
      course.units.some((unit) => unit.level === "Advanced"),
    );
    const expectedAdvancedLessons = COURSE_MODULES.reduce(
      (sum, course) => sum + course.units.filter((unit) => unit.level === "Advanced").length,
      0,
    );

    fireEvent.click(within(levelGroup).getByRole("button", { name: "Advanced" }));
    expect(
      screen.getByText(
        `Showing ${expectedAdvancedLessons} of 45 lessons across ${expectedAdvancedCourses.length} classes`,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(expectedAdvancedLessons);

    // INV-401 and CLC-501 (plus CF-201 and VAL-301) contain Advanced lessons; Foundations courses do not.
    expect(screen.getByTestId("syllabus-course-investment-philosophies")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-corporate-life-cycle")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-accounting")).not.toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-statistics")).not.toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-foundations-of-finance")).not.toBeInTheDocument();
  });

  it("filters by WACC and ConceptBreakdownMap search terms, handles zero matches, and restores all 45 lessons with Clear filters", () => {
    render(<CurriculumExplorer />);

    const searchInput = screen.getByRole("searchbox", {
      name: "Search lessons, topics, or widgets",
    });

    // Search for "WACC"
    fireEvent.change(searchInput, { target: { value: "WACC" } });
    expect(
      screen.getByTestId("syllabus-lesson-cf-04-cost-of-debt-and-wacc"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("syllabus-lesson-val-04-fundamental-growth-terminal-value"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("syllabus-lesson-acc-01-financial-statements-overview"),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Showing 4 of 45 lessons across 2 classes/);

    // Search for widget name "ConceptBreakdownMap"
    const expectedConceptMapLessons = COURSE_MODULES.reduce(
      (sum, course) =>
        sum +
        course.units.filter((unit) =>
          unit.steps.some((step) => step.widget === "ConceptBreakdownMap"),
        ).length,
      0,
    );
    fireEvent.change(searchInput, { target: { value: "ConceptBreakdownMap" } });
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(expectedConceptMapLessons);
    expect(screen.getByRole("status")).toHaveTextContent(
      `Showing ${expectedConceptMapLessons} of 45 lessons across 7 classes`,
    );

    // Zero matches displays empty state
    fireEvent.change(searchInput, { target: { value: "nonexistent-quantum-ledger-xyz" } });
    expect(screen.getByText("No lessons match your current filters.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 0 of 45 lessons across 0 classes");

    // Clear filters restores all 45 lessons
    const clearButtons = screen.getAllByRole("button", { name: /Clear filters/i });
    fireEvent.click(clearButtons[0]);
    expect(searchInput).toHaveValue("");
    expect(
      screen.getByText("Showing 45 of 45 lessons across 7 classes"),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(45);
  });

  it("expands a lesson to reveal concept steps, A2UI widget tags, and Mastery Test with valid aria-expanded and aria-controls", () => {
    render(<CurriculumExplorer />);

    const firstLessonCard = screen.getByTestId(
      "syllabus-lesson-acc-01-financial-statements-overview",
    );
    const toggleBtn = within(firstLessonCard).getByRole("button", {
      name: /Inspect 4 steps/i,
    });

    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    const panelId = toggleBtn.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();

    const controlledPanel = document.getElementById(panelId!);
    expect(controlledPanel).toBeInTheDocument();
    expect(controlledPanel).toHaveAttribute("hidden");
    expect(within(firstLessonCard).queryByText("Why Accounting Exists")).not.toBeInTheDocument();

    // Expand steps
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(controlledPanel).not.toHaveAttribute("hidden");
    expect(within(firstLessonCard).getByText("Why Accounting Exists")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("The Three Core Statements")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("Cash vs. Accrual Thinking")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("Reading a Real Filing")).toBeInTheDocument();

    // Assigned A2UI widget links & Mastery Test badge
    const conceptMapLink = within(firstLessonCard).getByRole("link", {
      name: /ConceptBreakdownMap/i,
    });
    expect(conceptMapLink).toHaveAttribute("href", "/widgets");
    expect(
      within(firstLessonCard).getByRole("link", { name: /FinancialStatementBridge/i }),
    ).toHaveAttribute("href", "/widgets");
    expect(within(firstLessonCard).getByText(/Mastery Test \(>= 75%\)/i)).toBeInTheDocument();

    // Direct Launch lesson link
    expect(within(firstLessonCard).getByRole("link", { name: /Launch lesson/i })).toHaveAttribute(
      "href",
      "/learn/accounting?lesson=acc-01-financial-statements-overview",
    );

    // Collapse again
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(controlledPanel).toHaveAttribute("hidden");
    expect(within(firstLessonCard).queryByText("Why Accounting Exists")).not.toBeInTheDocument();
  });

  it("focuses and scrolls to a class when clicked from the 01->07 dependency rail", () => {
    const scrollIntoViewMock = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoViewMock,
    });

    render(<CurriculumExplorer />);

    // Filter down to Foundations first, then click Valuation on the dependency rail
    const trackGroup = screen.getByRole("group", { name: "Filter by curriculum track" });
    fireEvent.click(within(trackGroup).getByRole("button", { name: "Foundations" }));
    expect(screen.queryByTestId("syllabus-course-valuation")).not.toBeInTheDocument();

    const rail = screen.getByRole("list", {
      name: "Course dependency sequence from 01 to 07",
    });
    fireEvent.click(within(rail).getByRole("button", { name: /VAL-301/i }));

    // Clicking a filtered-out rail class resets filters, highlights it, and scrolls to its ref
    const valuationCard = screen.getByTestId("syllabus-course-valuation");
    expect(valuationCard).toHaveAttribute("data-focused", "true");
    expect(scrollIntoViewMock).toHaveBeenCalled();
  });
});

describe("CurriculumPage (/curriculum)", () => {
  it("exports syllabus metadata and renders the static hero band, stats, and explorer", () => {
    expect(curriculumMetadata.title).toBe("Curriculum — 7-Class Finance Syllabus · Diversified");

    render(<CurriculumPage />);

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    const hero = within(screen.getByRole("region", { name: "Curriculum overview" }));
    expect(
      hero.getByRole("heading", { level: 1, name: /Seven classes, in order\./i }),
    ).toBeInTheDocument();
    expect(hero.getByRole("link", { name: /Start Course 1: Accounting/i })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(hero.getByRole("link", { name: /Explore 17 live widgets/i })).toHaveAttribute(
      "href",
      "/widgets",
    );
    expect(hero.getByText("169")).toBeInTheDocument();
  });
});

describe("CurriculumBoard signed-out 401 guard and link helpers", () => {
  it("sends zero /api/rag/api/course/journey or /api/rag/api/corpus/facets requests when AuthProvider is enabled and visitor is signed out", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    mockWorkosAuthState = { user: null, loading: false };

    render(
      <AuthProvider enabled={true}>
        <CurriculumBoard />
      </AuthProvider>,
    );

    // Allow any mount effects to settle.
    await new Promise((resolve) => setTimeout(resolve, 25));

    const calledUrls = fetchSpy.mock.calls.map(([input]) => String(input));
    expect(calledUrls.filter((url) => url.includes("/api/rag/api/course/journey"))).toEqual([]);
    expect(calledUrls.filter((url) => url.includes("/api/rag/api/corpus/facets"))).toEqual([]);
    expect(screen.getByText(/7 classes · 45 lessons · Grounded Damodaran corpus/i)).toBeInTheDocument();
  });

  it("also suppresses /api/rag requests while WorkOS auth is still loading", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    mockWorkosAuthState = { user: null, loading: true };

    render(
      <AuthProvider enabled={true}>
        <CurriculumBoard />
      </AuthProvider>,
    );

    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("syncs journey and corpus facets when AuthProvider is enabled and user is authenticated", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 503 }),
    );

    mockWorkosAuthState = {
      user: {
        id: "user_123",
        email: "learner@example.com",
        firstName: "Ada",
        lastName: null,
      },
      loading: false,
    };

    render(
      <AuthProvider enabled={true}>
        <CurriculumBoard />
      </AuthProvider>,
    );

    await waitFor(() => {
      const urls = fetchSpy.mock.calls.map(([input]) => String(input));
      expect(urls.some((url) => url.includes("/api/rag/api/course/journey"))).toBe(true);
      expect(urls.some((url) => url.includes("/api/rag/api/corpus/facets"))).toBe(true);
    });
  });

  it("syncs seamlessly in offline mode when AuthProvider enabled={false}", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 503 }),
    );

    render(
      <AuthProvider enabled={false}>
        <CurriculumBoard />
      </AuthProvider>,
    );

    await waitFor(() => {
      const urls = fetchSpy.mock.calls.map(([input]) => String(input));
      expect(urls.some((url) => url.includes("/api/rag/api/course/journey"))).toBe(true);
      expect(urls.some((url) => url.includes("/api/rag/api/corpus/facets"))).toBe(true);
    });
  });

  it("exports backward-compatible lessonHref and courseEntryHref helpers", () => {
    const valuation = COURSE_MODULES.find((course) => course.slug === "valuation")!;

    expect(lessonHref("valuation", "val-03-free-cash-flows-reinvestment")).toBe(
      "/learn/valuation?lesson=val-03-free-cash-flows-reinvestment",
    );
    expect(courseEntryHref(valuation, () => false)).toBe(
      "/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers",
    );
    expect(
      courseEntryHref(
        valuation,
        (lessonId) => lessonId === "val-01-intrinsic-value-narrative-numbers",
      ),
    ).toBe("/learn/valuation?lesson=val-02-discount-rates-country-risk");
    expect(courseEntryHref(valuation, () => true)).toBe(
      "/learn/valuation?lesson=val-01-intrinsic-value-narrative-numbers",
    );
  });
});
