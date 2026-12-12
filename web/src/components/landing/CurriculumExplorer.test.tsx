import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CurriculumPage, { metadata as curriculumMetadata } from "@/app/curriculum/page";
import { courseEntryHref, lessonHref } from "@/lib/course/routes";
import { COURSE_MODULES, getTotalUnitCount } from "@/lib/curriculum/curriculum";
import { CurriculumExplorer } from "./CurriculumExplorer";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CurriculumExplorer", () => {
  it("renders all 7 plain-English courses, 45 lessons, 169 guided topics, and the Course 1 to 7 jump rail with zero jargon", () => {
    const { container } = render(<CurriculumExplorer />);

    const totalLessons = getTotalUnitCount();
    const totalSteps = COURSE_MODULES.reduce(
      (sum, course) =>
        sum + course.units.reduce((unitSum, unit) => unitSum + unit.steps.length, 0),
      0,
    );

    expect(totalLessons).toBe(45);
    expect(totalSteps).toBe(169);

    expect(
      screen.getByText("Showing 45 of 45 lessons across 7 courses"),
    ).toBeInTheDocument();

    // Course 1 -> 7 sequence stepper renders every course in canonical order with plain labels
    const rail = screen.getByRole("list", {
      name: "Course sequence from Course 1 to Course 7",
    });
    const railButtons = within(rail).getAllByRole("button");
    expect(railButtons).toHaveLength(7);
    for (const [index, course] of COURSE_MODULES.entries()) {
      expect(railButtons[index]).toHaveTextContent(`Course ${index + 1}`);
      expect(railButtons[index]).toHaveTextContent(course.title);
      expect(railButtons[index]).toHaveTextContent(`${course.units.length} lessons`);
    }

    // All 7 course cards and 45 lesson rows render in the syllabus section.
    // Course 1 starts expanded; Courses 2–7 start collapsed by default with read-only progress CTAs.
    const courseCards = screen.getAllByTestId(/^syllabus-course-/);
    expect(courseCards).toHaveLength(7);
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(45);

    for (const [index, course] of COURSE_MODULES.entries()) {
      const card = screen.getByTestId(`syllabus-course-${course.slug}`);
      expect(within(card).getByText(String(course.order).padStart(2, "0"))).toBeInTheDocument();
      expect(within(card).getByRole("heading", { level: 3, name: course.title })).toBeInTheDocument();
      if (index === 0) {
        expect(within(card).getByRole("link", { name: /Start course/i })).toHaveAttribute(
          "href",
          courseEntryHref(course, () => false),
        );
        expect(within(card).getByRole("button", { name: /Hide lessons/i })).toHaveAttribute(
          "aria-expanded",
          "true",
        );
      } else {
        expect(
          within(card).getByRole("button", { name: new RegExp(`Preview ${course.units.length} lessons`, "i") }),
        ).toHaveAttribute("aria-expanded", "false");
      }
    }

    // Expanding a collapsed course flips aria-expanded and clears inert cleanly
    const statsCard = screen.getByTestId("syllabus-course-statistics");
    const statsPanel = document.getElementById("syllabus-panel-statistics");
    expect(statsPanel).toHaveAttribute("inert");
    const previewStatsBtn = within(statsCard).getByRole("button", { name: /Preview 6 lessons/i });
    fireEvent.click(previewStatsBtn);
    expect(within(statsCard).getByRole("button", { name: /Hide lessons/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(statsPanel).not.toHaveAttribute("inert");

    // Search input prevents iOS auto-zoom (>= 16px on coarse pointers)
    const searchInput = screen.getByRole("searchbox", {
      name: "Search courses and lesson topics",
    });
    expect(searchInput.className).toContain("text-[16px]");
    expect(searchInput).toHaveAttribute("enterKeyHint", "search");

    // Zero institutional course codes, zero /widgets links, zero engineering jargon
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\b(?:ACC-101|STAT-101|FIN-101|CF-201|VAL-301|INV-401|CLC-501)\b/);
    expect(text).not.toMatch(/ConceptBreakdownMap|FinancialStatementBridge|WorkOS|Neon Postgres|10,503/);
    const links = container.querySelectorAll<HTMLAnchorElement>("a[href]");
    for (const link of links) {
      expect(link.getAttribute("href")).not.toBe("/widgets");
    }
  });

  it("narrows courses accurately when filtering by curriculum track", () => {
    render(<CurriculumExplorer />);

    const trackGroup = screen.getByRole("group", { name: "Filter by curriculum track" });

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Foundations" }));
    expect(
      screen.getByText("Showing 18 of 45 lessons across 3 courses"),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-course-/)).toHaveLength(3);
    expect(screen.getByTestId("syllabus-course-accounting")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-statistics")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-foundations-of-finance")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-valuation")).not.toBeInTheDocument();

    fireEvent.click(within(trackGroup).getByRole("button", { name: "Valuation & Investing" }));
    expect(
      screen.getByText("Showing 19 of 45 lessons across 3 courses"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-valuation")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-investment-philosophies")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-corporate-life-cycle")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-accounting")).not.toBeInTheDocument();

    fireEvent.click(within(trackGroup).getByRole("button", { name: "All 7 Courses" }));
    expect(
      screen.getByText("Showing 45 of 45 lessons across 7 courses"),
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
        `Showing ${expectedAdvancedLessons} of 45 lessons across ${expectedAdvancedCourses.length} courses`,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(expectedAdvancedLessons);

    expect(screen.getByTestId("syllabus-course-investment-philosophies")).toBeInTheDocument();
    expect(screen.getByTestId("syllabus-course-corporate-life-cycle")).toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-accounting")).not.toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-statistics")).not.toBeInTheDocument();
    expect(screen.queryByTestId("syllabus-course-foundations-of-finance")).not.toBeInTheDocument();
  });

  it("filters by everyday finance search terms, handles zero matches with plain suggestions, and restores all 45 lessons", () => {
    render(<CurriculumExplorer />);

    const searchInput = screen.getByRole("searchbox", {
      name: "Search courses and lesson topics",
    });

    // Search for "cash flow"
    fireEvent.change(searchInput, { target: { value: "cash flow" } });
    expect(screen.getAllByTestId(/^syllabus-lesson-/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Clear search" })).toBeInTheDocument();

    // Search for "WACC" matches corporate-finance + valuation lessons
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

    // Zero matches displays empty state with everyday topic suggestions (zero raw widget names)
    fireEvent.change(searchInput, { target: { value: "nonexistent-quantum-ledger-xyz" } });
    expect(screen.getByText("No lessons match your current filters.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 0 of 45 lessons across 0 courses",
    );
    expect(screen.getByRole("button", { name: "Balance sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compounding" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ConceptBreakdownMap" })).not.toBeInTheDocument();

    // Clicking a suggested query populates search and reveals matching lessons
    fireEvent.click(screen.getByRole("button", { name: "Balance sheet" }));
    expect(searchInput).toHaveValue("Balance sheet");
    expect(screen.getAllByTestId(/^syllabus-lesson-/).length).toBeGreaterThan(0);

    // Clear filters restores all 45 lessons
    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    expect(searchInput).toHaveValue("");
    expect(
      screen.getByText("Showing 45 of 45 lessons across 7 courses"),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^syllabus-lesson-/)).toHaveLength(45);
  });

  it("expands a lesson to reveal topics, plain activity tags, and Lesson Mastery Check with valid aria attributes", () => {
    render(<CurriculumExplorer />);

    const firstLessonCard = screen.getByTestId(
      "syllabus-lesson-acc-01-financial-statements-overview",
    );
    const toggleBtn = within(firstLessonCard).getByRole("button", {
      name: /Preview 4 topics/i,
    });

    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    const panelId = toggleBtn.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();

    const controlledPanel = document.getElementById(panelId!);
    expect(controlledPanel).toBeInTheDocument();
    expect(controlledPanel).toHaveAttribute("hidden");
    expect(within(firstLessonCard).queryByText("Why Accounting Exists")).not.toBeInTheDocument();

    // Expand topics
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    expect(controlledPanel).not.toHaveAttribute("hidden");
    expect(within(firstLessonCard).getByText("Why Accounting Exists")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("The Three Core Statements")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("Cash vs. Accrual Thinking")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("Reading a Real Filing")).toBeInTheDocument();

    // Plain non-linked activity pills & Mastery Check
    expect(within(firstLessonCard).getAllByText("Visual Guide").length).toBeGreaterThanOrEqual(1);
    expect(within(firstLessonCard).getByText("Lesson Mastery Check")).toBeInTheDocument();
    expect(within(firstLessonCard).getByText("75%+ unlocks next lesson")).toBeInTheDocument();
    expect(
      within(firstLessonCard).queryByRole("link", { name: /ConceptBreakdownMap/i }),
    ).not.toBeInTheDocument();

    // Direct Start lesson link
    expect(within(firstLessonCard).getByRole("link", { name: /Start lesson/i })).toHaveAttribute(
      "href",
      "/learn/accounting?lesson=acc-01-financial-statements-overview",
    );

    // Collapse again
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(controlledPanel).toHaveAttribute("hidden");
    expect(within(firstLessonCard).queryByText("Why Accounting Exists")).not.toBeInTheDocument();
  });

  it("focuses, clears active filters, and scrolls to a course when clicked from the Course 1 to 7 rail", () => {
    const scrollIntoViewMock = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoViewMock,
    });

    render(<CurriculumExplorer />);

    // Filter down to Foundations first, then click Valuation on the jump rail
    const trackGroup = screen.getByRole("group", { name: "Filter by curriculum track" });
    fireEvent.click(within(trackGroup).getByRole("button", { name: "Foundations" }));
    expect(screen.queryByTestId("syllabus-course-valuation")).not.toBeInTheDocument();

    const rail = screen.getByRole("list", {
      name: "Course sequence from Course 1 to Course 7",
    });
    fireEvent.click(within(rail).getByRole("button", { name: /Course 5.*Valuation/i }));

    // Clicking a filtered-out rail course resets filters, highlights it, and scrolls to its ref
    const valuationCard = screen.getByTestId("syllabus-course-valuation");
    expect(valuationCard).toHaveAttribute("data-focused", "true");
    expect(scrollIntoViewMock).toHaveBeenCalled();
  });
});

describe("CurriculumPage (/curriculum)", () => {
  it("exports plain-English metadata and renders the hero band, stats, and explorer", () => {
    expect(curriculumMetadata.title).toBe("Curriculum — 7 Interactive Finance Courses · Diversified");

    render(<CurriculumPage />);

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    const hero = within(screen.getByRole("region", { name: "Curriculum overview" }));
    expect(
      hero.getByRole("heading", { level: 1, name: /Seven courses, in order\./i }),
    ).toBeInTheDocument();
    expect(hero.getByRole("link", { name: /Start Course 1: Accounting/i })).toHaveAttribute(
      "href",
      "/learn/accounting",
    );
    expect(hero.getByRole("link", { name: /How It Works/i })).toHaveAttribute(
      "href",
      "/how-it-works",
    );
    expect(hero.getByText("45")).toBeInTheDocument();
  });
});

describe("course route link helpers", () => {
  it("builds canonical lessonHref and courseEntryHref paths", () => {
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
