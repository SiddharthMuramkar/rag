import { describe, expect, it } from "vitest";
import { CHROME_TIERS, findJargon } from "@/copy/jargon";
import * as catalogModule from "./courseCatalog";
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
  NOTEBOOK_DONE_HREF,
  NOTEBOOK_HREF,
  NOTEBOOK_REVIEW_HREF,
  VALUE_HREF,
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
  it("contains all 7 courses, 163 lessons of 3 steps, 489 pictures, and 163 short tests in sequence", () => {
    expect(COURSE_CATALOG).toHaveLength(7);
    expect(COURSE_STATS).toEqual({
      courses: 7,
      lessons: 163,
      tests: 163,
      stepsPerLesson: 3,
      pictures: 489,
      pictureKinds: 16,
      questions: 815,
      professorQuestions: 271,
    });

    const totalLessons = COURSE_CATALOG.reduce((sum, course) => sum + course.lessonCount, 0);
    const totalTests = COURSE_CATALOG.reduce((sum, course) => sum + course.testCount, 0);
    expect(totalLessons).toBe(COURSE_STATS.lessons);
    expect(totalTests).toBe(COURSE_STATS.tests);
    expect(COURSE_STATS.lessons * COURSE_STATS.stepsPerLesson).toBe(COURSE_STATS.pictures);
    expect(COURSE_STATS.tests * 5).toBe(COURSE_STATS.questions);

    expect(COURSE_CATALOG.map((course) => course.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(COURSE_CATALOG.map((course) => course.courseNumber)).toEqual([1, 2, 3, 4, 5, 6, 7]);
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
      expect(course.testCount).toBe(course.lessonCount);
      expect(course.shortName).toBe(course.shortTitle);
      expect(course.firstSessionId).toBe(course.lessons[0]?.id);
      expect(course.estimatedHours).toBeGreaterThan(0);
      expect(course.purpose.trim().length).toBeGreaterThan(0);
      expect(course.description.trim().length).toBeGreaterThan(0);
      expect(course.tagline.trim().length).toBeGreaterThan(0);
      expect(course.outcome.trim().length).toBeGreaterThan(0);
      expect(course.outcomes.length).toBeGreaterThan(0);
      expect(course.keyTopics.length).toBeGreaterThan(0);
      expect(course.interactiveTools.length).toBeGreaterThan(0);
    }
  });

  it("chains prerequisites linearly across courses 1 through 7 and assigns expected groups and levels", () => {
    expect(COURSE_CATALOG[0]?.prerequisiteTrackId).toBeNull();
    expect(COURSE_CATALOG[0]?.prerequisiteTitle).toBeNull();
    expect(COURSE_CATALOG[0]?.prerequisites).toEqual([]);

    for (let index = 1; index < COURSE_CATALOG.length; index += 1) {
      const prev = COURSE_CATALOG[index - 1]!;
      const curr = COURSE_CATALOG[index]!;
      expect(curr.prerequisiteTrackId).toBe(prev.trackId);
      expect(curr.prerequisiteTitle).toBe(prev.title);
      expect(curr.prerequisites).toEqual([prev.title]);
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

  it("exposes stable route constants without MAP_HREF or PROGRESS_HREF and points valuator links at /value", () => {
    expect(JOURNEY_HREF).toBe("/learn");
    expect(CURRICULUM_HREF).toBe("/curriculum");
    expect(HOW_IT_WORKS_HREF).toBe("/how-it-works");
    expect(VALUE_HREF).toBe("/value");
    expect(BETA_VALUATOR_HREF).toBe("/value");
    expect(NOTEBOOK_HREF).toBe("/notebook");
    expect(NOTEBOOK_REVIEW_HREF).toBe("/notebook?tab=review");
    expect(NOTEBOOK_DONE_HREF).toBe("/notebook?tab=review&section=done");
    expect(HISTORY_HREF).toBe("/history");
    expect(FIRST_LESSON_ID).toBe("session.1_00_preview");
    expect(FIRST_LESSON_HREF).toBe("/learn/session.1_00_preview");
    expect(ACCOUNTING_OVERVIEW_HREF).toBe("/learn/session.1_01_financial_statements_overview");
    expect("MAP_HREF" in catalogModule).toBe(false);
    expect("PROGRESS_HREF" in catalogModule).toBe(false);
  });

  it("keeps catalog presentation copy free of banned jargon, Concept Map, and capitalized Studio", () => {
    for (const group of COURSE_TRACK_GROUPS) {
      for (const text of [group.label, group.description]) {
        expect(findJargon(text, CHROME_TIERS), text).toEqual([]);
        expect(text).not.toMatch(/\bStudio\b/);
        expect(text).not.toMatch(/concept map/i);
      }
    }
    for (const course of COURSE_CATALOG) {
      const fields = [
        course.title,
        course.shortTitle,
        course.shortName,
        course.description,
        course.tagline,
        course.outcome,
        ...course.outcomes,
        ...course.keyTopics,
        ...course.interactiveTools,
      ];
      for (const text of fields) {
        expect(findJargon(text, CHROME_TIERS), `${course.slug}: ${text}`).toEqual([]);
        expect(text).not.toMatch(/\bStudio\b/);
        expect(text).not.toMatch(/concept map/i);
      }
    }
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
    expect(courseBySlug("cooking")).toBeUndefined();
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
  it("builds encoded lesson routes with optional ?step= query parameter via lessonHref", () => {
    expect(lessonHref("session.1_00_preview")).toBe("/learn/session.1_00_preview");
    expect(lessonHref("session.1_00_preview", "")).toBe("/learn/session.1_00_preview");
    expect(lessonHref("session.1_02_income_statements", 1)).toBe(
      "/learn/session.1_02_income_statements?step=1",
    );
    expect(lessonHref("session.1_02_income_statements", 2)).toBe(
      "/learn/session.1_02_income_statements?step=2",
    );
    expect(lessonHref("session.1_02_income_statements", "3")).toBe(
      "/learn/session.1_02_income_statements?step=3",
    );
    expect(lessonHref("session 1/a", "step 1&2")).toBe("/learn/session%201%2Fa?step=step%201%262");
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
