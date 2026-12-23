import { describe, expect, it } from "vitest";
import { COURSE_CATALOG, COURSE_STATS, courseBySlug } from "./courseCatalog";

describe("the course list", () => {
  it("has all seven courses in order, with every lesson counted", () => {
    expect(COURSE_CATALOG.map((c) => c.slug)).toEqual(["accounting", "statistics", "foundations-of-finance", "corporate-finance", "valuation", "investment-philosophies", "corporate-life-cycle"]);
    expect(COURSE_STATS).toEqual({ courses: 7, lessons: 163, tests: 163 });
    for (const course of COURSE_CATALOG) expect(course.lessons).toHaveLength(course.lessonCount);
    expect(COURSE_CATALOG.reduce((sum, c) => sum + c.lessonCount, 0)).toBe(COURSE_STATS.lessons);
  });

  it("finds a course by its name in an address, however it was typed", () => {
    for (const course of COURSE_CATALOG) expect(courseBySlug(course.slug)).toBe(course);
    expect(courseBySlug("  Corporate-Finance ")?.trackId).toBe("track.4_corporate_finance");
    expect(courseBySlug("cooking")).toBeUndefined();
  });
});
