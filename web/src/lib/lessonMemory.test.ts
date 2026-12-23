import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY, finishedHere, forgetLessons, progressBody, readStored, storeKey } from "./lessonMemory";

const keep = (id: string, work: unknown) => window.localStorage.setItem(storeKey(id), typeof work === "string" ? work : JSON.stringify(work));

beforeEach(() => window.localStorage.clear());

describe("what a device remembers about lessons", () => {
  it("reads back what was kept, and mends a place that makes no sense", () => {
    keep("a", { ...EMPTY, place: 2, furthest: 3 });
    keep("b", { place: 99, furthest: -4 });
    expect(readStored("a")).toEqual({ ...EMPTY, place: 2, furthest: 3 });
    expect(readStored("b")).toEqual({ ...EMPTY, place: 4, furthest: 1 });
  });

  it("treats nothing, or nonsense, as nothing", () => {
    keep("a", "{oops");
    keep("b", { place: "two" });
    expect([readStored("a"), readStored("b"), readStored("c")]).toEqual([null, null, null]);
  });

  it("knows which lessons were finished here", () => {
    keep("a", { ...EMPTY, place: 4 });
    keep("b", { ...EMPTY, place: 3 });
    keep("c", { ...EMPTY, place: 4 });
    window.localStorage.setItem("theme", "dark");
    expect(finishedHere(["c"])).toEqual(["a"]);
  });

  it("forgets every lesson and nothing else", () => {
    keep("a", EMPTY);
    window.localStorage.setItem("theme", "dark");
    forgetLessons();
    expect(Object.keys(window.localStorage)).toEqual(["theme"]);
  });

  it("sends the backend the choice picked at each step", () => {
    expect(progressBody({ place: 3, furthest: 3, answers: { "1": { choice: 2, correct: true, tries: 1 } }, positions: { "1": { price: 5 } } })).toEqual({ step: 3, answers: { "1": 2 }, positions: { "1": { price: 5 } } });
  });
});
