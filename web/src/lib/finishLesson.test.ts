import { beforeEach, describe, expect, it, vi } from "vitest";
import { BffError } from "./bff";
import { openLesson, passOn } from "./finishLesson";
import { EMPTY, keepLesson, readStored, type Work } from "./lessonMemory";

const net = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("./bff")>()), bffGet: net.get, bffPut: net.put, bffPost: net.post }));

const [A, B, C] = ["session.a", "session.b", "session.c"];
const keep = (id: string, work: Partial<Work>) => keepLesson(id, { ...EMPTY, unsent: true, ...work });
const END = { place: 4, furthest: 3 } as const;
/** A backend where each lesson opens once the one before it is finished. */
let finished: string[];
let calls: string[];
const answer = (method: string) => async (path: string) => {
  const [, id, what = "view"] = path.match(/^\/api\/classroom\/([^/]+)(?:\/(\w+))?$/)!;
  calls.push(`${method} ${id.replace("session.", "")} ${what}`);
  const before = { [B]: A, [C]: B }[id];
  if (before && !finished.includes(before)) throw new BffError("lesson_locked", 403, { error: "session_locked", finish_first: { id: before, title: "" } });
  if (what === "finish") finished.push(id);
  return { learner: "me", finished: finished.includes(id) };
};

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", "/learn");
  [finished, calls] = [[], []];
  net.get.mockImplementation(answer("GET"));
  net.put.mockImplementation(answer("PUT"));
  net.post.mockImplementation(answer("POST"));
});

describe("passing on what was done without a connection", () => {
  it("saves answers, finishes lessons in the order that opens them, and does it once", async () => {
    keep(B, END);
    keep(C, { place: 2, furthest: 2 });
    keep(A, END);
    await passOn();
    expect(finished).toEqual([A, B]);
    expect(calls).toContain("PUT c progress");
    calls = [];
    await passOn();
    expect(calls).toEqual([]);
  });

  it("leaves the lesson on screen to save itself", async () => {
    keep(A, {});
    window.history.replaceState(null, "", `/learn/${A}`);
    await passOn();
    expect(calls).toEqual([]);
  });

  it("keeps everything when the backend can't be reached, for the next page to try again", async () => {
    keep(A, END);
    net.put.mockRejectedValueOnce(new BffError("unreachable", 0, null));
    await expect(passOn()).rejects.toHaveProperty("code", "unreachable");
    expect(readStored(A)?.unsent).toBe(true);
    await passOn();
    expect(finished).toEqual([A]);
  });

  it("drops what someone else left on this computer, and gets past a copy the backend refuses", async () => {
    keep(A, { ...END, learner: "someone else" });
    keep(B, {});
    net.put.mockRejectedValueOnce(new BffError("not_found", 404, null));
    keep(C, {});
    finished = [A, B];
    await passOn();
    expect(readStored(A)).toBeNull();
    expect(calls.filter((c) => c.startsWith("PUT"))).toHaveLength(1);
    expect(finished).toEqual([A, B]);
  });
});

describe("opening a lesson", () => {
  it("tells the backend about the one finished just before, instead of finding it closed", async () => {
    keepLesson(A, { ...EMPTY, ...END });
    await expect(openLesson(B)).resolves.toMatchObject({ learner: "me" });
    expect(calls).toEqual(["GET b view", "PUT a progress", "POST a finish", "GET b view"]);
  });

  it("stays closed when the one before it really isn't finished", async () => {
    keepLesson(A, { ...EMPTY, place: 3, furthest: 3 });
    await expect(openLesson(B)).rejects.toHaveProperty("code", "lesson_locked");
    expect(calls).toEqual(["GET b view"]);
  });

  it("calls it out of reach, not closed, when that can't be passed on", async () => {
    keepLesson(A, { ...EMPTY, ...END });
    net.put.mockRejectedValue(new BffError("unreachable", 0, null));
    await expect(openLesson(B)).rejects.toHaveProperty("code", "unreachable");
  });
});
