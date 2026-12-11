"use client";

// The learner's saved progress (SPEC 7.2): completed lessons, the last lesson visited, the Unlock All preference,
// and the per-lesson course state (step statuses, interaction counts, attempts, best score, mastery) that the
// course API reads and returns. It lives in localStorage under PROGRESS_STORAGE_KEY; the legacy v1 key is read once
// and kept. The learner's journey (v2 SPEC 6.3, 9.4: what is open, mastered and next) is the server's to work out
// and is kept beside it in memory, never in localStorage.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { fetchJourney, saveProgress, setPreferences } from "@/lib/course/api";
import {
  LearnerCourseStateSchema,
  LessonProgressSchema,
  type CourseJourneySummary,
  type LearnerCourseState,
  type LessonProgress,
} from "@/lib/a2ui/schemas";
import { getCourseBySlug, getTotalUnitCount, LEGACY_UNIT_IDS } from "./curriculum";

export const PROGRESS_STORAGE_KEY = "diversified-progress-v2";
/** The first version's key: read when there is no v2 state yet, and never written or removed. */
export const LEGACY_PROGRESS_STORAGE_KEY = "diversified-progress-v1";
export const PROGRESS_EXPORT_FORMAT = "diversified-progress";
export const PROGRESS_VERSION = 2;
export const DEFAULT_LEARNER_ID = "default";

export type LastVisited = { moduleSlug: string; unitId: string };

export type ProgressState = {
  version: typeof PROGRESS_VERSION;
  completedUnitIds: readonly string[];
  lastVisited: LastVisited | null;
  /** The course API's LessonProgress of every lesson the learner opened, by lesson id. */
  lessonStates: Readonly<Record<string, LessonProgress>>;
  /** Unlock All / Jump Ahead (v2 SPEC 6.3): every lesson is open, whatever the learner has mastered. */
  unlockAllMode: boolean;
};

const EMPTY_STATE: ProgressState = {
  version: PROGRESS_VERSION,
  completedUnitIds: [],
  lastVisited: null,
  lessonStates: {},
  unlockAllMode: false,
};

const LastVisitedSchema = z.object({ moduleSlug: z.string().min(1), unitId: z.string().min(1) });

/** A saved or imported v2 state. Unknown keys are dropped; a bad lesson entry fails the whole state. */
export const ProgressStateSchema = z.object({
  version: z.literal(PROGRESS_VERSION).default(PROGRESS_VERSION),
  completedUnitIds: z.array(z.string()).default([]),
  lastVisited: LastVisitedSchema.nullable().default(null),
  lessonStates: z.record(z.string(), LessonProgressSchema).default({}),
  unlockAllMode: z.boolean().default(false),
});

/** The v1 state: completed unit ids and the last visit, nothing else. */
const LegacyStateSchema = z.object({
  completedUnitIds: z.array(z.unknown()).default([]),
  lastVisited: z.unknown().optional(),
});

/** What exportProgressJson writes and importProgressJson reads back. */
export const ProgressExportSchema = z.object({
  format: z.literal(PROGRESS_EXPORT_FORMAT),
  version: z.literal(PROGRESS_VERSION),
  exportedAt: z.string(),
  progress: ProgressStateSchema,
});

export type ImportResult = { ok: true; lessonCount: number; completedCount: number } | { ok: false; error: string };

function unique(ids: readonly string[]): string[] {
  return Array.from(new Set(ids));
}

/** Maps an id of the earlier hand-written syllabus to the lesson at its place; other ids are kept as they are. */
export function migrateUnitId(id: string): string {
  return LEGACY_UNIT_IDS[id] ?? id;
}

/** The v1 state as a v2 state: unit ids mapped to lesson ids, the last visit kept when it is well formed. */
export function migrateLegacyState(raw: unknown): ProgressState {
  const parsed = LegacyStateSchema.safeParse(raw);
  if (!parsed.success) return EMPTY_STATE;
  const ids = parsed.data.completedUnitIds.filter((id): id is string => typeof id === "string");
  const visited = LastVisitedSchema.safeParse(parsed.data.lastVisited);
  return {
    version: PROGRESS_VERSION,
    completedUnitIds: unique(ids.map(migrateUnitId)),
    lastVisited: visited.success
      ? { moduleSlug: visited.data.moduleSlug, unitId: migrateUnitId(visited.data.unitId) }
      : null,
    lessonStates: {},
    unlockAllMode: false,
  };
}

function parseStored(raw: string | null): ProgressState | null {
  if (!raw) return null;
  try {
    const parsed = ProgressStateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function parseLegacy(raw: string | null): ProgressState | null {
  if (!raw) return null;
  try {
    return migrateLegacyState(JSON.parse(raw));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The store: one snapshot shared by every hook, kept referentially stable for useSyncExternalStore.
// ---------------------------------------------------------------------------

const listeners = new Set<() => void>();
let cachedKey: string | undefined = undefined;
let cachedState: ProgressState = EMPTY_STATE;

function readSnapshot(): ProgressState {
  if (typeof window === "undefined") return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    const legacy = raw === null ? window.localStorage.getItem(LEGACY_PROGRESS_STORAGE_KEY) : null;
    const key = `${raw ?? ""}\u0000${legacy ?? ""}`;
    if (key === cachedKey) return cachedState;
    cachedKey = key;
    cachedState = parseStored(raw) ?? parseLegacy(legacy) ?? EMPTY_STATE;
    return cachedState;
  } catch {
    return cachedState;
  }
}

function emit(): void {
  for (const listener of Array.from(listeners)) listener();
}

function commitState(next: ProgressState): void {
  cachedState = next;
  const serialized = JSON.stringify(next);
  cachedKey = `${serialized}\u0000`;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, serialized);
    } catch {
      // Storage blocked: keep the in-memory state for this session.
    }
  }
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === PROGRESS_STORAGE_KEY || event.key === LEGACY_PROGRESS_STORAGE_KEY) {
      cachedKey = undefined;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Test-only: forget the cached snapshot, the journey and the server sync between tests. */
export function resetProgressMemoryCache(): void {
  cachedKey = undefined;
  cachedState = EMPTY_STATE;
  serverSync.enabled = false;
  serverSync.reachable = false;
  serverSync.started = false;
  if (serverSync.timer !== null) clearTimeout(serverSync.timer);
  serverSync.timer = null;
  journeyVersion += 1; // an answer still on its way is dropped
  journeySnapshot = NO_JOURNEY;
}

// ---------------------------------------------------------------------------
// The course API's LearnerCourseState, built from and merged into the saved state.
// ---------------------------------------------------------------------------

/** The state the course API reads (session_state): the saved lessons, the last lesson visited and Unlock All. */
export function learnerStateOf(state: ProgressState): LearnerCourseState {
  return {
    schema_version: 1,
    learner_id: DEFAULT_LEARNER_ID,
    lessons: { ...state.lessonStates },
    last_lesson_id: state.lastVisited?.unitId ?? null,
    unlock_all_mode: state.unlockAllMode,
  };
}

/** Which of two records of a lesson to keep: the mastered one, then the one with more attempts, then `next`. */
function newerLesson(current: LessonProgress | undefined, next: LessonProgress): LessonProgress {
  if (!current) return next;
  if (current.mastered && !next.mastered) return current;
  if (next.mastered && !current.mastered) return next;
  if (current.attempts > next.attempts) return current;
  return next;
}

/**
 * The saved state after a course API response: its lessons replace the saved ones (`prefer: "incoming"`) or
 * only fill gaps and newer attempts (`prefer: "newer"`, for a server copy); a mastered lesson counts as completed.
 * Unlock All is left as it is: only the learner's toggle and the server's stored copy change it.
 */
export function mergeLearnerState(
  state: ProgressState,
  incoming: LearnerCourseState,
  prefer: "incoming" | "newer" = "incoming",
): ProgressState {
  const lessonStates: Record<string, LessonProgress> = { ...state.lessonStates };
  for (const [lessonId, lesson] of Object.entries(incoming.lessons)) {
    lessonStates[lessonId] = prefer === "incoming" ? lesson : newerLesson(lessonStates[lessonId], lesson);
  }
  const mastered = Object.values(lessonStates)
    .filter((lesson) => lesson.mastered)
    .map((lesson) => lesson.lesson_id);
  return {
    ...state,
    completedUnitIds: unique([...state.completedUnitIds, ...mastered]),
    lessonStates,
  };
}

/** The JSON that exportProgressJson writes. */
export function serializeProgress(state: ProgressState, exportedAt: string): string {
  return JSON.stringify(
    { format: PROGRESS_EXPORT_FORMAT, version: PROGRESS_VERSION, exportedAt, progress: state },
    null,
    2,
  );
}

/**
 * Reads exported progress back. Accepts the export file, a bare v2 state, a v1 state or the course API's
 * LearnerCourseState; anything else is refused with a reason and the saved progress is left alone.
 */
export function parseProgressJson(raw: string): { ok: true; state: ProgressState } | { ok: false; error: string } {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "That file does not hold Diversified progress." };
  }
  const record = value as Record<string, unknown>;
  if ("format" in record) {
    const parsed = ProgressExportSchema.safeParse(value);
    return parsed.success
      ? { ok: true, state: parsed.data.progress }
      : { ok: false, error: "That progress export is damaged or from another version." };
  }
  if ("lessonStates" in record) {
    const parsed = ProgressStateSchema.safeParse(value);
    return parsed.success ? { ok: true, state: parsed.data } : { ok: false, error: "That progress file is damaged." };
  }
  if ("lessons" in record) {
    const parsed = LearnerCourseStateSchema.safeParse(value);
    return parsed.success
      ? {
          ok: true,
          state: { ...mergeLearnerState(EMPTY_STATE, parsed.data), unlockAllMode: parsed.data.unlock_all_mode },
        }
      : { ok: false, error: "That course state is damaged." };
  }
  if ("completedUnitIds" in record) {
    return { ok: true, state: migrateLegacyState(value) };
  }
  return { ok: false, error: "That file does not hold Diversified progress." };
}

// ---------------------------------------------------------------------------
// The learner's journey (v2 SPEC 6.3, 9.4): every course and lesson in order, open or locked, mastered or not, and
// the lesson to take next. One rule decides what is open, and it is the server's (ragbot.course.state), so the
// journey is never worked out here. It comes with GET /api/course/journey, with every lesson_state frame, and with
// the answers to POST /api/course/progress and /preferences, which work it out from this browser's state when the
// server keeps none.
// ---------------------------------------------------------------------------

/** idle: not asked for yet; loading: on its way; ready: `journey` is the latest; error: the server did not answer. */
export type JourneyStatus = "idle" | "loading" | "ready" | "error";
type JourneySnapshot = { journey: CourseJourneySummary | null; status: JourneyStatus };

const NO_JOURNEY: JourneySnapshot = { journey: null, status: "idle" };
const journeyListeners = new Set<() => void>();
let journeySnapshot: JourneySnapshot = NO_JOURNEY;
/** Counts the journeys applied: an answer asked for before a newer journey arrived is dropped. */
let journeyVersion = 0;

function setJourneySnapshot(next: JourneySnapshot): void {
  journeySnapshot = next;
  for (const listener of Array.from(journeyListeners)) listener();
}

function applyJourney(journey: CourseJourneySummary): void {
  journeyVersion += 1;
  setJourneySnapshot({ journey, status: "ready" });
}

function setJourneyStatus(status: JourneyStatus): void {
  if (journeySnapshot.status !== status) setJourneySnapshot({ journey: journeySnapshot.journey, status });
}

function subscribeJourney(listener: () => void): () => void {
  journeyListeners.add(listener);
  return () => {
    journeyListeners.delete(listener);
  };
}

function readJourney(): JourneySnapshot {
  return journeySnapshot;
}

function readNoJourney(): JourneySnapshot {
  return NO_JOURNEY;
}

// ---------------------------------------------------------------------------
// Server sync (v2 SPEC 9.4). GET /api/course/journey answers the learner's journey and whether the server keeps
// progress (RAGBOT_STATE_DB or Postgres). When it does, the saved state is merged with the server's once and every
// change is posted back in the background. When it does not, this browser's state is the only copy: the same post
// stores nothing, and answers the journey of the state it was sent.
// ---------------------------------------------------------------------------

/** How long a change waits before it is posted, so that changes in quick succession go out as one save. */
export const PROGRESS_SYNC_DELAY_MS = 800;
const serverSync: {
  /** The server keeps progress. */
  enabled: boolean;
  /** The server answered the journey: posts reach it. */
  reachable: boolean;
  started: boolean;
  timer: ReturnType<typeof setTimeout> | null;
} = { enabled: false, reachable: false, started: false, timer: null };

/** Posts the saved state now: the server stores it when it keeps progress, and answers its journey either way. */
function postState(): Promise<void> {
  const version = journeyVersion;
  return saveProgress(learnerStateOf(readSnapshot())).then((response) => {
    if (response.journey && version === journeyVersion) applyJourney(response.journey);
  });
}

function scheduleServerSave(): void {
  if (!serverSync.reachable) return;
  if (serverSync.timer !== null) clearTimeout(serverSync.timer);
  serverSync.timer = setTimeout(() => {
    serverSync.timer = null;
    void postState().catch(() => undefined);
  }, PROGRESS_SYNC_DELAY_MS);
}

/** Drops the save that is waiting to be posted, if one is: the server already holds what it would send. */
function cancelServerSave(): void {
  if (serverSync.timer === null) return;
  clearTimeout(serverSync.timer);
  serverSync.timer = null;
}

function hasLearnerProgress(state: ProgressState): boolean {
  return state.unlockAllMode || Object.keys(state.lessonStates).length > 0;
}

/**
 * Starts the server sync once per page; failures leave the local progress as it is. A cleanup before the first
 * answer (a remount, or React's development double effect) lets the next start ask again.
 */
export function startProgressServerSync(): () => void {
  if (serverSync.started || typeof window === "undefined") return () => undefined;
  serverSync.started = true;
  const controller = new AbortController();
  let answered = false;
  setJourneyStatus("loading");
  void fetchJourney(controller.signal)
    .then((response) => {
      if (controller.signal.aborted) return;
      answered = true;
      serverSync.reachable = true;
      serverSync.enabled = response.persisted;
      const local = readSnapshot();
      if (response.persisted) {
        // The server's copy: its lessons fill gaps and newer attempts, and its Unlock All is the learner's.
        commitState({
          ...mergeLearnerState(local, response.state, "newer"),
          unlockAllMode: response.state.unlock_all_mode,
        });
        applyJourney(response.journey);
        scheduleServerSave();
      } else if (hasLearnerProgress(local)) {
        // The server keeps nothing, so its journey is a new learner's: ask for the journey of this browser's state.
        void postState().catch(() => setJourneyStatus("error"));
      } else {
        applyJourney(response.journey);
      }
    })
    .catch(() => {
      if (controller.signal.aborted) return;
      answered = true;
      setJourneyStatus("error");
    });
  return () => {
    controller.abort();
    if (!answered) {
      serverSync.started = false;
      setJourneyStatus(journeySnapshot.journey ? "ready" : "idle");
    }
  };
}

/** Asks for the journey again (a retry after an error): the first ask when none answered, else a post of the state. */
export function refreshJourney(): void {
  if (!serverSync.reachable) {
    serverSync.started = false;
    startProgressServerSync();
    return;
  }
  setJourneyStatus("loading");
  void postState()
    .then(() => setJourneyStatus(journeySnapshot.journey ? "ready" : "error"))
    .catch(() => setJourneyStatus("error"));
}

function update(next: ProgressState): void {
  commitState(next);
  scheduleServerSave();
}

/**
 * Turns Unlock All on or off (v2 SPEC 6.3): saved here at once, then sent to POST /api/course/preferences with this
 * browser's state, which answers the journey that follows from it (and stores it when the server keeps progress).
 * When the server refuses or cannot be reached the preference goes back to what it was, and the error is thrown.
 */
export async function setUnlockAllMode(on: boolean): Promise<void> {
  const before = readSnapshot().unlockAllMode;
  if (before !== on) commitState({ ...readSnapshot(), unlockAllMode: on });
  try {
    const response = await setPreferences({ unlock_all_mode: on, session_state: learnerStateOf(readSnapshot()) });
    serverSync.reachable = true;
    const current = readSnapshot();
    if (current.unlockAllMode !== response.state.unlock_all_mode) {
      commitState({ ...current, unlockAllMode: response.state.unlock_all_mode });
    }
    applyJourney(response.journey);
  } catch (error) {
    const current = readSnapshot();
    if (current.unlockAllMode !== before) commitState({ ...current, unlockAllMode: before });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------

export type CourseProgress = ReturnType<typeof useCourseProgress>;

export function useCourseProgress(options: { serverSync?: boolean } = {}) {
  const state = useSyncExternalStore(subscribe, readSnapshot, () => EMPTY_STATE);
  const journeyState = useSyncExternalStore(subscribeJourney, readJourney, readNoJourney);
  const syncWithServer = options.serverSync ?? false;

  useEffect(() => {
    if (!syncWithServer) return;
    return startProgressServerSync();
  }, [syncWithServer]);

  const isCompleted = useCallback(
    (unitId: string): boolean => state.completedUnitIds.includes(unitId),
    [state.completedUnitIds],
  );

  const toggleUnit = useCallback((unitId: string) => {
    const current = readSnapshot();
    const exists = current.completedUnitIds.includes(unitId);
    const nextIds = exists
      ? current.completedUnitIds.filter((id) => id !== unitId)
      : [...current.completedUnitIds, unitId];
    update({ ...current, completedUnitIds: nextIds });
  }, []);

  const markCompleted = useCallback((unitId: string) => {
    const current = readSnapshot();
    if (current.completedUnitIds.includes(unitId)) return;
    update({ ...current, completedUnitIds: [...current.completedUnitIds, unitId] });
  }, []);

  const recordVisit = useCallback((moduleSlug: string, unitId: string) => {
    const current = readSnapshot();
    if (current.lastVisited?.moduleSlug === moduleSlug && current.lastVisited?.unitId === unitId) {
      return;
    }
    update({ ...current, lastVisited: { moduleSlug, unitId } });
  }, []);

  /** The saved course state of one lesson, if the learner has opened it. */
  const lessonState = useCallback(
    (lessonId: string): LessonProgress | null => state.lessonStates[lessonId] ?? null,
    [state.lessonStates],
  );

  /** The state to send as session_state; read at call time, so it is never stale. */
  const learnerState = useCallback((): LearnerCourseState => learnerStateOf(readSnapshot()), []);

  /**
   * Saves the state a course API response returned (lesson_state frame, grade response), and the journey that came
   * with it, if one did. `persisted` says the server stored that state before it answered (a graded test): it is
   * kept here at once and nothing is posted back for it, not even a save an earlier change was still waiting to
   * make, because the server worked the state out from the one this browser sent it and so holds all of it.
   * Without it (a server that keeps no progress, or one that predates the flag) the state is posted as before.
   */
  const applyLearnerState = useCallback(
    (incoming: LearnerCourseState, journey?: CourseJourneySummary, options?: { persisted?: boolean }) => {
      if (journey) applyJourney(journey);
      const next = mergeLearnerState(readSnapshot(), incoming);
      if (!options?.persisted) {
        update(next);
        return;
      }
      commitState(next);
      cancelServerSave();
    },
    [],
  );

  const courseProgress = useCallback(
    (slug: string): { completed: number; total: number; percent: number } => {
      const course = getCourseBySlug(slug);
      if (!course || course.units.length === 0) {
        return { completed: 0, total: 0, percent: 0 };
      }
      const completed = course.units.filter((u) => state.completedUnitIds.includes(u.id)).length;
      const total = course.units.length;
      return { completed, total, percent: Math.round((completed / total) * 100) };
    },
    [state.completedUnitIds],
  );

  const overallProgress = useCallback((): { completed: number; total: number; percent: number } => {
    const total = getTotalUnitCount();
    const completed = state.completedUnitIds.length;
    return {
      completed,
      total,
      percent: total === 0 ? 0 : Math.min(100, Math.round((completed / total) * 100)),
    };
  }, [state.completedUnitIds.length]);

  const resetProgress = useCallback(() => {
    update(EMPTY_STATE);
  }, []);

  /** The whole saved progress as a JSON file body. */
  const exportProgressJson = useCallback(
    (): string => serializeProgress(readSnapshot(), new Date().toISOString()),
    [],
  );

  /** Replaces the saved progress with an exported file's; a file that does not validate changes nothing. */
  const importProgressJson = useCallback((raw: string): ImportResult => {
    const parsed = parseProgressJson(raw);
    if (!parsed.ok) return parsed;
    update(parsed.state);
    return {
      ok: true,
      lessonCount: Object.keys(parsed.state.lessonStates).length,
      completedCount: parsed.state.completedUnitIds.length,
    };
  }, []);

  return {
    completedUnitIds: state.completedUnitIds,
    lastVisited: state.lastVisited,
    lessonStates: state.lessonStates,
    /** Unlock All / Jump Ahead is on: every lesson is open. */
    unlockAllMode: state.unlockAllMode,
    /** Turns Unlock All on or off; rejects (and changes nothing) when the server cannot be reached. */
    setUnlockAllMode,
    /** The learner's journey as the server last worked it out, or null before it answers (needs `serverSync`). */
    journey: journeyState.journey,
    journeyStatus: journeyState.status,
    /** Asks the server for the journey again, e.g. after an error. */
    refreshJourney,
    isCompleted,
    toggleUnit,
    markCompleted,
    recordVisit,
    lessonState,
    learnerState,
    applyLearnerState,
    courseProgress,
    overallProgress,
    resetProgress,
    exportProgressJson,
    importProgressJson,
  };
}
