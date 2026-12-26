import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { PageHeroBand } from "@/components/landing/PageHeroBand";
import {
  COURSE_CATALOG,
  COURSE_STATS,
  FIRST_LESSON_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
  lessonHref,
} from "@/lib/curriculum/courseCatalog";
import { assertNoJargon } from "@/test/assertNoJargon";
import * as curriculumPageModule from "./page";
import CurriculumPage, { metadata } from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/curriculum",
}));

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const ALL_LESSONS = COURSE_CATALOG.flatMap((course) => course.lessons);

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderCurriculumPage(auth: DiversifiedAuthState = GUEST) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <CurriculumPage />
    </DiversifiedAuthContext.Provider>,
  );
}

describe("CurriculumPage (/curriculum)", () => {
  it("exports canonical SEO metadata with true counts and zero Next.js segment exports", () => {
    expect(metadata.alternates?.canonical).toBe("/curriculum");
    expect(metadata.title).toContain(`${COURSE_STATS.courses} Interactive Finance Courses`);
    expect(metadata.description).toContain(`${COURSE_STATS.lessons} guided lessons`);
    expect(metadata.description).toContain(`${COURSE_STATS.pictures} interactive pictures`);
    expect(metadata.description).toContain(`${COURSE_STATS.tests} short tests`);
    expect(String(metadata.description)).not.toMatch(/\b(136|681)\b/);
    expect("runtime" in curriculumPageModule).toBe(false);
    expect("dynamic" in curriculumPageModule).toBe(false);
  });

  it("renders the Liquid Glass shell, PageHeroBand, glass stats rail with true current numbers, progression guide, and closing band", () => {
    const { container } = renderCurriculumPage();

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("rex-glass-nav", "lg-glass-bar");
    expect(
      within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", {
        name: "Curriculum",
      }),
    ).toHaveAttribute("aria-current", "page");

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveClass("rex-pane-stack");

    const hero = screen.getByRole("region", { name: "Curriculum overview" });
    expect(hero).toHaveClass("rex-pane");
    expect(
      within(hero).getByRole("heading", {
        level: 1,
        name: /Seven courses, in order\..*From reading a balance sheet to valuing a business\./,
      }),
    ).toBeInTheDocument();

    const breadcrumb = within(hero).getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(within(breadcrumb).getByText("Curriculum")).toBeInTheDocument();

    expect(
      within(hero).getByRole("link", { name: "Start Course 1: Accounting" }),
    ).toHaveAttribute("href", FIRST_LESSON_HREF);
    expect(within(hero).getByRole("link", { name: "Open Your Course List" })).toHaveAttribute(
      "href",
      JOURNEY_HREF,
    );
    expect(within(hero).getByRole("link", { name: "See How It Works" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );

    // Unified Liquid Glass stats rail with true current counts.
    const statsRail = hero.querySelector("dl.lg-glass-card");
    expect(statsRail).not.toBeNull();
    expect(statsRail).toHaveTextContent("Courses");
    expect(statsRail).toHaveTextContent(String(COURSE_STATS.courses));
    expect(statsRail).toHaveTextContent("Lessons");
    expect(statsRail).toHaveTextContent(String(COURSE_STATS.lessons));
    expect(statsRail).toHaveTextContent("Short Tests");
    expect(statsRail).toHaveTextContent(String(COURSE_STATS.tests));
    expect(statsRail).toHaveTextContent("Interactive Pictures");
    expect(statsRail).toHaveTextContent(String(COURSE_STATS.pictures));
    expect(statsRail).toHaveTextContent(`${COURSE_STATS.stepsPerLesson} steps each`);
    expect(statsRail).toHaveTextContent(`${COURSE_STATS.questions} questions total`);
    expect(statsRail).toHaveTextContent(`${COURSE_STATS.pictureKinds} kinds`);

    // Dark progression guide + obsidian closing CTA + site footer.
    const guide = screen.getByRole("region", {
      name: "Start gently from Course 1 — or jump ahead anytime.",
    });
    expect(guide).toHaveClass("rex-pane", "scoped-dark");

    const closing = screen.getByRole("region", {
      name: /Start at Course 1\..*Build lasting financial fluency\./,
    });
    expect(closing).toHaveClass("rex-pane", "scoped-obsidian");
    expect(closing).toHaveTextContent(`${COURSE_STATS.professorQuestions}`);

    expect(screen.getByRole("contentinfo")).toBeInTheDocument();

    // Never leaks stale counts, retired Studio copy, /dev or /map links, or price claims.
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\b(136|681)\b/);
    expect(text).not.toMatch(/\bStudio\b/);
    expect(text).not.toMatch(/\b(streaks?|badges?|leaderboards?|countdown)\b/i);
    expect(container.querySelector('a[href^="/dev"]')).toBeNull();
    expect(container.querySelector('a[href="/map"], a[href^="/map/"]')).toBeNull();

    const chromeOnly = container.cloneNode(true) as HTMLElement;
    chromeOnly.querySelectorAll("[data-course-content], script, style").forEach((el) => el.remove());
    expect(chromeOnly.textContent ?? "").not.toMatch(/\bfree\b|pricing|subscri|per month|\/mo\b/i);

    assertNoJargon(container);
  });

  it("renders all 7 courses and all 163 lessons with real lesson links", () => {
    const { container } = renderCurriculumPage();

    expect(COURSE_CATALOG).toHaveLength(7);
    expect(ALL_LESSONS).toHaveLength(163);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Showing 163 of 163 lessons across 7 courses",
    );

    for (const course of COURSE_CATALOG) {
      const card = screen.getByTestId(`syllabus-course-${course.slug}`);
      expect(card).toHaveAttribute("id", course.slug);
      expect(within(card).getByRole("heading", { level: 3, name: course.title })).toBeInTheDocument();
      expect(
        within(card).getByText(`${course.lessonCount} lessons · ${course.testCount} short tests`),
      ).toBeInTheDocument();
    }

    const lessonRows = container.querySelectorAll('[data-testid^="syllabus-lesson-"]');
    expect(lessonRows).toHaveLength(163);

    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));

    for (const lesson of ALL_LESSONS) {
      const row = screen.getByTestId(`syllabus-lesson-${lesson.id}`);
      const link = within(row).getByRole("link", { name: "Start lesson" });
      expect(link).toHaveAttribute("href", lessonHref(lesson.id));
    }

    assertNoJargon(container);
  });
});

describe("PageHeroBand", () => {
  it("renders the hairline stats variant, breadcrumb, eyebrow link, and primary/secondary actions without jargon", () => {
    const { container } = render(
      <PageHeroBand
        crumb="How It Works"
        eyebrow="Interactive walkthrough"
        eyebrowHref={HOW_IT_WORKS_HREF}
        title="Your clinic made a profit."
        titleAccent="Where did the cash go?"
        lead="Start with one unpaid invoice and see what moves."
        primaryAction={{
          label: "Start Course 1: Accounting",
          href: FIRST_LESSON_HREF,
          showBars: true,
        }}
        secondaryAction={{
          label: "Browse All 7 Courses",
          href: "/curriculum",
        }}
        stats={[
          { label: "Courses", value: "7", detail: "In guided order" },
          { label: "Lessons", value: "163", detail: "3 steps each" },
        ]}
      />,
    );

    const section = screen.getByRole("region", { name: "How It Works overview" });
    expect(section).toHaveClass("rex-pane");
    expect(within(section).getByRole("link", { name: "Interactive walkthrough" })).toHaveAttribute(
      "href",
      HOW_IT_WORKS_HREF,
    );
    expect(section.querySelector("dl.lg-glass-card")).toBeNull();
    expect(section.querySelector("dl")).toHaveTextContent("163");
    assertNoJargon(container);
  });
});
