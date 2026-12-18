import { describe, expect, it } from "vitest";
import { buildCurriculum, buildMastery, CONCEPTS, concept, track } from "./progressFixtures";
import { classBars, hasStarted, ideasByClass, levelCounts, refreshRows } from "./progressModel";

describe("progressModel", () => {
  it("builds one bar per class in course order, clamped", () => {
    const bars = classBars(buildCurriculum([track(2, "Two", 9, 4), track(1, "One", 1, 4), track(3, "Three", 0, 0)]));
    expect(bars.map((bar) => [bar.number, bar.done, bar.total, bar.percent])).toEqual([
      [1, 1, 4, 25],
      [2, 4, 4, 100],
      [3, 0, 0, 0],
    ]);
  });

  it("groups ideas by class and marks classes with any progress as started", () => {
    const groups = ideasByClass([...CONCEPTS].reverse());
    expect(groups.map((group) => [group.number, group.ideas.length, group.started])).toEqual([
      [1, 3, true],
      [2, 1, false],
    ]);
    expect(groups[0].ideas[0]).toEqual({ key: "concept.cash_flow", name: "Cash flow", level: "introduced" });
  });

  it("counts each level, Mastered first", () => {
    expect(levelCounts(CONCEPTS)).toEqual([
      { level: "solid", count: 1 },
      { level: "working", count: 1 },
      { level: "introduced", count: 1 },
      { level: "unseen", count: 1 },
    ]);
  });

  it("knows when nothing has started", () => {
    expect(hasStarted(CONCEPTS)).toBe(true);
    expect(hasStarted([concept("concept.x", "X", 1, "One", "unseen")])).toBe(false);
  });

  it("keeps only plain fields for the refresh list", () => {
    expect(refreshRows(buildMastery())).toEqual([
      { key: "concept.income_statement", name: "The income statement", classNumber: 1, lessonId: "session.1_1_intro" },
    ]);
  });
});
