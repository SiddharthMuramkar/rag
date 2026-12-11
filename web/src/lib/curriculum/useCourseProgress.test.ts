import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseJourneySummary, LearnerCourseState, LessonProgress } from "@/lib/a2ui/schemas";
import {
  PROGRESS_STORAGE_KEY,
  PROGRESS_SYNC_DELAY_MS,
  learnerStateOf,
  mergeLearnerState,
  migrateLegacyState,
  migrateUnitId,
  parseProgressJson,
  resetProgressMemoryCache,
  serializeProgress,
  startProgressServerSync,
  useCourseProgress,
  type ProgressState,
} from "./useCourseProgress";

const LESSON = "val-01-intrinsic-value-narrative-numbers";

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

function learner(lessons: Record<string, LessonProgress>, unlockAll = false): LearnerCourseState {
  return { schema_version: 1, learner_id: "default", lessons, last_lesson_id: null, unlock_all_mode: unlockAll };
}

const EMPTY: ProgressState = {
  version: 2,
  completedUnitIds: [],
  lastVisited: null,
  lessonStates: {},
  unlockAllMode: false,
};

/** A one-course journey: enough to tell which answer the hook kept. */
function journeyOf(mastered: number, unlockAll = false): CourseJourneySummary {
  return {
    learner_id: "default",
    unlock_all_mode: unlockAll,
    mastered_lessons: mastered,
    total_lessons: 45,
    completed_courses: 0,
    total_courses: 7,
    recommended_lesson_id: LESSON,
    all_courses_completed: false,
    courses: [
      {
        slug: "valuation",
        code: "VAL-301",
        title: "Valuation",
        order: 5,
        unlocked: unlockAll,
        completed: false,
        mastered_lessons: mastered,
        total_lessons: 9,
        next_lesson_id: unlockAll ? LESSON : null,
        lock_reason: unlockAll ? null : "Complete 'Corporate Finance' or enable Unlock All to start this course.",
        lessons: [
          {
            lesson_id: LESSON,
            course_slug: "valuation",
            order: 1,
            unlocked: unlockAll,
            mastered: mastered > 0,
            status: mastered > 0 ? "passed" : "not_started",
            lock_reason: null,
          },
        ],
      },
    ],
  };
}

type Call = { path: string; method: string; body: Record<string, unknown> | null };

/** A course backend answering /journey, /progress and /preferences from `routes`; it records every call. */
function installBackend(routes: {
  journey?: () => unknown;
  progress?: (body: Record<string, unknown>) => unknown;
  preferences?: (body: Record<string, unknown>) => unknown;
}): Call[] {
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input).replace("/api/rag/api/course", "");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ path, method: init?.method ?? "GET", body });
    const answer =
      path === "/journey"
        ? routes.journey?.()
        : path === "/progress"
          ? routes.progress?.(body ?? {})
          : path === "/preferences"
            ? routes.preferences?.(body ?? {})
            : undefined;
    if (answer === undefined) return new Response(JSON.stringify({ detail: "down" }), { status: 503 });
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}

describe("progress migration", () => {
  it("maps the earlier hand-written unit ids to the lessons now teaching their topics and keeps the rest", () => {
    expect(migrateUnitId("accounting-01-identity")).toBe("acc-03-balance-sheet");
    expect(migrateUnitId(LESSON)).toBe(LESSON);
    expect(
      migrateLegacyState({
        completedUnitIds: ["accounting-01-identity", "accounting-01-identity", 7, LESSON],
        lastVisited: { moduleSlug: "accounting", unitId: "accounting-02-accrual-cash" },
      }),
    ).toEqual({
      version: 2,
      completedUnitIds: ["acc-03-balance-sheet", LESSON],
      lastVisited: { moduleSlug: "accounting", unitId: "acc-04-cash-flow-statement" },
      lessonStates: {},
      unlockAllMode: false,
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
    expect(learnerStateOf({ ...next, lastVisited: { moduleSlug: "valuation", unitId: LESSON } })).toMatchObject({
      learner_id: "default",
      last_lesson_id: LESSON,
      lessons: { [LESSON]: { mastered: true } },
      unlock_all_mode: false,
    });
  });

  it("sends Unlock All with the state, and a course API response alone does not change it", () => {
    const unlocked: ProgressState = { ...EMPTY, unlockAllMode: true };
    expect(learnerStateOf(unlocked).unlock_all_mode).toBe(true);
    expect(mergeLearnerState(unlocked, learner({})).unlockAllMode).toBe(true);
    expect(mergeLearnerState(EMPTY, learner({}, true)).unlockAllMode).toBe(false);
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
    const fromApi = parseProgressJson(JSON.stringify(learner({ [LESSON]: lesson({ mastered: true }) }, true)));
    expect(fromApi.ok && fromApi.state.completedUnitIds).toEqual([LESSON]);
    expect(fromApi.ok && fromApi.state.unlockAllMode).toBe(true);
    // A v2 file saved before Unlock All existed reads as Unlock All off.
    const older = {
      version: state.version,
      completedUnitIds: state.completedUnitIds,
      lastVisited: state.lastVisited,
      lessonStates: state.lessonStates,
    };
    expect(parseProgressJson(JSON.stringify(older))).toEqual({ ok: true, state });
    const fromV1 = parseProgressJson(JSON.stringify({ completedUnitIds: ["accounting-01-identity"] }));
    expect(fromV1.ok && fromV1.state.completedUnitIds).toEqual(["acc-03-balance-sheet"]);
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
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
    });
    const stop = startProgressServerSync();
    stop();
    const stopAgain = startProgressServerSync();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls.every((call) => call.path === "/journey" && call.method === "GET")).toBe(true);
    // Once answered, the sync does not ask again for the page.
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopAgain();
    startProgressServerSync()();
    expect(calls).toHaveLength(2);
  });

  it("takes the stored copy from a server that keeps progress: its lessons, its Unlock All and its journey", async () => {
    const stored = learner({ [LESSON]: lesson({ mastered: true, status: "passed", attempts: 1 }) }, true);
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(1, true), state: stored, persisted: true, storage_backend: "sqlite" }),
      progress: (body) => ({ persisted: true, state: body.state, journey: journeyOf(1, true) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    expect(result.current.journey).toBeNull();
    expect(result.current.journeyStatus).toBe("loading");
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.journey?.mastered_lessons).toBe(1);
    expect(result.current.unlockAllMode).toBe(true);
    expect(result.current.isCompleted(LESSON)).toBe(true);
    expect(result.current.learnerState()).toMatchObject({ unlock_all_mode: true, lessons: { [LESSON]: { mastered: true } } });
    // The merged state goes back to the server in the background.
    await waitFor(() => expect(calls.some((call) => call.path === "/progress" && call.method === "POST")).toBe(true), {
      timeout: 3000,
    });
  });

  it("asks a server that keeps nothing for the journey of this browser's progress", async () => {
    const local = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ mastered: true, status: "passed" }) }));
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(local));
    const calls = installBackend({
      // A stateless server answers a new learner's journey: nothing mastered.
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
      progress: (body) => ({ persisted: false, state: body.state, journey: journeyOf(1) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    await waitFor(() => expect(result.current.journey?.mastered_lessons).toBe(1));
    expect(result.current.journeyStatus).toBe("ready");
    const post = calls.find((call) => call.path === "/progress");
    expect(post?.body).toMatchObject({ learner_id: "default", state: { lessons: { [LESSON]: { mastered: true } } } });
    // This browser's copy is kept as it is.
    expect(result.current.isCompleted(LESSON)).toBe(true);
  });

  it("keeps a new learner's journey as the stateless server answered it, without a second request", async () => {
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.journey?.mastered_lessons).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it("reports an unreachable server and asks again on refreshJourney", async () => {
    let up = false;
    const calls = installBackend({
      journey: () =>
        up ? { journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" } : undefined,
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    await waitFor(() => expect(result.current.journeyStatus).toBe("error"));
    expect(result.current.journey).toBeNull();
    up = true;
    act(() => result.current.refreshJourney());
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(calls.filter((call) => call.path === "/journey")).toHaveLength(2);
    // With a server that answers, a refresh posts this browser's state for its journey.
    installBackend({ progress: (body) => ({ persisted: false, state: body.state, journey: journeyOf(2) }) });
    act(() => result.current.refreshJourney());
    expect(result.current.journeyStatus).toBe("loading");
    await waitFor(() => expect(result.current.journey?.mastered_lessons).toBe(2));
    expect(result.current.journeyStatus).toBe("ready");
  });

  it("keeps the journey a lesson_state frame carried, and posts the new state for the next one", async () => {
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
      progress: (body) => ({ persisted: false, state: body.state, journey: journeyOf(1) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    const framed = { ...journeyOf(0), recommended_lesson_id: "from-the-frame" };
    act(() => result.current.applyLearnerState(learner({ [LESSON]: lesson({ attempts: 1 }) }), framed));
    expect(result.current.journey?.recommended_lesson_id).toBe("from-the-frame");
    expect(result.current.lessonState(LESSON)?.attempts).toBe(1);
    // A grade response has no journey: the state is posted in the background and the answer's journey kept.
    act(() => result.current.applyLearnerState(learner({ [LESSON]: lesson({ mastered: true, attempts: 2 }) })));
    await waitFor(() => expect(result.current.journey?.mastered_lessons).toBe(1), { timeout: 3000 });
    expect(calls.filter((call) => call.path === "/progress")).toHaveLength(1);
  });
});

describe("Unlock All", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetProgressMemoryCache();
  });

  afterEach(() => {
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("saves the preference, posts it with this browser's state and keeps the journey that follows", async () => {
    const local = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ attempts: 1 }) }));
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(local));
    const calls = installBackend({
      preferences: (body) => ({
        state: { ...(body.session_state as LearnerCourseState), unlock_all_mode: body.unlock_all_mode },
        journey: journeyOf(0, body.unlock_all_mode === true),
        persisted: false,
      }),
    });
    const { result } = renderHook(() => useCourseProgress());
    expect(result.current.unlockAllMode).toBe(false);
    await act(() => result.current.setUnlockAllMode(true));
    expect(result.current.unlockAllMode).toBe(true);
    expect(result.current.journey?.unlock_all_mode).toBe(true);
    expect(result.current.journey?.courses[0]?.unlocked).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      path: "/preferences",
      method: "POST",
      body: { unlock_all_mode: true, session_state: { unlock_all_mode: true, lessons: { [LESSON]: { attempts: 1 } } } },
    });
    // It is in the saved state, so a reload keeps it.
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? "{}")).toMatchObject({ unlockAllMode: true });

    await act(() => result.current.setUnlockAllMode(false));
    expect(result.current.unlockAllMode).toBe(false);
    expect(result.current.journey?.courses[0]?.unlocked).toBe(false);
  });

  it("goes back to what it was when the server cannot be reached", async () => {
    installBackend({});
    const { result } = renderHook(() => useCourseProgress());
    await act(async () => {
      await expect(result.current.setUnlockAllMode(true)).rejects.toMatchObject({
        event: { kind: "provider_unavailable" },
      });
    });
    expect(result.current.unlockAllMode).toBe(false);
    expect(result.current.journey).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? "{}")).toMatchObject({ unlockAllMode: false });
  });
});

describe("a graded test's state", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetProgressMemoryCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  /** The hook in step with a reachable server, and the clock stopped so the delayed save can be watched. */
  async function synced() {
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
      progress: (body) => ({ persisted: false, state: body.state, journey: journeyOf(1) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    vi.useFakeTimers();
    const posts = () => calls.filter((call) => call.path === "/progress" && call.method === "POST");
    return { result, posts };
  }

  const graded = () => learner({ [LESSON]: lesson({ mastered: true, attempts: 1, status: "passed" }) });

  it("is kept at once, with its journey, and posts nothing when the server already stored it", async () => {
    const { result, posts } = await synced();
    act(() => result.current.applyLearnerState(graded(), journeyOf(1), { persisted: true }));

    expect(result.current.lessonState(LESSON)?.mastered).toBe(true);
    expect(result.current.isCompleted(LESSON)).toBe(true);
    expect(result.current.journey?.mastered_lessons).toBe(1);
    // It is in localStorage in the same tick: a reload straight after the grade finds the lesson mastered.
    const stored = JSON.parse(window.localStorage.getItem(PROGRESS_STORAGE_KEY) ?? "{}") as ProgressState;
    expect(stored.lessonStates[LESSON]?.mastered).toBe(true);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(posts()).toHaveLength(0);
  });

  it("drops the save an earlier change was still waiting to make: the server holds that state too", async () => {
    const { result, posts } = await synced();
    act(() => result.current.applyLearnerState(learner({ [LESSON]: lesson({ attempts: 0 }) })));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    act(() => result.current.applyLearnerState(graded(), journeyOf(1), { persisted: true }));
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(posts()).toHaveLength(0);
    expect(result.current.lessonState(LESSON)?.mastered).toBe(true);
  });

  it("is found mastered after a reload, whatever this browser still held: a stale copy never replaces it", async () => {
    // The page was reloaded before the grade's answer reached it: this browser still holds the lesson unmastered.
    const stale: ProgressState = { ...EMPTY, lessonStates: { [LESSON]: lesson({ status: "ready_for_exam" }) } };
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(stale));
    const stored = learner({ [LESSON]: lesson({ mastered: true, attempts: 1, status: "passed" }) });
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(1), state: stored, persisted: true, storage_backend: "sqlite" }),
      progress: (body) => ({ persisted: true, state: body.state, journey: journeyOf(1) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }));
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.lessonState(LESSON)).toMatchObject({ mastered: true, attempts: 1, status: "passed" });
    expect(result.current.isCompleted(LESSON)).toBe(true);

    // What the first sync posts back is the merged state: the server's mastery, not the copy it replaced.
    const posts = () => calls.filter((call) => call.path === "/progress" && call.method === "POST");
    await waitFor(() => expect(posts()).toHaveLength(1), { timeout: 3000 });
    expect(posts()[0]?.body).toMatchObject({ state: { lessons: { [LESSON]: { mastered: true, attempts: 1 } } } });
  });

  it("is posted by this browser, once, when the server did not say it stored it", async () => {
    const { result, posts } = await synced();
    act(() => result.current.applyLearnerState(graded(), journeyOf(1)));
    act(() => result.current.applyLearnerState(graded(), journeyOf(1), { persisted: false }));
    expect(posts()).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(PROGRESS_SYNC_DELAY_MS);
    });
    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.body).toMatchObject({ state: { lessons: { [LESSON]: { mastered: true } } } });
  });
});
