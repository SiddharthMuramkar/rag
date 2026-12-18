import { describe, expect, it } from "vitest";
import {
  ACCOUNTING_OVERVIEW_HREF,
  BETA_VALUATOR_HREF,
  COURSE_CATALOG,
  COURSE_STATS,
  COURSE_TRACK_GROUPS,
  CURRICULUM_HREF,
  FIRST_LESSON_HREF,
  FIRST_LESSON_ID,
  HISTORY_HREF,
  HOW_IT_WORKS_HREF,
  JOURNEY_HREF,
  PROGRESS_HREF,
  courseBySlug,
  courseByTrackId,
  courseJourneyHref,
  lessonHref,
  testHref,
  trackDotColor,
  trackGroupOf,
  type TrackGroupId,
} from "./courseCatalog";

describe("COURSE_CATALOG and COURSE_STATS", () => {
  it("contains all 7 NYU Stern courses, 163 guided lessons, and 136 short tests in sequence", () => {
    expect(COURSE_CATALOG).toHaveLength(7);
    expect(COURSE_STATS).toEqual({
      courses: 7,
      lessons: 163,
      tests: 136,
      examQuestions: 681,
    });

    const totalLessons = COURSE_CATALOG.reduce((sum, course) => sum + course.lessonCount, 0);
    const totalTests = COURSE_CATALOG.reduce((sum, course) => sum + course.testCount, 0);
    expect(totalLessons).toBe(163);
    expect(totalTests).toBe(136);

    expect(COURSE_CATALOG.map((course) => course.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(COURSE_CATALOG.map((course) => course.slug)).toEqual([
      "accounting",
      "statistics",
      "foundations-of-finance",
      "corporate-finance",
      "valuation",
      "investment-philosophies",
      "corporate-life-cycle",
    ]);

    for (const course of COURSE_CATALOG) {
      expect(course.lessons).toHaveLength(course.lessonCount);
      expect(course.lessons.filter((lesson) => lesson.hasTest)).toHaveLength(course.testCount);
      expect(course.firstSessionId).toBe(course.lessons[0]?.id);
    }
  });

  it("chains prerequisites linearly across courses 1 through 7 and assigns expected groups and levels", () => {
    expect(COURSE_CATALOG[0]?.prerequisiteTrackId).toBeNull();
    expect(COURSE_CATALOG[0]?.prerequisiteTitle).toBeNull();

    for (let index = 1; index < COURSE_CATALOG.length; index += 1) {
      const prev = COURSE_CATALOG[index - 1]!;
      const curr = COURSE_CATALOG[index]!;
      expect(curr.prerequisiteTrackId).toBe(prev.trackId);
      expect(curr.prerequisiteTitle).toBe(prev.title);
    }

    expect(COURSE_CATALOG.map((c) => c.trackGroupId)).toEqual([
      "foundations",
      "foundations",
      "foundations",
      "corporate-finance",
      "valuation-investing",
      "valuation-investing",
      "valuation-investing",
    ]);
    expect(COURSE_CATALOG.map((c) => c.level)).toEqual([
      "Introductory",
      "Introductory",
      "Introductory",
      "Core",
      "Core",
      "Core",
      "Advanced",
    ]);
  });

  it("exposes stable route constants anchored to the first accounting lesson", () => {
    expect(JOURNEY_HREF).toBe("/learn");
    expect(CURRICULUM_HREF).toBe("/curriculum");
    expect(HOW_IT_WORKS_HREF).toBe("/how-it-works");
    expect(BETA_VALUATOR_HREF).toBe("/learn/beta");
    expect(PROGRESS_HREF).toBe("/progress");
    expect(HISTORY_HREF).toBe("/history");
    expect(FIRST_LESSON_ID).toBe("session.1_00_preview");
    expect(FIRST_LESSON_HREF).toBe("/learn/session.1_00_preview");
    expect(ACCOUNTING_OVERVIEW_HREF).toBe("/learn/session.1_01_financial_statements_overview");
  });
});

describe("course lookup helpers", () => {
  it("looks up courses by trackId via courseByTrackId", () => {
    for (const course of COURSE_CATALOG) {
      expect(courseByTrackId(course.trackId)).toBe(course);
    }
    expect(courseByTrackId("track.99_nonexistent")).toBeUndefined();
  });

  it("looks up courses by slug via courseBySlug with case and whitespace normalization", () => {
    for (const course of COURSE_CATALOG) {
      expect(courseBySlug(course.slug)).toBe(course);
    }
    expect(courseBySlug("  Corporate-Finance  ")?.trackId).toBe("track.4_corporate_finance");
    expect(courseBySlug("VALUATION")?.trackId).toBe("track.5_valuation");
    expect(courseBySlug("")).toBeUndefined();
    expect(courseBySlug("unknown-course")).toBeUndefined();
  });

  it("resolves track groups and dot colors via trackGroupOf and trackDotColor with safe fallback", () => {
    expect(COURSE_TRACK_GROUPS).toHaveLength(3);
    for (const group of COURSE_TRACK_GROUPS) {
      expect(trackGroupOf(group.id)).toEqual(group);
      expect(trackDotColor(group.id)).toBe(group.dotColor);
    }
    const fallback = trackGroupOf("unknown-track" as TrackGroupId);
    expect(fallback).toEqual(COURSE_TRACK_GROUPS[0]);
    expect(trackDotColor("unknown-track" as TrackGroupId)).toBe(COURSE_TRACK_GROUPS[0]!.dotColor);
  });
});

describe("route builder helpers", () => {
  it("builds encoded lesson routes with and without a step id via lessonHref", () => {
    expect(lessonHref("session.1_00_preview")).toBe("/learn/session.1_00_preview");
    expect(lessonHref("session.1_00_preview", "")).toBe("/learn/session.1_00_preview");
    expect(lessonHref("session.1_02_income_statements", "beat.2")).toBe(
      "/learn/session.1_02_income_statements?beat=beat.2",
    );
    expect(lessonHref("session 1/a", "step 1&2")).toBe("/learn/session%201%2Fa?beat=step%201%262");
  });

  it("builds encoded short-test routes via testHref", () => {
    expect(testHref("asmt.1_02")).toBe("/test/asmt.1_02");
    expect(testHref("asmt 1/2")).toBe("/test/asmt%201%2F2");
  });

  it("builds encoded course journey routes via courseJourneyHref", () => {
    expect(courseJourneyHref("valuation")).toBe("/learn?course=valuation");
    expect(courseJourneyHref("corporate-life-cycle")).toBe("/learn?course=corporate-life-cycle");
    expect(courseJourneyHref("corporate finance")).toBe("/learn?course=corporate%20finance");
  });
});
