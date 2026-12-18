import { describe, expect, it } from "vitest";
import { findJargon, CHROME_TIERS } from "./jargon";
import {
  LESSON_STATUSES,
  LESSON_STATUS_LABELS,
  MASTERY_LABELS,
  MASTERY_LEVELS,
  TEST_LABELS,
  lessonStatusLabel,
  lessonStatusOf,
  masteryLabel,
  testOutcomeLabel,
  type LessonStatus,
  type MasteryLevel,
} from "./labels";
import { ACCOUNT_MENU, BRAND, ERRORS, NAV, stepOf } from "./strings";

describe("mastery labels", () => {
  const expected: Record<MasteryLevel, string> = {
    unseen: "Not started",
    introduced: "New",
    working: "Practicing",
    solid: "Mastered",
  };

  it("covers every mastery level exactly", () => {
    expect(Object.keys(MASTERY_LABELS).sort()).toEqual([...MASTERY_LEVELS].sort());
    for (const level of MASTERY_LEVELS) {
      expect(masteryLabel(level)).toBe(expected[level]);
    }
  });
});

describe("lesson status labels", () => {
  const expected: Record<LessonStatus, string> = {
    done: "Done",
    next: "Up next",
    locked: "Locked",
  };

  it("covers every status exactly", () => {
    expect(Object.keys(LESSON_STATUS_LABELS).sort()).toEqual([...LESSON_STATUSES].sort());
    for (const status of LESSON_STATUSES) {
      expect(lessonStatusLabel(status)).toBe(expected[status]);
    }
  });

  it("derives status from completed and unlocked", () => {
    expect(lessonStatusOf({ completed: true, unlocked: true })).toBe("done");
    expect(lessonStatusOf({ completed: true, unlocked: false })).toBe("done");
    expect(lessonStatusOf({ completed: false, unlocked: true })).toBe("next");
    expect(lessonStatusOf({ completed: false, unlocked: false })).toBe("locked");
  });
});

describe("test labels", () => {
  it("uses plain words", () => {
    expect(TEST_LABELS).toEqual({
      endsWithTest: "Ends with a short test",
      shortTest: "Short test",
      passed: "You passed",
      notYet: "Not yet",
    });
    expect(testOutcomeLabel(true)).toBe("You passed");
    expect(testOutcomeLabel(false)).toBe("Not yet");
  });
});

describe("strings", () => {
  it("formats steps", () => {
    expect(stepOf(3, 8)).toBe("Step 3 of 8");
    expect(stepOf(1, 1)).toBe("Step 1 of 1");
  });

  it("has the agreed error copy", () => {
    expect(ERRORS.generic).toBe("Something went wrong. Please try again.");
    expect(ERRORS.signInRequired).toBe("Please sign in to continue.");
    expect(ERRORS.unreachable).toBe(
      "We couldn't reach the lesson service. Please try again in a moment.",
    );
    expect(ERRORS.lessonLocked).toBe("This lesson isn't open yet.");
  });

  it("keeps every shared chrome string and label free of jargon", () => {
    const all = [
      ...Object.values(BRAND),
      ...Object.values(NAV),
      ...Object.values(ACCOUNT_MENU),
      ...Object.values(ERRORS),
      ...Object.values(MASTERY_LABELS),
      ...Object.values(LESSON_STATUS_LABELS),
      ...Object.values(TEST_LABELS),
      stepOf(2, 5),
    ];
    for (const text of all) {
      expect(findJargon(text, CHROME_TIERS), text).toEqual([]);
    }
  });
});
