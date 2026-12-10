import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LearnerCourseState, LessonProgress } from "@/lib/a2ui/schemas";
import {
  learnerStateOf,
  mergeLearnerState,
  migrateLegacyState,
  migrateUnitId,
  parseProgressJson,
  resetProgressMemoryCache,
  serializeProgress,
  startProgressServerSync,
  type ProgressState,
} from "./useCourseProgress";

const LESSON = "val-online-01-dcf-wacc";

function lesson(overrides: Partial<LessonProgress> = {}): LessonProgress {
  return {
    lesson_id: LESSON,
    status: "in_progress",
    active_step_id: `${LESSON}--s1`,
    steps: {},
    exam_unlocked: false,
    attempts: 0,
    best_score: 0,
    last_score: null,
    mastered: false,
    remediation_step_ids: [],
    remediation_summary: "",
    ...overrides,
  };
}

function learner(lessons: Record<string, LessonProgress>): LearnerCourseState {
  return { schema_version: 1, learner_id: "default", lessons, last_lesson_id: null, unlock_all_mode: false };
}

const EMPTY: ProgressState = { version: 2, completedUnitIds: [], lastVisited: null, lessonStates: {} };

describe("progress migration", () => {
  it("maps the earlier hand-written unit ids to the catalog lessons and keeps the rest", () => {
    expect(migrateUnitId("accounting-01-identity")).toBe("accounting-01-balance-sheet-views");
    expect(migrateUnitId(LESSON)).toBe(LESSON);
    expect(
      migrateLegacyState({
        completedUnitIds: ["accounting-01-identity", "accounting-01-identity", 7, LESSON],
        lastVisited: { moduleSlug: "accounting", unitId: "accounting-02-accrual-cash" },
      }),
    ).toEqual({
      version: 2,
      completedUnitIds: ["accounting-01-balance-sheet-views", LESSON],
      lastVisited: { moduleSlug: "accounting", unitId: "accounting-02-earnings-to-cash-flow" },
      lessonStates: {},
    });
    expect(migrateLegacyState({ completedUnitIds: [], lastVisited: { moduleSlug: "" } }).lastVisited).toBeNull();
    expect(migrateLegacyState("nonsense")).toEqual(EMPTY);
  });
});

describe("learner state merge", () => {
  it("takes the course API's lessons and counts a mastered lesson as completed", () => {
    const next = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ mastered: true, status: "passed" }) }));
    expect(next.lessonStates[LESSON]?.mastered).toBe(true);
    expect(next.completedUnitIds).toEqual([LESSON]);
    expect(learnerStateOf({ ...next, lastVisited: { moduleSlug: "valuation-online", unitId: LESSON } })).toMatchObject({
      learner_id: "default",
      last_lesson_id: LESSON,
      lessons: { [LESSON]: { mastered: true } },
    });
  });

  it("keeps the further record when merging a server copy", () => {
    const local = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ attempts: 2, best_score: 0.5 }) }));
    const older = learner({ [LESSON]: lesson({ attempts: 1 }) });
    expect(mergeLearnerState(local, older, "newer").lessonStates[LESSON]?.attempts).toBe(2);
    const mastered = learner({ [LESSON]: lesson({ attempts: 1, mastered: true }) });
    expect(mergeLearnerState(local, mastered, "newer").lessonStates[LESSON]?.mastered).toBe(true);
    // A mastered record is never replaced by an unmastered one, however many attempts it has.
    const masteredLocal = mergeLearnerState(EMPTY, mastered);
    const moreAttempts = learner({ [LESSON]: lesson({ attempts: 5 }) });
    expect(mergeLearnerState(masteredLocal, moreAttempts, "newer").lessonStates[LESSON]?.mastered).toBe(true);
    // A response replaces the lesson outright.
    expect(mergeLearnerState(local, older).lessonStates[LESSON]?.attempts).toBe(1);
  });
});

describe("progress import", () => {
  const state = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ mastered: true, best_score: 0.9 }) }));

  it("reads back its own export", () => {
    const parsed = parseProgressJson(serializeProgress(state, "2026-12-10T00:00:00.000Z"));
    expect(parsed).toEqual({ ok: true, state });
  });

  it("accepts a bare v2 state, a course API state and a v1 file", () => {
    expect(parseProgressJson(JSON.stringify(state))).toEqual({ ok: true, state });
    const fromApi = parseProgressJson(JSON.stringify(learner({ [LESSON]: lesson({ mastered: true }) })));
    expect(fromApi.ok && fromApi.state.completedUnitIds).toEqual([LESSON]);
    const fromV1 = parseProgressJson(JSON.stringify({ completedUnitIds: ["accounting-01-identity"] }));
    expect(fromV1.ok && fromV1.state.completedUnitIds).toEqual(["accounting-01-balance-sheet-views"]);
  });

  it("refuses what is not progress, saying why", () => {
    expect(parseProgressJson("{ nope")).toEqual({ ok: false, error: "That file is not valid JSON." });
    expect(parseProgressJson("[1, 2]")).toEqual({ ok: false, error: "That file does not hold Diversified progress." });
    expect(parseProgressJson('{"hello": 1}')).toEqual({ ok: false, error: "That file does not hold Diversified progress." });
    expect(parseProgressJson('{"format": "diversified-progress", "version": 1}')).toEqual({
      ok: false,
      error: "That progress export is damaged or from another version.",
    });
    expect(parseProgressJson('{"lessonStates": {"x": {"status": "flying"}}}')).toEqual({
      ok: false,
      error: "That progress file is damaged.",
    });
    expect(parseProgressJson('{"lessons": {"x": {"best_score": 7}}}')).toEqual({
      ok: false,
      error: "That course state is damaged.",
    });
  });
});

describe("server sync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetProgressMemoryCache();
  });

  afterEach(() => {
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("asks again after a cleanup that came before the answer (React's development double effect)", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify({ persisted: false, state: learner({}) })));
    const stop = startProgressServerSync();
    stop();
    const stopAgain = startProgressServerSync();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    // Once answered, the sync does not ask again for the page.
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopAgain();
    startProgressServerSync()();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
