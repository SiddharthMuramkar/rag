import { describe, expect, it } from "vitest";
import { answerFor, firstLessons, lessonAt, type Learner } from "@/test/learner";
import { COURSE_CATALOG } from "./curriculum/courseCatalog";
import { PRACTICE_LABS } from "./curriculum/practiceLabs";
import { comesFirst, isOpen, LESSON_ORDER, practiceNow, readProgress, whereNext, withFinished } from "./progress";

const of = (learner: Learner) => readProgress(answerFor(learner));
const ACCOUNTING = COURSE_CATALOG[0].lessonCount;

describe("readProgress", () => {
  it("lists finished lessons newest first, whatever order they were done in", () => {
    expect(of({ finished: [lessonAt(0), lessonAt(40), lessonAt(3)], openAll: true }).done).toEqual([lessonAt(3), lessonAt(40), lessonAt(0)]);
  });

  it("knows the step reached in a begun lesson, and starts an old-style one from step 1", () => {
    const answer = answerFor({ begun: { [lessonAt(0)]: 2, [lessonAt(1)]: 3 } });
    answer.tracks[0].modules[0].sessions[1].current_beat_id = "beat.1_01.what_is_revenue";
    expect(readProgress(answer).steps).toEqual({ [lessonAt(0)]: 2, [lessonAt(1)]: 1 });
  });

  it("keeps short tests: how many, which showed a gap, and one left half done", () => {
    const p = of({ finished: firstLessons(3), tests: { [lessonAt(0)]: true, [lessonAt(1)]: false }, halfTest: { lesson: lessonAt(2), test: "asmt.9" } });
    expect(p.testsTaken).toBe(2);
    expect(p.shaky).toEqual([lessonAt(1)]);
    expect(p.halfTest).toEqual({ lesson: lessonAt(2), test: "asmt.9" });
  });
});

describe("whereNext", () => {
  const next = (learner: Learner) => whereNext(of(learner));

  it("starts at lesson 1, carries on with a begun lesson, and goes on to the next when one is done", () => {
    expect(next({})).toBe(lessonAt(0));
    expect(next({ finished: firstLessons(1), begun: { [lessonAt(1)]: 2 } })).toBe(lessonAt(1));
    expect(next({ finished: firstLessons(5) })).toBe(lessonAt(5));
  });

  it("carries on from where someone jumped to, then comes back for what they skipped", () => {
    expect(next({ finished: [lessonAt(40)], openAll: true })).toBe(lessonAt(41));
    expect(next({ finished: LESSON_ORDER.slice(1), openAll: true })).toBe(lessonAt(0));
  });

  it("goes straight on to the next course when one is finished, practice or no practice", () => {
    for (const labsDone of [[], ["lab.1_2"]]) expect(next({ finished: firstLessons(ACCOUNTING), labsDone })).toBe(lessonAt(ACCOUNTING));
  });

  it("still names the next lesson when nothing left is open", () => {
    expect(whereNext({ ...of({ finished: firstLessons(2) }), open: firstLessons(2) })).toBe(lessonAt(2));
  });

  it("is nowhere when everything is done", () => {
    expect(next({ finished: [...LESSON_ORDER], openAll: true })).toBeNull();
  });
});

describe("comesFirst", () => {
  it("is always a lesson: the one before, also at the start of a course and for a practice", () => {
    expect(comesFirst(lessonAt(0))).toBeNull();
    expect(comesFirst(lessonAt(4))).toBe(lessonAt(3));
    expect(comesFirst(lessonAt(ACCOUNTING))).toBe(lessonAt(ACCOUNTING - 1));
    expect(comesFirst("lab.1_2")).toBe(lessonAt(ACCOUNTING - 1));
  });
});

describe("practiceNow", () => {
  it("offers a practice right after its lesson, until it's done or they've moved on", () => {
    for (const lab of PRACTICE_LABS) {
      const upTo = LESSON_ORDER.indexOf(lab.after) + 1;
      expect(practiceNow(of({ finished: firstLessons(upTo) }))).toBe(lab);
      expect(practiceNow(of({ finished: firstLessons(upTo), labsDone: [lab.id] }))).toBeNull();
      expect(practiceNow(of({ finished: firstLessons(upTo + 1) }))).toBeNull();
    }
    expect(practiceNow(of({}))).toBeNull();
  });
});

describe("withFinished", () => {
  it("counts a lesson this device saw finished, and opens the one after it", () => {
    const before = of({ finished: firstLessons(1), begun: { [lessonAt(1)]: 3 } });
    const after = withFinished(before, [lessonAt(1)])!;
    expect(after.done).toEqual([lessonAt(1), lessonAt(0)]);
    expect(after.steps).toEqual({});
    expect(isOpen(after, lessonAt(2))).toBe(true);
    expect(isOpen(after, lessonAt(3))).toBe(false);
    expect(whereNext(after)).toBe(lessonAt(2));
  });

  it("opens the next course, and the practice, after the last lesson of one", () => {
    const after = withFinished(of({ finished: firstLessons(ACCOUNTING - 1) }), [lessonAt(ACCOUNTING - 1)])!;
    expect(isOpen(after, lessonAt(ACCOUNTING))).toBe(true);
    expect(isOpen(after, "lab.1_2")).toBe(true);
    expect(whereNext(after)).toBe(lessonAt(ACCOUNTING));
  });

  it("works from this device alone when the backend has never answered", () => {
    expect(withFinished(null, [])).toBeNull();
    expect(whereNext(withFinished(null, [lessonAt(1), lessonAt(0)])!)).toBe(lessonAt(2));
  });
});
