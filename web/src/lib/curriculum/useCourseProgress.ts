"use client";

// The learner's saved progress (SPEC 7.2): completed lessons, the last lesson visited, and the per-lesson
// course state (step statuses, interaction counts, attempts, best score, mastery) that the course API reads
// and returns. It lives in localStorage under PROGRESS_STORAGE_KEY; the legacy v1 key is read once and kept.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { fetchProgress, saveProgress } from "@/lib/course/api";
import {
  LearnerCourseStateSchema,
  LessonProgressSchema,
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
};

const EMPTY_STATE: ProgressState = {
  version: PROGRESS_VERSION,
  completedUnitIds: [],
  lastVisited: null,
  lessonStates: {},
};

const LastVisitedSchema = z.object({ moduleSlug: z.string().min(1), unitId: z.string().min(1) });

/** A saved or imported v2 state. Unknown keys are dropped; a bad lesson entry fails the whole state. */
export const ProgressStateSchema = z.object({
  version: z.literal(PROGRESS_VERSION).default(PROGRESS_VERSION),
  completedUnitIds: z.array(z.string()).default([]),
  lastVisited: LastVisitedSchema.nullable().default(null),
  lessonStates: z.record(z.string(), LessonProgressSchema).default({}),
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

/** Test-only: forget the cached snapshot and the server sync between tests. */
export function resetProgressMemoryCache(): void {
  cachedKey = undefined;
  cachedState = EMPTY_STATE;
  serverSync.enabled = false;
  serverSync.started = false;
  if (serverSync.timer !== null) clearTimeout(serverSync.timer);
  serverSync.timer = null;
}

// ---------------------------------------------------------------------------
// The course API's LearnerCourseState, built from and merged into the saved state.
// ---------------------------------------------------------------------------

/** The state the course API reads (session_state): the saved lessons and the last lesson visited. */
export function learnerStateOf(state: ProgressState): LearnerCourseState {
  return {
    schema_version: 1,
    learner_id: DEFAULT_LEARNER_ID,
    lessons: { ...state.lessonStates },
    last_lesson_id: state.lastVisited?.unitId ?? null,
    unlock_all_mode: false,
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
      ? { ok: true, state: mergeLearnerState(EMPTY_STATE, parsed.data) }
      : { ok: false, error: "That course state is damaged." };
  }
  if ("completedUnitIds" in record) {
    return { ok: true, state: migrateLegacyState(value) };
  }
  return { ok: false, error: "That file does not hold Diversified progress." };
}

// ---------------------------------------------------------------------------
// Optional server sync: when GET /api/course/progress says the server keeps progress (RAGBOT_STATE_DB), the
// saved state is merged with the server's once, then every change is posted back in the background.
// ---------------------------------------------------------------------------

const SYNC_DELAY_MS = 800;
const serverSync: { enabled: boolean; started: boolean; timer: ReturnType<typeof setTimeout> | null } = {
  enabled: false,
  started: false,
  timer: null,
};

function scheduleServerSave(): void {
  if (!serverSync.enabled) return;
  if (serverSync.timer !== null) clearTimeout(serverSync.timer);
  serverSync.timer = setTimeout(() => {
    serverSync.timer = null;
    void saveProgress(learnerStateOf(readSnapshot())).catch(() => undefined);
  }, SYNC_DELAY_MS);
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
  void fetchProgress(DEFAULT_LEARNER_ID, controller.signal)
    .then((response) => {
      if (controller.signal.aborted) return;
      answered = true;
      if (!response.persisted) return;
      serverSync.enabled = true;
      commitState(mergeLearnerState(readSnapshot(), response.state, "newer"));
      scheduleServerSave();
    })
    .catch(() => {
      if (!controller.signal.aborted) answered = true;
    });
  return () => {
    controller.abort();
    if (!answered) serverSync.started = false;
  };
}

function update(next: ProgressState): void {
  commitState(next);
  scheduleServerSave();
}

// ---------------------------------------------------------------------------
// The hook
// ---------------------------------------------------------------------------

export type CourseProgress = ReturnType<typeof useCourseProgress>;

export function useCourseProgress(options: { serverSync?: boolean } = {}) {
  const state = useSyncExternalStore(subscribe, readSnapshot, () => EMPTY_STATE);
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

  /** Saves the state a course API response returned (lesson_state frame, grade response). */
  const applyLearnerState = useCallback((incoming: LearnerCourseState) => {
    update(mergeLearnerState(readSnapshot(), incoming));
  }, []);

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
