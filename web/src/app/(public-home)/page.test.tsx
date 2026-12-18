import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage, { metadata } from "./page";
import robots from "../robots";
import sitemap from "../sitemap";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import {
  ATTRIBUTION,
  CLASS_BLURBS,
  COURSE,
  DISCLAIMER,
  HERO,
  HOW_IT_WORKS,
  OUTCOMES,
  TRY_LESSON,
} from "@/copy/landing";
import { COURSE_OUTLINE, COURSE_TOTALS } from "@/generated/courseOutline";
import { assertNoJargon } from "@/test/assertNoJargon";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "user_test", email: "learner@example.com", firstName: "Alex", lastName: "Learner" },
};

const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

function renderHome(auth: DiversifiedAuthState = GUEST) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <HomePage />
    </DiversifiedAuthContext.Provider>,
  );
}

function section(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing section #${id}`);
  return node;
}

function ownTextWithoutCourseContent(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-course-content], script, style").forEach((node) => node.remove());
  return clone.textContent ?? "";
}

describe("HomePage (public storefront)", () => {
  it("has zero jargon, zero pricing or 'free' leaks, and zero developer links", () => {
    const { container } = renderHome();
    assertNoJargon(container);

    const ownText = ownTextWithoutCourseContent(container);
    expect(ownText.toLowerCase()).not.toContain("never hallucinates");
    expect(ownText).not.toMatch(/\bfree\b/i);
    expect(ownText).not.toMatch(/[$€£]\s?\d/);
    expect(ownText).not.toMatch(/concept map|mastery/i);

    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((href) => href.startsWith("/dev") || href.startsWith("/map"))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("leads with the editorial headline, grounded scope stats, and signed-out CTAs", () => {
    renderHome(GUEST);

    expect(screen.getByRole("heading", { level: 1, name: HERO.title })).toBeInTheDocument();
    const heroScope = screen.getByTestId("hero-scope");
    expect(heroScope).toHaveTextContent(HERO.scope(COURSE_TOTALS));
    for (const part of HERO.scopeParts(COURSE_TOTALS)) {
      expect(within(heroScope).getByText(part)).toHaveClass("whitespace-nowrap");
    }

    const startLinks = screen.getAllByRole("link", { name: HERO.primaryCta });
    expect(startLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of startLinks) {
      expect(link).toHaveAttribute("href", "/login?returnTo=%2Flearn");
    }

    const tryLink = screen.getByRole("link", { name: HERO.secondaryCta });
    expect(tryLink).toHaveAttribute("href", "#try-a-lesson");

    const browseLinks = screen.getAllByRole("link", {
      name: HERO.browseCta(COURSE_TOTALS.lessons),
    });
    expect(browseLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of browseLinks) {
      expect(link).toHaveAttribute("href", "/lessons");
    }
  });

  it("adapts CTAs for signed-in visitors without fetching learner data", () => {
    const { container } = renderHome(SIGNED_IN);
    assertNoJargon(container);

    const continueLinks = screen.getAllByRole("link", { name: HERO.continueCta });
    expect(continueLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of continueLinks) {
      expect(link).toHaveAttribute("href", "/learn");
    }
    expect(screen.queryByRole("link", { name: HERO.primaryCta })).toBeNull();
    expect(screen.getByRole("link", { name: HERO.secondaryCta })).toHaveAttribute(
      "href",
      "#try-a-lesson",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders the crisp 5-section editorial flow in order inside data-public-surface", () => {
    const { container } = renderHome();
    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("data-public-surface", "");

    const ids = Array.from(container.querySelectorAll("main section[id]")).map((node) => node.id);
    expect(ids).toEqual(["try-a-lesson", "how-it-works", "course", "faq"]);

    const sampleSection = section("try-a-lesson");
    expect(
      within(sampleSection).getByRole("heading", { level: 2, name: TRY_LESSON.heading }),
    ).toBeInTheDocument();
    expect(within(sampleSection).getAllByText("Interactive sample")).toHaveLength(1);
    expect(within(sampleSection).getByTestId("interactive-sample")).toBeInTheDocument();
    expect(container.querySelector(".scoped-obsidian")).toBeNull();
    expect(container.querySelector(".rex-pane")).toBeNull();
  });

  it("explains how a lesson works in 4 concrete steps plus 3 trust guarantees", () => {
    renderHome();
    const how = section("how-it-works");
    const steps = within(how).getAllByTestId("how-it-works-step");
    expect(steps).toHaveLength(4);
    for (const step of HOW_IT_WORKS.steps) {
      expect(within(how).getByRole("heading", { level: 3, name: step.title })).toBeInTheDocument();
    }
    for (const point of HOW_IT_WORKS.trust) {
      expect(within(how).getByText(point)).toBeInTheDocument();
    }
  });

  it("renders the 7-class roadmap with plain blurbs, outcomes, exact counts, and /lessons links", () => {
    renderHome();
    const course = section("course");

    const exploreLink = within(course).getByRole("link", {
      name: COURSE.exploreAll(COURSE_TOTALS.lessons),
    });
    expect(exploreLink).toHaveAttribute("href", "/lessons");

    const cards = within(course).getAllByTestId("course-class");
    expect(cards).toHaveLength(COURSE_TOTALS.tracks);

    const counts = within(course)
      .getAllByTestId("course-class-counts")
      .map((node) => node.textContent);
    expect(counts).toEqual(
      COURSE_OUTLINE.map((track) => COURSE.counts(track.lessonCount, track.testCount)),
    );

    const lessonsSum = COURSE_OUTLINE.reduce((sum, track) => sum + track.lessonCount, 0);
    const testsSum = COURSE_OUTLINE.reduce((sum, track) => sum + track.testCount, 0);
    expect(lessonsSum).toBe(COURSE_TOTALS.lessons);
    expect(testsSum).toBe(COURSE_TOTALS.tests);

    const courseText = course.textContent ?? "";
    COURSE_OUTLINE.forEach((track, index) => {
      expect(courseText).toContain(CLASS_BLURBS[track.id]);
      expect(courseText).toContain(OUTCOMES[track.id]);
      if (track.purpose && track.purpose !== CLASS_BLURBS[track.id]) {
        expect(courseText).not.toContain(track.purpose);
      }
      const classHeading = cards[index]?.querySelector("h3[data-course-content]");
      expect(classHeading).not.toBeNull();
      const classLink = within(cards[index]!).getByRole("link", {
        name: COURSE.viewClass(track.lessonCount),
      });
      expect(classLink).toHaveAttribute("href", `/lessons#class-${index + 1}`);
    });
  });

  it("answers 8 truthful common questions without stale pricing claims", () => {
    renderHome();
    const faq = section("faq");
    expect(within(faq).getAllByTestId("faq-item")).toHaveLength(8);
    expect(faq.querySelectorAll("details > summary")).toHaveLength(8);
    expect(faq.textContent).not.toMatch(/what am i paying for/i);
    expect(faq.textContent).toMatch(/how do i get access right now/i);
    expect(faq.textContent).toMatch(/online checkout is not open yet/i);
  });

  it("ends with editorial footer links, disclaimer, and curriculum attribution", () => {
    renderHome();
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText(DISCLAIMER)).toBeInTheDocument();
    expect(within(footer).getByText(ATTRIBUTION)).toBeInTheDocument();
    expect(within(footer).getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(within(footer).getByRole("link", { name: "Lessons" })).toHaveAttribute(
      "href",
      "/lessons",
    );
    expect(within(footer).getByRole("link", { name: "How it works" })).toHaveAttribute(
      "href",
      "/#how-it-works",
    );
    expect(within(footer).getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(within(footer).getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });

  it("exports canonical metadata, Course JSON-LD without offers, robots, and sitemap", () => {
    expect(metadata.alternates?.canonical).toBe("/");
    expect(metadata.robots).toEqual({ index: true, follow: true });

    const { container } = renderHome();
    const ldScript = container.querySelector('script[type="application/ld+json"]');
    expect(ldScript).not.toBeNull();
    const parsed = JSON.parse(ldScript!.textContent ?? "{}");
    expect(parsed["@type"]).toBe("Course");
    expect(parsed.offers).toBeUndefined();
    expect(parsed.price).toBeUndefined();
    expect(parsed.description).toContain(`${COURSE_TOTALS.tracks} classes`);
    expect(parsed.description).toContain(`${COURSE_TOTALS.lessons} lessons`);
    expect(parsed.description).toContain(`${COURSE_TOTALS.tests} short tests`);
    expect(parsed.syllabusSections).toHaveLength(COURSE_OUTLINE.length);

    const robotsConfig = robots();
    expect(robotsConfig.sitemap).toBe("https://shipped-it.dev/sitemap.xml");
    const rule = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
    expect(rule?.allow).toEqual(["/", "/lessons", "/privacy", "/terms"]);
    expect(rule?.disallow).toEqual(
      expect.arrayContaining([
        "/learn",
        "/progress",
        "/history",
        "/test",
        "/login",
        "/sign-in",
        "/sign-up",
        "/map",
        "/dev",
        "/api/",
        "/auth/",
      ]),
    );

    const entries = sitemap();
    expect(entries.map((entry) => entry.url)).toEqual([
      "https://shipped-it.dev/",
      "https://shipped-it.dev/lessons",
      "https://shipped-it.dev/privacy",
      "https://shipped-it.dev/terms",
    ]);
  });
});
