import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerFor, firstLessons } from "@/test/learner";
import { storeKey } from "./lessonMemory";
import { readProgress } from "./progress";

const THREE = readProgress(answerFor({ finished: firstLessons(3) }));
const LESSON = storeKey("session.1_00_preview");

/** The module as a page that has just loaded sees it. */
async function freshPage() {
  vi.resetModules();
  return import("./keptProgress");
}

beforeEach(() => window.localStorage.clear());

describe("progress kept on this device", () => {
  it("is there on the next visit, before the backend has answered", async () => {
    (await freshPage()).keepProgress(THREE);
    const { useKeptProgress } = await freshPage();
    expect(renderHook(() => useKeptProgress()).result.current).toEqual(THREE);
  });

  it("stays with the same person and is dropped for anyone else, with the lessons they opened", async () => {
    window.localStorage.setItem(LESSON, "{}");
    const first = await freshPage();
    first.keepProgress(THREE);
    first.claimProgress("ann");

    const again = await freshPage();
    const page = renderHook(() => again.useKeptProgress());
    act(() => again.claimProgress("ann"));
    expect(page.result.current).toEqual(THREE);
    expect(window.localStorage.getItem(LESSON)).not.toBeNull();
    act(() => again.claimProgress("bo"));
    expect(page.result.current).toBeNull();
    expect(window.localStorage.getItem(LESSON)).toBeNull();
  });

  it("keeps an answer that came for the new person before we knew their name", async () => {
    window.localStorage.setItem(LESSON, "{}");
    const first = await freshPage();
    first.keepProgress(THREE);
    first.claimProgress("ann");

    const second = await freshPage();
    const theirs = readProgress(answerFor({ finished: firstLessons(1) }));
    second.keepProgress(theirs);
    second.claimProgress("bo");
    expect(renderHook(() => second.useKeptProgress()).result.current).toEqual(theirs);
    expect(window.localStorage.getItem(LESSON)).toBeNull();
  });

  it("changes one part at a time, and follows another tab", async () => {
    const { keepProgress, patchProgress, useKeptProgress } = await freshPage();
    keepProgress(THREE);
    const page = renderHook(() => useKeptProgress());
    act(() => patchProgress({ openAll: true }));
    expect(page.result.current).toEqual({ ...THREE, openAll: true });
    window.localStorage.clear();
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: null })));
    expect(page.result.current).toBeNull();
  });

  it("ignores anything in storage that isn't progress", async () => {
    const older = { ...THREE, fresh: undefined };
    for (const junk of ["{", "null", "[]", '{"progress":{"done":1}}', JSON.stringify({ progress: older })]) {
      window.localStorage.setItem("diversified:progress:1", junk);
      const { useKeptProgress } = await freshPage();
      expect(renderHook(() => useKeptProgress()).result.current, junk).toBeNull();
    }
  });
});
