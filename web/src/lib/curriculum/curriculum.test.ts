import { ProgressTestAuth, PROGRESS_TEST_USER_ID } from "@/test/progressAuth";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COURSE_MODULES,
  COURSE_TRACKS,
  getAllCourseSlugs,
  getCourseBySlug,
  getNextUnit,
  getTracksWithCourses,
} from "./curriculum";
import {
  progressStorageKey,
  resetProgressMemoryCache,
  useCourseProgress,
} from "./useCourseProgress";

// The seven unified courses of v2 SPEC 5, Course 1 to Course 7.
const EXPECTED_COURSES = [
  ["accounting", "ACC-101"],
  ["statistics", "STAT-102"],
  ["foundations-of-finance", "FIN-103"],
  ["corporate-finance", "CF-201"],
  ["valuation", "VAL-301"],
  ["investment-philosophies", "INV-401"],
  ["corporate-life-cycle", "CLC-501"],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetProgressMemoryCache();
});

describe("curriculum catalog", () => {
  it("lists the 7 courses in order, each after the first requiring the one before it", () => {
    expect(getAllCourseSlugs()).toEqual(EXPECTED_COURSES.map(([slug]) => slug));
    expect(COURSE_MODULES.map((course) => [course.slug, course.code])).toEqual(EXPECTED_COURSES);
    expect(COURSE_MODULES.map((course) => course.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(COURSE_MODULES.map((course) => course.prerequisiteSlug)).toEqual([
      null,
      ...EXPECTED_COURSES.slice(0, -1).map(([slug]) => slug),
    ]);
    expect(COURSE_MODULES.flatMap((course) => course.units)).toHaveLength(47);
    expect(COURSE_TRACKS.map((track) => track.code)).toEqual(["TRK-01", "TRK-02", "TRK-03"]);
  });

  it("gives every lesson 5 to 8 siblings, 3 or 4 steps and its post-class sessions", () => {
    for (const course of COURSE_MODULES) {
      expect(course.units.length).toBeGreaterThanOrEqual(5);
      expect(course.units.length).toBeLessThanOrEqual(8);
      for (const unit of course.units) {
        expect(unit.steps.length).toBeGreaterThanOrEqual(3);
        expect(unit.steps.length).toBeLessThanOrEqual(5);
        expect(unit.examStepId).toBe(`${unit.id}--exam`);
        // The Corporate Life Cycle and Accounting Session 1 have no post-class bank.
        expect(unit.postclassSessions.length > 0).toBe(
          course.slug !== "corporate-life-cycle" && unit.id !== "acc-01-financial-statements-overview",
        );
      }
    }
  });

  it("assigns every course to one of the 3 tracks and populates sequential units", () => {
    const grouped = getTracksWithCourses();
    expect(grouped).toHaveLength(COURSE_TRACKS.length);
    const totalCourses = grouped.reduce((acc, item) => acc + item.courses.length, 0);
    expect(totalCourses).toBe(COURSE_MODULES.length);

    const seenUnitIds = new Set<string>();
    for (const course of COURSE_MODULES) {
      expect(course.units.length).toBeGreaterThanOrEqual(3);
      course.units.forEach((unit, idx) => {
        expect(unit.order).toBe(idx + 1);
        expect(unit.prompt.trim().length).toBeGreaterThan(20);
        expect(seenUnitIds.has(unit.id)).toBe(false);
        seenUnitIds.add(unit.id);
      });
    }
  });

  it("navigates to the next unit within a course and across to the next course", () => {
    const acc = getCourseBySlug("accounting");
    expect(acc).not.toBeNull();
    if (!acc) return;

    const second = getNextUnit("accounting", acc.units[0].id);
    expect(second?.courseSlug).toBe("accounting");
    expect(second?.unit.id).toBe(acc.units[1].id);

    const lastUnit = acc.units[acc.units.length - 1];
    const nextCourse = getNextUnit("accounting", lastUnit.id);
    expect(nextCourse?.courseSlug).toBe("statistics");
  });
});

describe("useCourseProgress", () => {
  it("toggles unit completion, persists to localStorage, and computes course progress", () => {
    const { result } = renderHook(() => useCourseProgress(), { wrapper: ProgressTestAuth });
    expect(result.current.isCompleted("acc-01-financial-statements-overview")).toBe(false);

    act(() => {
      result.current.toggleUnit("acc-01-financial-statements-overview");
      result.current.recordVisit("accounting", "acc-01-financial-statements-overview");
    });

    expect(result.current.isCompleted("acc-01-financial-statements-overview")).toBe(true);
    expect(result.current.courseProgress("accounting")).toEqual({
      completed: 1,
      total: 8,
      percent: 13,
    });
    expect(result.current.lastVisited).toEqual({
      moduleSlug: "accounting",
      unitId: "acc-01-financial-statements-overview",
    });

    const raw = window.localStorage.getItem(progressStorageKey(PROGRESS_TEST_USER_ID));
    expect(raw).toContain("acc-01-financial-statements-overview");

    act(() => {
      result.current.toggleUnit("acc-01-financial-statements-overview");
    });
    expect(result.current.isCompleted("acc-01-financial-statements-overview")).toBe(false);
  });

  it("degrades gracefully when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    const { result } = renderHook(() => useCourseProgress(), { wrapper: ProgressTestAuth });
    expect(() => {
      act(() => {
        result.current.markCompleted("val-01-intrinsic-value-narrative-numbers");
      });
    }).not.toThrow();
    expect(result.current.isCompleted("val-01-intrinsic-value-narrative-numbers")).toBe(true);
  });
});
