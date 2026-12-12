import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { DiversifiedAuthContext } from "@/components/auth/authContext";
import { ProgressTestAuth, PROGRESS_TEST_USER_ID } from "@/test/progressAuth";
import type { CourseJourneySummary, LearnerCourseState, LessonProgress } from "@/lib/a2ui/schemas";
import {
  LEGACY_PROGRESS_STORAGE_KEY,
  PROGRESS_STORAGE_KEY,
  advanceStreak,
  clearUserProgress,
  localCalendarDate,
  progressStorageKey,
  PROGRESS_SYNC_DELAY_MS,
  learnerStateOf,
  mergeLearnerState,
  migrateLegacyState,
  migrateUnitId,
  parseProgressJson,
  resetProgressMemoryCache,
  serializeProgress,
  startProgressServerSync,
  streakStorageKey,
  useCourseProgress,
  type ProgressState,
} from "./useCourseProgress";

const USER_KEY = progressStorageKey(PROGRESS_TEST_USER_ID);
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

function learner(lessons: Record<string, LessonProgress>, unlockAll = false, userId = "default"): LearnerCourseState {
  return { schema_version: 1, learner_id: userId, lessons, last_lesson_id: null, unlock_all_mode: unlockAll };
}

const EMPTY: ProgressState = {
  version: 2,
  completedUnitIds: [],
  lastVisited: null,
  lessonStates: {},
  unlockAllMode: false,
};

/** A one-course journey: enough to tell which answer the hook kept. */
function journeyOf(mastered: number, unlockAll = false, userId = "default"): CourseJourneySummary {
  return {
    learner_id: userId,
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

type Call = { path: string; method: string; body: Record<string, unknown> | null; owner: string | null };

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
    calls.push({ path, method: init?.method ?? "GET", body, owner: new Headers(init?.headers).get("x-progress-owner") });
    const answer = await (
      path === "/journey"
        ? routes.journey?.()
        : path === "/progress"
          ? routes.progress?.(body ?? {})
          : path === "/preferences"
            ? routes.preferences?.(body ?? {})
            : undefined);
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

  it("applies returned lesson records and keeps other lessons pending the authoritative save", () => {
    const local = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ attempts: 2, best_score: 0.5 }) }));
    const other = "acc-03-balance-sheet";
    const next = mergeLearnerState(local, learner({ [other]: lesson({ lesson_id: other }) }));
    expect(next.lessonStates[LESSON]?.attempts).toBe(2);
    expect(next.lessonStates[other]).toBeDefined();
    const graded = learner({ [LESSON]: lesson({ attempts: 3, mastered: true }) });
    expect(mergeLearnerState(next, graded).lessonStates[LESSON]).toMatchObject({ attempts: 3, mastered: true });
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

  it("refuses an export that names a different account", () => {
    const exported = serializeProgress(state, "2026-12-10T00:00:00.000Z", "user_A");
    expect(parseProgressJson(exported, "user_A")).toEqual({ ok: true, state });
    expect(parseProgressJson(exported, "user_B")).toEqual({
      ok: false, error: "This progress file belongs to a different account.",
    });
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
    const stop = startProgressServerSync(PROGRESS_TEST_USER_ID);
    stop();
    const stopAgain = startProgressServerSync(PROGRESS_TEST_USER_ID);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls.every((call) => call.path === "/journey" && call.method === "GET")).toBe(true);
    // Once answered, the sync does not ask again for the page.
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopAgain();
    startProgressServerSync(PROGRESS_TEST_USER_ID)();
    expect(calls).toHaveLength(2);
  });

  it("takes the stored copy from a server that keeps progress: its lessons, its Unlock All and its journey", async () => {
    const stored = learner({ [LESSON]: lesson({ mastered: true, status: "passed", attempts: 1 }) }, true);
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(1, true), state: stored, persisted: true, storage_backend: "sqlite" }),
      progress: (body) => ({ persisted: true, state: body.state, journey: journeyOf(1, true) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    expect(result.current.journey).toBeNull();
    expect(result.current.journeyStatus).toBe("loading");
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.journey?.mastered_lessons).toBe(1);
    expect(result.current.unlockAllMode).toBe(true);
    expect(result.current.isCompleted(LESSON)).toBe(true);
    expect(result.current.learnerState()).toMatchObject({ unlock_all_mode: true, lessons: { [LESSON]: { mastered: true } } });
    expect(calls).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(USER_KEY) ?? "{}")).toMatchObject({
      userId: PROGRESS_TEST_USER_ID,
      lessonStates: { [LESSON]: { mastered: true } },
    });
  });

  it("does not send even a matching cached copy during initial load", async () => {
    const local = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ attempts: 8, mastered: true }) }));
    window.localStorage.setItem(USER_KEY, JSON.stringify({ ...local, userId: PROGRESS_TEST_USER_ID }));
    let resolveLoad: (value: unknown) => void = () => undefined;
    const pending = new Promise((resolve) => { resolveLoad = resolve; });
    const calls = installBackend({ journey: () => pending });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    expect(result.current.requestState()).toEqual({ owner: PROGRESS_TEST_USER_ID, state: null });
    expect(calls[0]?.owner).toBe(PROGRESS_TEST_USER_ID);
    act(() => result.current.recordVisit("valuation", LESSON));
    expect(result.current.isCompleted(LESSON)).toBe(true);

    resolveLoad({ journey: journeyOf(0), state: learner({}), persisted: true, storage_backend: "postgres" });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.requestState()?.state).toMatchObject({ lessons: {}, last_lesson_id: null });
    expect(result.current.isCompleted(LESSON)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, PROGRESS_SYNC_DELAY_MS));
    expect(calls).toHaveLength(1);
  });

  it("keeps a welcome response when an older initial journey arrives afterward", async () => {
    let resolveLoad: (value: unknown) => void = () => undefined;
    const pending = new Promise((resolve) => { resolveLoad = resolve; });
    const calls = installBackend({ journey: () => pending });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    expect(result.current.requestState()).toEqual({ owner: PROGRESS_TEST_USER_ID, state: null });

    const started = learner({ [LESSON]: lesson() });
    const welcomed = { ...journeyOf(0), recommended_lesson_id: "from-the-welcome" };
    act(() => result.current.applyLearnerState(started, welcomed));

    await act(async () => {
      resolveLoad({ journey: journeyOf(0), state: learner({}), persisted: true, storage_backend: "postgres" });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(result.current.journey?.recommended_lesson_id).toBe("from-the-welcome");
    expect(result.current.requestState()?.state?.lessons[LESSON]?.active_step_id).toBe(`${LESSON}--s1`);
    expect(calls).toHaveLength(1);
  });

  it("uses anonymous turn state only after a stateless offline backend answers", async () => {
    let backend: "none" | "sqlite" = "none";
    let enabled = false;
    const calls = installBackend({
      journey: () => ({
        journey: journeyOf(0),
        state: learner({}),
        persisted: backend !== "none",
        storage_backend: backend,
      }),
    });
    function Auth({ children }: { children: ReactNode }) {
      return createElement(DiversifiedAuthContext.Provider, { value: { enabled, loading: false, user: null } }, children);
    }
    const { result, rerender } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: Auth });
    expect(result.current.requestState()?.state).toBeNull();
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    act(() => result.current.applyLearnerState(learner({ [LESSON]: lesson() }), journeyOf(0)));
    expect(result.current.requestState()?.state?.lessons[LESSON]?.active_step_id).toBe(`${LESSON}--s1`);

    act(() => result.current.refreshJourney());
    await waitFor(() => expect(calls).toHaveLength(2));
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.requestState()?.state?.lessons[LESSON]?.active_step_id).toBe(`${LESSON}--s1`);
    expect(window.localStorage.length).toBe(0);

    enabled = true;
    rerender();
    expect(result.current.requestState()?.state).toBeNull();
    enabled = false;
    rerender();

    backend = "sqlite";
    act(() => result.current.refreshJourney());
    await waitFor(() => expect(calls).toHaveLength(3));
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.requestState()?.state).toBeNull();
    expect(result.current.lessonState(LESSON)).toBeNull();
    expect(calls.every((call) => call.method === "GET")).toBe(true);
  });

  it("replaces the browser copy with the merged state returned by a save", async () => {
    const serverLesson = lesson({ attempts: 3, mastered: true, status: "passed", best_score: 1 });
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: true, storage_backend: "postgres" }),
      progress: () => ({ state: learner({ [LESSON]: serverLesson }), journey: journeyOf(1), persisted: true }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    act(() => result.current.applyLearnerState(learner({ [LESSON]: lesson({ attempts: 1 }) })));
    await waitFor(() => expect(result.current.lessonState(LESSON)?.attempts).toBe(3), { timeout: 3000 });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      state: { lessons: { [LESSON]: { attempts: 1 } } },
    });
    expect(result.current.isCompleted(LESSON)).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(USER_KEY) ?? "{}")).toMatchObject({
      userId: PROGRESS_TEST_USER_ID,
      lessonStates: { [LESSON]: { attempts: 3 } },
    });
  });

  it("takes the stateless server's loaded state without uploading its cached copy", async () => {
    const local = mergeLearnerState(EMPTY, learner({ [LESSON]: lesson({ mastered: true, status: "passed" }) }));
    window.localStorage.setItem(USER_KEY, JSON.stringify({ ...local, userId: PROGRESS_TEST_USER_ID }));
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.journey?.mastered_lessons).toBe(0);
    expect(result.current.isCompleted(LESSON)).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("keeps a new learner's journey as the stateless server answered it, without a second request", async () => {
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(0), state: learner({}), persisted: false, storage_backend: "none" }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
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
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    await waitFor(() => expect(result.current.journeyStatus).toBe("error"));
    expect(result.current.journey).toBeNull();
    up = true;
    act(() => result.current.refreshJourney());
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(calls.filter((call) => call.path === "/journey")).toHaveLength(2);
    // A refresh reads current server state without posting a cached copy.
    installBackend({ journey: () => ({
      persisted: false, state: learner({}), journey: journeyOf(2), storage_backend: "none",
    }) });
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
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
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
    window.localStorage.setItem(USER_KEY, JSON.stringify({ ...local, userId: PROGRESS_TEST_USER_ID }));
    const calls = installBackend({
      journey: () => ({
        journey: journeyOf(0),
        state: learner({ [LESSON]: lesson({ attempts: 1 }) }),
        persisted: false,
        storage_backend: "none",
      }),
      preferences: (body) => ({
        state: { ...(body.session_state as LearnerCourseState), unlock_all_mode: body.unlock_all_mode },
        journey: journeyOf(0, body.unlock_all_mode === true),
        persisted: false,
      }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.unlockAllMode).toBe(false);
    await act(() => result.current.setUnlockAllMode(true));
    expect(result.current.unlockAllMode).toBe(true);
    expect(result.current.journey?.unlock_all_mode).toBe(true);
    expect(result.current.journey?.courses[0]?.unlocked).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({
      path: "/preferences",
      method: "POST",
      body: { unlock_all_mode: true, session_state: { unlock_all_mode: true, lessons: { [LESSON]: { attempts: 1 } } } },
    });
    // It is in the saved state, so a reload keeps it.
    expect(JSON.parse(window.localStorage.getItem(USER_KEY) ?? "{}")).toMatchObject({ unlockAllMode: true });

    await act(() => result.current.setUnlockAllMode(false));
    expect(result.current.unlockAllMode).toBe(false);
    expect(result.current.journey?.courses[0]?.unlocked).toBe(false);
  });

  it("goes back to what it was when the server cannot be reached", async () => {
    installBackend({});
    const { result } = renderHook(() => useCourseProgress(), { wrapper: ProgressTestAuth });
    await act(async () => {
      await expect(result.current.setUnlockAllMode(true)).rejects.toMatchObject({
        event: { kind: "provider_unavailable" },
      });
    });
    expect(result.current.unlockAllMode).toBe(false);
    expect(result.current.journey).toBeNull();
    expect(window.localStorage.getItem(USER_KEY)).toBeNull();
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
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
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
    const stored = JSON.parse(window.localStorage.getItem(USER_KEY) ?? "{}") as ProgressState;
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
    window.localStorage.setItem(USER_KEY, JSON.stringify({ ...stale, userId: PROGRESS_TEST_USER_ID }));
    const stored = learner({ [LESSON]: lesson({ mastered: true, attempts: 1, status: "passed" }) });
    const calls = installBackend({
      journey: () => ({ journey: journeyOf(1), state: stored, persisted: true, storage_backend: "sqlite" }),
      progress: (body) => ({ persisted: true, state: body.state, journey: journeyOf(1) }),
    });
    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: ProgressTestAuth });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(result.current.lessonState(LESSON)).toMatchObject({ mastered: true, attempts: 1, status: "passed" });
    expect(result.current.isCompleted(LESSON)).toBe(true);

    expect(calls).toHaveLength(1);
    expect(JSON.parse(window.localStorage.getItem(USER_KEY) ?? "{}")).toMatchObject({
      lessonStates: { [LESSON]: { mastered: true, attempts: 1 } },
    });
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


describe("account-scoped progress", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetProgressMemoryCache();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetProgressMemoryCache();
    vi.restoreAllMocks();
  });

  it("clears A's cache at sign-out, ignores legacy progress, and sends only B's progress as B", async () => {
    let userId: string | null = "user_A";
    const aKey = progressStorageKey("user_A");
    const bKey = progressStorageKey("user_B");
    const privateLesson = lesson({ attempts: 4, mastered: true });
    const privateState = { ...EMPTY, lessonStates: { [LESSON]: privateLesson } };
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(privateState));
    window.localStorage.setItem(LEGACY_PROGRESS_STORAGE_KEY, JSON.stringify({ completedUnitIds: [LESSON] }));
    // Even a copy left at B's key is invalid when it names A.
    window.localStorage.setItem(bKey, JSON.stringify({ ...privateState, userId: "user_A" }));

    const calls = installBackend({
      journey: () => ({
        journey: journeyOf(0, false, userId ?? "default"),
        state: learner({}, false, userId ?? "default"),
        persisted: true,
        storage_backend: "postgres",
      }),
      progress: (body) => ({
        persisted: true,
        state: body.state,
        journey: journeyOf(0, false, String(body.learner_id)),
      }),
    });
    function Auth({ children }: { children: ReactNode }) {
      return createElement(
        DiversifiedAuthContext.Provider,
        {
          value: {
            enabled: true,
            loading: false,
            user: userId
              ? { id: userId, email: "test@example.com", firstName: null, lastName: null }
              : null,
          },
        },
        children,
      );
    }
    const { result, rerender } = renderHook(() => useCourseProgress({ serverSync: true }), { wrapper: Auth });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    expect(window.localStorage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(LEGACY_PROGRESS_STORAGE_KEY)).toBeNull();
    expect(result.current.lessonState(LESSON)).toBeNull();
    expect(calls.every((call) => call.method === "GET")).toBe(true);

    vi.useFakeTimers();
    const oldCallback = result.current.applyLearnerState;
    act(() => oldCallback(learner({ [LESSON]: privateLesson }, false, "user_A")));
    expect(window.localStorage.getItem(aKey)).toContain('"userId":"user_A"');

    // This is the progress cleanup called by the existing sign-out form before its server action.
    act(() => clearUserProgress("user_A"));
    userId = null;
    rerender();
    act(() => {
      result.current.markCompleted(LESSON);
      oldCallback(learner({ [LESSON]: privateLesson }, false, "user_A"));
      vi.advanceTimersByTime(PROGRESS_SYNC_DELAY_MS);
    });
    expect(window.localStorage.getItem(aKey)).toBeNull();
    expect(result.current.requestState()?.state).toBeNull();
    expect(calls.every((call) => call.method === "GET")).toBe(true);

    vi.useRealTimers();
    userId = "user_B";
    rerender();
    expect(result.current.lessonState(LESSON)).toBeNull();
    expect(result.current.isCompleted(LESSON)).toBe(false);
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));
    act(() => result.current.applyLearnerState(learner({ [LESSON]: lesson({ attempts: 1 }) }, false, "user_B")));
    await waitFor(() => expect(calls.filter((call) => call.method === "POST")).toHaveLength(1), { timeout: 3000 });
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({
      learner_id: "user_B",
      state: { learner_id: "user_B", lessons: { [LESSON]: { attempts: 1, mastered: false } } },
    });
    expect(window.localStorage.getItem(bKey)).toContain('"userId":"user_B"');
    expect(window.localStorage.getItem(aKey)).toBeNull();
  });

  it("flushes debounced progress saves with keepalive: true on pagehide and visibilitychange hidden", async () => {
    const keepaliveFlags: Array<boolean | undefined> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/journey")) {
        return new Response(
          JSON.stringify({
            journey: journeyOf(0, false, PROGRESS_TEST_USER_ID),
            state: learner({}, false, PROGRESS_TEST_USER_ID),
            persisted: true,
            storage_backend: "sqlite",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.endsWith("/progress")) {
        keepaliveFlags.push(init?.keepalive);
        const parsed = JSON.parse(String(init?.body)) as { state: LearnerCourseState };
        return new Response(
          JSON.stringify({
            persisted: true,
            state: parsed.state,
            journey: journeyOf(0, false, PROGRESS_TEST_USER_ID),
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const { result } = renderHook(() => useCourseProgress({ serverSync: true }), {
      wrapper: ProgressTestAuth,
    });
    await waitFor(() => expect(result.current.journeyStatus).toBe("ready"));

    act(() => result.current.recordVisit("valuation", LESSON));
    // Flush immediately before 800ms debounce fires via visibilitychange hidden
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(keepaliveFlags).toEqual([true]);

    // Trigger another edit and flush via pagehide
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => result.current.markCompleted(LESSON));
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(keepaliveFlags).toEqual([true, true]);
  });

  it("tracks daily local streakCount and lastStudyDate and clears on clearUserProgress", () => {
    expect(advanceStreak({ streakCount: 0, lastStudyDate: null }, "2026-04-10")).toEqual({
      streakCount: 1,
      lastStudyDate: "2026-04-10",
    });
    expect(advanceStreak({ streakCount: 1, lastStudyDate: "2026-04-10" }, "2026-04-10")).toEqual({
      streakCount: 1,
      lastStudyDate: "2026-04-10",
    });
    expect(advanceStreak({ streakCount: 2, lastStudyDate: "2026-04-10" }, "2026-04-11")).toEqual({
      streakCount: 3,
      lastStudyDate: "2026-04-11",
    });
    expect(advanceStreak({ streakCount: 5, lastStudyDate: "2026-04-10" }, "2026-04-13")).toEqual({
      streakCount: 1,
      lastStudyDate: "2026-04-13",
    });

    const today = localCalendarDate();
    const { result } = renderHook(() => useCourseProgress(), { wrapper: ProgressTestAuth });
    expect(result.current.streakCount).toBe(0);
    expect(result.current.lastStudyDate).toBeNull();

    act(() => result.current.recordVisit("valuation", LESSON));
    expect(result.current.streakCount).toBe(1);
    expect(result.current.lastStudyDate).toBe(today);
    expect(window.localStorage.getItem(streakStorageKey(PROGRESS_TEST_USER_ID))).toContain(today);

    act(() => clearUserProgress(PROGRESS_TEST_USER_ID));
    expect(window.localStorage.getItem(streakStorageKey(PROGRESS_TEST_USER_ID))).toBeNull();
  });

  it("supports toggleUnit, courseProgress, overallProgress, export/import, resetProgress, and cross-tab storage sync", () => {
    const { result } = renderHook(() => useCourseProgress(), { wrapper: ProgressTestAuth });

    // Toggle on, then idempotent markCompleted, then toggle off
    act(() => result.current.toggleUnit(LESSON));
    expect(result.current.isCompleted(LESSON)).toBe(true);
    act(() => result.current.markCompleted(LESSON));
    expect(result.current.completedUnitIds.filter((id) => id === LESSON)).toHaveLength(1);

    // courseProgress + unknown slug + overallProgress
    const courseProg = result.current.courseProgress("valuation");
    expect(courseProg.total).toBeGreaterThan(0);
    expect(courseProg.completed).toBeGreaterThanOrEqual(1);
    expect(result.current.courseProgress("does-not-exist")).toEqual({
      completed: 0,
      total: 0,
      percent: 0,
    });
    const overall = result.current.overallProgress();
    expect(overall.completed).toBe(1);
    expect(overall.total).toBeGreaterThan(0);

    // Idempotent recordVisit
    act(() => result.current.recordVisit("valuation", LESSON));
    act(() => result.current.recordVisit("valuation", LESSON));
    expect(result.current.lastVisited).toEqual({ moduleSlug: "valuation", unitId: LESSON });

    // Export, reset, invalid import, valid import
    const exported = result.current.exportProgressJson();
    act(() => result.current.resetProgress());
    expect(result.current.completedUnitIds).toEqual([]);

    const bad = result.current.importProgressJson("{ not valid");
    expect(bad.ok).toBe(false);

    let restored: ReturnType<typeof result.current.importProgressJson> | null = null;
    act(() => {
      restored = result.current.importProgressJson(exported);
    });
    expect(restored).toMatchObject({ ok: true, completedCount: 1 });
    expect(result.current.isCompleted(LESSON)).toBe(true);

    // Toggle off
    act(() => result.current.toggleUnit(LESSON));
    expect(result.current.isCompleted(LESSON)).toBe(false);

    // Cross-tab StorageEvent: update when clean, then clear on null newValue
    resetProgressMemoryCache();
    const fresh = renderHook(() => useCourseProgress(), { wrapper: ProgressTestAuth });
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: USER_KEY,
          newValue: JSON.stringify({
            userId: PROGRESS_TEST_USER_ID,
            completedUnitIds: [LESSON],
            lastVisited: null,
            lessonStates: {},
            unlockAllMode: false,
          }),
        }),
      );
    });
    expect(fresh.result.current.isCompleted(LESSON)).toBe(true);

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: USER_KEY, newValue: null }));
    });
    expect(fresh.result.current.isCompleted(LESSON)).toBe(false);
  });
});
