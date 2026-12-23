import { beforeEach, describe, expect, it } from "vitest";
import { forgetProgress } from "./keptProgress";
import { finishedHere } from "./lessonMemory";
import { keepPractice, NOTHING_YET, readPractice, type PracticeWork } from "./practiceMemory";

const work: PracticeWork = { ...NOTHING_YET, learner: "me", place: 4, furthest: 3, calls: ["Cash-Backed"], changeMind: "If sales fall.", decision: "sent" };

beforeEach(() => window.localStorage.clear());

describe("what this device remembers about a practice", () => {
  it("comes back as it was, for each company on its own", () => {
    keepPractice("lab.1_1", "COST", work);
    expect(readPractice("lab.1_1", "COST")).toEqual(work);
    expect(readPractice("lab.1_1", "NVDA")).toBeNull();
    expect(readPractice("lab.1_2", "COST")).toBeNull();
  });

  it("is never mistaken for a finished lesson", () => {
    keepPractice("lab.1_1", "COST", work);
    expect(finishedHere([])).toEqual([]);
  });

  it("goes when they sign out", () => {
    keepPractice("lab.1_1", "COST", work);
    forgetProgress();
    expect(readPractice("lab.1_1", "COST")).toBeNull();
  });

  it("survives something else having written there", () => {
    keepPractice("lab.1_1", "COST", { ...work, calls: "all" as never, decision: "maybe" as never });
    expect(readPractice("lab.1_1", "COST")).toMatchObject({ calls: [], decision: "none" });
    window.localStorage.setItem(Object.keys(window.localStorage)[0], "{");
    expect(readPractice("lab.1_1", "COST")).toBeNull();
  });
});
