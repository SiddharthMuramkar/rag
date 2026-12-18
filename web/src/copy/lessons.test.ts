import { describe, expect, it } from "vitest";
import { COURSE_OUTLINE } from "@/generated/courseOutline";
import { CHROME_TIERS, findJargon } from "@/copy/jargon";
import {
  CLASS_DESCRIPTIONS,
  LESSON_ROW,
  LESSONS_PAGE,
  RESUME_CARD,
  classDescription,
  lessonsDone,
  opensAfter,
} from "./lessons";

describe("lessons copy", () => {
  it("has a plain one-line description for every class in the course", () => {
    for (const track of COURSE_OUTLINE) {
      const description = classDescription(track.id);
      expect(description, track.id).toBeTruthy();
      expect(description).not.toBe(track.purpose);
    }
    expect(Object.keys(CLASS_DESCRIPTIONS).sort()).toEqual(COURSE_OUTLINE.map((t) => t.id).sort());
  });

  it("returns null for a class with no written description", () => {
    expect(classDescription("track.unknown")).toBeNull();
    expect(classDescription("toString")).toBeNull();
  });

  it("counts lessons in plain words", () => {
    expect(lessonsDone(4, 12)).toBe("4 of 12 lessons done");
    expect(lessonsDone(0, 1)).toBe("0 of 1 lesson done");
  });

  it("explains why a lesson is locked", () => {
    expect(opensAfter("2. Describing Data")).toBe("Opens after you finish 2. Describing Data");
  });

  it("uses no jargon a learner can see", () => {
    const strings = [
      ...Object.values(LESSONS_PAGE),
      ...Object.values(RESUME_CARD),
      ...Object.values(LESSON_ROW),
      ...Object.values(CLASS_DESCRIPTIONS),
      lessonsDone(4, 12),
    ];
    for (const text of strings) {
      expect(findJargon(text, CHROME_TIERS), text).toEqual([]);
    }
  });
});
