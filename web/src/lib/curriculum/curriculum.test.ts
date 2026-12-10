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
  PROGRESS_STORAGE_KEY,
  resetProgressMemoryCache,
  useCourseProgress,
} from "./useCourseProgress";

const EXPECTED_CANONICAL_SLUGS = [
  "accounting",
  "statistics",
  "foundations-of-finance",
  "corporate-finance-online",
  "valuation-online",
  "investment-philosophies",
  "corporate-life-cycle",
  "corporate-finance-mba-2025",
  "corporate-finance-ug-2016",
  "valuation-mba-2025",
  "valuation-ug-2025",
  "corporate-finance-exec-2016",
  "standalone-videos",
];

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetProgressMemoryCache();
});

describe("curriculum catalog", () => {
  it("covers all 13 canonical backend MODULE_MAP slugs with no extras or duplicates", () => {
    const slugs = getAllCourseSlugs();
    expect(slugs).toHaveLength(13);
    expect(new Set(slugs)).toEqual(new Set(EXPECTED_CANONICAL_SLUGS));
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
    const { result } = renderHook(() => useCourseProgress());
    expect(result.current.isCompleted("accounting-01-balance-sheet-views")).toBe(false);

    act(() => {
      result.current.toggleUnit("accounting-01-balance-sheet-views");
      result.current.recordVisit("accounting", "accounting-01-balance-sheet-views");
    });

    expect(result.current.isCompleted("accounting-01-balance-sheet-views")).toBe(true);
    expect(result.current.courseProgress("accounting")).toEqual({
      completed: 1,
      total: 4,
      percent: 25,
    });
    expect(result.current.lastVisited).toEqual({
      moduleSlug: "accounting",
      unitId: "accounting-01-balance-sheet-views",
    });

    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    expect(raw).toContain("accounting-01-balance-sheet-views");

    act(() => {
      result.current.toggleUnit("accounting-01-balance-sheet-views");
    });
    expect(result.current.isCompleted("accounting-01-balance-sheet-views")).toBe(false);
  });

  it("degrades gracefully when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    const { result } = renderHook(() => useCourseProgress());
    expect(() => {
      act(() => {
        result.current.markCompleted("val-online-01-wacc-dcf");
      });
    }).not.toThrow();
    expect(result.current.isCompleted("val-online-01-wacc-dcf")).toBe(true);
  });
});
