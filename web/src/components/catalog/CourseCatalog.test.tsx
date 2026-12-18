import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { CLASS_BLURBS, COURSE, OUTCOMES } from "@/copy/landing";
import { COURSE_OUTLINE, COURSE_TOTALS } from "@/generated/courseOutline";
import { assertNoJargon } from "@/test/assertNoJargon";
import { CourseCatalog } from "./CourseCatalog";

const GUEST: DiversifiedAuthState = { enabled: true, loading: false, user: null };
const SIGNED_IN: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "u1", email: "alex@example.com", firstName: "Alex", lastName: "Learner" },
  signOutAction: async () => {},
};

const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
  window.location.hash = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

function renderCatalog(auth: DiversifiedAuthState = GUEST) {
  return render(
    <DiversifiedAuthContext.Provider value={auth}>
      <CourseCatalog />
    </DiversifiedAuthContext.Provider>,
  );
}

describe("CourseCatalog", () => {
  it("renders all 7 classes with Class 1 expanded by default and Classes 2-7 collapsed", () => {
    const { container } = renderCatalog(GUEST);

    expect(
      screen.getByRole("heading", { level: 1, name: `All ${COURSE_TOTALS.lessons} lessons, in order` }),
    ).toBeInTheDocument();
    expect(screen.getByText(`${COURSE_TOTALS.tracks} classes`)).toBeInTheDocument();
    expect(screen.getByText(`${COURSE_TOTALS.lessons} lessons`)).toBeInTheDocument();
    expect(screen.getByText(`${COURSE_TOTALS.tests} short tests`)).toBeInTheDocument();

    const classSections = screen.getAllByTestId("catalog-class");
    expect(classSections).toHaveLength(COURSE_TOTALS.tracks);

    const firstTrack = COURSE_OUTLINE[0]!;
    const firstToggle = screen.getByRole("button", {
      name: `Hide lessons for Class 1: ${firstTrack.title} — ${COURSE.counts(firstTrack.lessonCount, firstTrack.testCount)}`,
    });
    expect(firstToggle).toHaveAttribute("aria-expanded", "true");
    expect(within(classSections[0]!).getAllByTestId("catalog-lesson-row")).toHaveLength(
      firstTrack.lessonCount,
    );
    for (const lesson of firstTrack.lessons) {
      expect(within(classSections[0]!).getByText(lesson.title)).toBeInTheDocument();
    }

    for (let i = 1; i < COURSE_OUTLINE.length; i++) {
      const track = COURSE_OUTLINE[i]!;
      const toggle = screen.getByRole("button", {
        name: `Show lessons for Class ${i + 1}: ${track.title} — ${COURSE.counts(track.lessonCount, track.testCount)}`,
      });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(within(classSections[i]!).queryAllByTestId("catalog-lesson-row")).toHaveLength(0);
    }

    for (const track of COURSE_OUTLINE) {
      const text = container.textContent ?? "";
      expect(text).toContain(CLASS_BLURBS[track.id]);
      expect(text).toContain(OUTCOMES[track.id]);
    }

    assertNoJargon(container);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("expands all classes to render all 163 lesson rows and 136 short test badges without jargon or leaks", () => {
    const { container } = renderCatalog(GUEST);

    const expandAllBtn = screen.getByRole("button", { name: "Expand all" });
    fireEvent.click(expandAllBtn);

    expect(screen.getByRole("button", { name: "Collapse all" })).toBeInTheDocument();

    const rows = screen.getAllByTestId("catalog-lesson-row");
    expect(rows).toHaveLength(COURSE_TOTALS.lessons);

    const testBadges = screen.getAllByTestId("catalog-lesson-test-badge");
    expect(testBadges).toHaveLength(COURSE_TOTALS.tests);

    const classSections = screen.getAllByTestId("catalog-class");
    COURSE_OUTLINE.forEach((track, idx) => {
      const section = classSections[idx]!;
      expect(within(section).getAllByTestId("catalog-lesson-row")).toHaveLength(track.lessonCount);
      expect(within(section).queryAllByTestId("catalog-lesson-test-badge")).toHaveLength(
        track.testCount,
      );
    });

    assertNoJargon(container);

    const ours = container.cloneNode(true) as HTMLElement;
    ours.querySelectorAll("[data-course-content]").forEach((node) => node.remove());
    const text = (ours.textContent ?? "").toLowerCase();
    expect(text).not.toMatch(/\bfree\b/);
    expect(text).not.toMatch(/[$€£]\s?\d/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("supports unique toggle buttons, bottom Collapse Class N with focus restore, and jump-strip opening", () => {
    renderCatalog(GUEST);

    const toggleButtons = COURSE_OUTLINE.map((track, idx) =>
      screen.getByRole("button", {
        name: new RegExp(
          `^(?:Show|Hide) lessons for Class ${idx + 1}: ${track.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} — `,
        ),
      }),
    );
    const uniqueNames = new Set(toggleButtons.map((btn) => btn.getAttribute("aria-label")));
    expect(uniqueNames.size).toBe(COURSE_OUTLINE.length);

    // Collapse Class 1 via bottom action button and verify focus returns to Class 1 toggle
    const collapseClass1 = screen.getByRole("button", { name: "Collapse Class 1" });
    fireEvent.click(collapseClass1);
    expect(toggleButtons[0]).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(toggleButtons[0]);

    // Toggle Class 2 open then closed via its header toggle
    fireEvent.click(toggleButtons[1]!);
    expect(toggleButtons[1]).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggleButtons[1]!);
    expect(toggleButtons[1]).toHaveAttribute("aria-expanded", "false");

    // Clicking a jump-strip link opens the target class
    const jumpNav = screen.getByRole("navigation", { name: "Jump to class" });
    const class5Jump = within(jumpNav).getByRole("link", { name: /Valuation/i });
    expect(class5Jump).toHaveAttribute("href", "#class-5");
    fireEvent.click(class5Jump);
    expect(toggleButtons[4]).toHaveAttribute("aria-expanded", "true");
    expect(
      within(screen.getAllByTestId("catalog-class")[4]!).getAllByTestId("catalog-lesson-row"),
    ).toHaveLength(COURSE_OUTLINE[4]!.lessonCount);
  });

  it("swaps CTAs cleanly between guest and signed-in states", () => {
    const guestRender = renderCatalog(GUEST);

    const startFrom1Links = screen.getAllByRole("link", { name: "Start from Lesson 1" });
    expect(startFrom1Links.length).toBeGreaterThanOrEqual(2);
    for (const link of startFrom1Links) {
      expect(link).toHaveAttribute("href", "/login?returnTo=%2Flearn");
    }
    expect(screen.getByRole("link", { name: "Start Class 1" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );
    expect(screen.getByRole("link", { name: "Sign in to start Class 1" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );

    // Expanding a later class (Class 5) uses honest start-course copy rather than claiming direct Class 5 entry
    const jumpNav = screen.getByRole("navigation", { name: "Jump to class" });
    fireEvent.click(within(jumpNav).getByRole("link", { name: /Valuation/i }));
    expect(screen.queryByRole("link", { name: "Sign in to start Class 5" })).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in to start the course" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn",
    );
    expect(screen.getByRole("link", { name: "Try the sample lesson" })).toHaveAttribute(
      "href",
      "/#try-a-lesson",
    );
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/");

    guestRender.unmount();

    renderCatalog(SIGNED_IN);
    const continueLinks = screen.getAllByRole("link", { name: "Continue learning" });
    expect(continueLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of continueLinks) {
      expect(link).toHaveAttribute("href", "/learn");
    }
    expect(screen.getByRole("link", { name: "Start Class 1" })).toHaveAttribute("href", "/learn");
    expect(screen.getByRole("link", { name: "Open in your workspace" })).toHaveAttribute(
      "href",
      "/learn",
    );
    expect(screen.queryByRole("link", { name: "Start from Lesson 1" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in to start Class 1" })).toBeNull();
  });
});
