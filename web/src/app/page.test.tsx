import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "./page";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { COURSE_OUTLINE, COURSE_TOTALS } from "@/generated/courseOutline";
import {
  ATTRIBUTION,
  CLASS_BLURBS,
  COMPARISON,
  COURSE,
  DISCLAIMER,
  HERO,
  HOW_IT_WORKS,
  OUTCOMES,
} from "@/copy/landing";
import { assertNoJargon } from "@/test/assertNoJargon";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const GUEST: DiversifiedAuthState = { enabled: false, loading: false, user: null };
const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

function renderHome() {
  return render(
    <DiversifiedAuthContext.Provider value={GUEST}>
      <HomePage />
    </DiversifiedAuthContext.Provider>,
  );
}

function section(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing section #${id}`);
  return node;
}

describe("HomePage (public landing)", () => {
  it("has no jargon anywhere on the page", () => {
    const { container } = renderHome();
    assertNoJargon(container);
  });

  it("leads with the plain headline and the two calls to action", () => {
    renderHome();
    expect(screen.getByRole("heading", { level: 1, name: HERO.title })).toBeInTheDocument();
    const start = screen.getAllByRole("link", { name: HERO.primaryCta });
    expect(start.length).toBeGreaterThanOrEqual(2);
    for (const link of start) expect(link).toHaveAttribute("href", "/login?returnTo=%2Flearn");
    const preview = screen.getAllByRole("link", { name: HERO.secondaryCta });
    for (const link of preview) expect(link).toHaveAttribute("href", "#course");
    expect(screen.getByTestId("hero-showcase")).toBeInTheDocument();
  });

  it("renders every section with its anchor, in plan order", () => {
    const { container } = renderHome();
    const ids = Array.from(container.querySelectorAll("main section[id]")).map((node) => node.id);
    expect(ids).toEqual([
      "who-for",
      "course",
      "comparison",
      "how-it-works",
      "outcomes",
      "why-finance",
      "faq",
    ]);
  });

  it("lists all seven classes with lesson and short-test counts that add up", () => {
    renderHome();
    const course = section("course");
    const cards = within(course).getAllByTestId("course-class");
    expect(cards).toHaveLength(COURSE_TOTALS.tracks);
    const counts = within(course).getAllByTestId("course-class-counts").map((node) => node.textContent);
    expect(counts).toEqual(COURSE_OUTLINE.map((track) => COURSE.counts(track.lessonCount, track.testCount)));
    const lessons = COURSE_OUTLINE.reduce((sum, track) => sum + track.lessonCount, 0);
    const tests = COURSE_OUTLINE.reduce((sum, track) => sum + track.testCount, 0);
    expect(lessons).toBe(COURSE_TOTALS.lessons);
    expect(tests).toBe(COURSE_TOTALS.tests);
    const listedLessons = course.querySelectorAll("details ol[data-course-content] > li");
    expect(listedLessons).toHaveLength(COURSE_TOTALS.lessons);
    const noTests = COURSE_OUTLINE.find((track) => track.testCount === 0);
    if (noTests) expect(counts).toContain(`${noTests.lessonCount} lessons`);
  });

  it("describes each class in plain words, never the raw course purpose", () => {
    renderHome();
    const text = section("course").textContent ?? "";
    for (const track of COURSE_OUTLINE) {
      expect(text).toContain(CLASS_BLURBS[track.id]);
      if (track.purpose && track.purpose !== CLASS_BLURBS[track.id]) {
        expect(text).not.toContain(track.purpose);
      }
    }
    const outcomes = section("outcomes").textContent ?? "";
    for (const track of COURSE_OUTLINE) expect(outcomes).toContain(OUTCOMES[track.id]);
  });

  it("compares honestly with chatbots and videos", () => {
    renderHome();
    const comparison = section("comparison");
    for (const column of COMPARISON.columns) {
      expect(within(comparison).getByRole("columnheader", { name: column })).toBeInTheDocument();
    }
    expect(within(comparison).getAllByRole("rowheader")).toHaveLength(COMPARISON.rows.length);
    // Our own words only: course text (e.g. "risk free rate") and the picture's numbers are excluded.
    const ours = document.body.cloneNode(true) as HTMLElement;
    ours.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
    const text = (ours.textContent ?? "").toLowerCase();
    expect(text).not.toContain("never hallucinates");
    expect(text).not.toMatch(/\bfree\b/);
    expect(text).not.toMatch(/[$€£]\s?\d/);
  });

  it("explains how a lesson works in five steps", () => {
    renderHome();
    const steps = within(section("how-it-works")).getAllByRole("listitem");
    expect(steps).toHaveLength(HOW_IT_WORKS.steps.length);
    expect(steps).toHaveLength(5);
  });

  it("answers ten common questions", () => {
    renderHome();
    const faq = section("faq");
    expect(within(faq).getAllByTestId("faq-item")).toHaveLength(10);
    expect(faq.querySelectorAll("details > summary")).toHaveLength(10);
  });

  it("ends with the disclaimer, the attribution and links to privacy and terms", () => {
    renderHome();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText(DISCLAIMER)).toBeInTheDocument();
    expect(within(footer).getByText(ATTRIBUTION)).toBeInTheDocument();
    expect(within(footer).getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(within(footer).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });

  it("has no developer links, no mastery stages and does not fetch learner data", () => {
    const { container } = renderHome();
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((href) => href.startsWith("/dev") || href.startsWith("/map"))).toBe(false);
    expect(container.textContent).not.toMatch(/concept map|mastery/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
