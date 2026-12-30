import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY, finishedHere, forgetLessons, markSent, progressBody, readStored, storedText, storeKey, unsentLessons } from "./lessonMemory";

const keep = (id: string, work: unknown) => window.localStorage.setItem(storeKey(id), typeof work === "string" ? work : JSON.stringify(work));

beforeEach(() => window.localStorage.clear());

describe("what a device remembers about lessons", () => {
  it("reads back what was kept, and mends a place that makes no sense", () => {
    keep("a", { ...EMPTY, place: 2, furthest: 3 });
    keep("b", { place: 99, furthest: -4 });
    keep("c", { place: 4, furthest: 1 });
    expect(readStored("a")).toEqual({ ...EMPTY, place: 2, furthest: 3 });
    expect(readStored("b")).toEqual(EMPTY);
    expect(readStored("c")).toEqual({ ...EMPTY, place: 4, furthest: 3 });
  });

  it("drops the parts of a damaged copy that the backend would refuse at every save", () => {
    const right = { choice: 1, correct: true, tries: 2 };
    keep("a", {
      place: 2, furthest: 2, unsent: "yes",
      answers: { "1": right, "2": { choice: "one" }, "3": { choice: 9, correct: true, tries: 1 }, "7": right },
      positions: { "1": { price: 5, on: true, pick: "cash", bad: null, worse: { a: 1 }, long: "x".repeat(41) }, "2": "left", "3": [1, 2] },
      asked: { id: "a b", step: 1, kind: "ask", message: "Why?" },
    });
    expect(readStored("a")).toEqual({ learner: undefined, place: 2, furthest: 2, answers: { "1": right }, positions: { "1": { price: 5, on: true, pick: "cash" } } });
    keep("b", { place: 1, answers: "none", positions: 7 });
    expect(readStored("b")).toEqual(EMPTY);
  });

  it("knows what still has to go, and only calls it sent when nothing was added on the way", () => {
    keep("a", { ...EMPTY, place: 2, unsent: true });
    keep("b", { ...EMPTY, place: 2, unsent: true });
    keep("c", EMPTY);
    expect(unsentLessons().sort()).toEqual(["a", "b"]);
    const [a, b] = [storedText("a"), storedText("b")];
    keep("b", { ...EMPTY, place: 3, unsent: true });
    markSent("a", a);
    markSent("b", b);
    expect(unsentLessons()).toEqual(["b"]);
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

  it("keeps in-flight breakdown questions and sanitizes local breakdown positions without sending them in progressBody", () => {
    const asked = { id: "bd-1", step: 2 as const, kind: "breakdown" as const, message: "" };
    keep("bd", {
      ...EMPTY,
      place: 2,
      furthest: 2,
      asked,
      breakdownPositions: {
        "cturn.1": { months: 6, paid: true, bad: null, long: "x".repeat(41) },
        "bad id": { months: 2 },
        "cturn.empty": { bad: { nested: 1 } },
      },
    });
    const stored = readStored("bd");
    expect(stored).toEqual({
      learner: undefined,
      place: 2,
      furthest: 2,
      answers: {},
      positions: {},
      asked,
      breakdownPositions: { "cturn.1": { months: 6, paid: true } },
    });
    expect(progressBody(stored!)).toEqual({ step: 2, answers: {}, positions: {} });
  });
});
