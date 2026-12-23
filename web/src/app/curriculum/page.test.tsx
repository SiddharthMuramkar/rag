import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CurriculumPage, { metadata } from "./page";
import { AllLessons } from "@/components/landing/AllLessons";
import { COURSE_QUESTIONS } from "@/copy/courses";
import { COURSES_PAGE } from "@/copy/landing";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { lessonHref, lessonSlug } from "@/lib/links";
import { LESSON_SLUGS, loadOutline } from "@/lib/lessons";
import { assertNoJargon } from "@/test/assertNoJargon";

const LESSONS = COURSE_CATALOG.flatMap((c) => c.lessons);

describe("the list of every lesson", () => {
  it("shows each course under its question, with its lessons in order", async () => {
    const { container } = render(await CurriculumPage());
    expect(metadata.alternates?.canonical).toBe("/curriculum");
    expect(screen.getByRole("heading", { level: 1, name: "All 163 lessons" })).toBeInTheDocument();
    for (const course of COURSE_CATALOG) {
      const section = screen.getByRole("region", { name: COURSE_QUESTIONS[course.slug] });
      expect(section).toHaveAttribute("id", course.slug);
      expect(section.querySelectorAll(".all-list > li")).toHaveLength(course.lessonCount);
      expect(within(section).getByText(`${course.title}, ${course.lessonCount} lessons`)).toBeInTheDocument();
      expect(within(screen.getByRole("navigation", { name: COURSES_PAGE.jump })).getByRole("link", { name: course.title })).toHaveAttribute("href", `#${course.slug}`);
    }
    assertNoJargon(container);
  });

  it("opens a written lesson to its three step titles, and never links to one that isn't there yet", async () => {
    const outline = await loadOutline();
    const { container } = render(<AllLessons outline={outline} />);
    const open = [...container.querySelectorAll("details")];
    expect(open).toHaveLength(LESSON_SLUGS.length);
    LESSON_SLUGS.forEach((slug, i) => {
      expect([...open[i].querySelectorAll("li")].map((li) => li.textContent)).toEqual(outline[slug].map((s) => s.title));
      expect(open[i].querySelector("a")).toHaveAttribute("href", `/learn/session.${slug}`);
    });
    expect(container.querySelectorAll('a[href^="/learn/session."]')).toHaveLength(LESSON_SLUGS.length);
  });

  it("links every one of the 163 lessons to itself once they are all written", () => {
    const outline = Object.fromEntries(LESSONS.map((l) => [lessonSlug(l.id), [1, 2, 3].map((n) => ({ title: `Step ${n}`, goal: "" }))]));
    const { container } = render(<AllLessons outline={outline} />);
    const links = [...container.querySelectorAll('a[href^="/learn/session."]')];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(LESSONS.map((l) => lessonHref(l.id)));
    expect(new Set(links.map((a) => a.textContent)).size).toBeGreaterThan(150);
  });
});
