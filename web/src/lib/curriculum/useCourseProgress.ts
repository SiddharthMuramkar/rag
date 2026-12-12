"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { fetchJourney, saveProgress, setPreferences } from "@/lib/course/api";
import { clearCourseSessionStorage } from "@/lib/course/useCourseSession";
import type { LearnerStateStore } from "@/lib/course/types";
import {
  LearnerCourseStateSchema,
  LessonProgressSchema,
  type CourseJourneySummary,
  type LearnerCourseState,
  type LessonProgress,
} from "@/lib/a2ui/schemas";
import { findLesson, getCourseBySlug, getTotalUnitCount, LEGACY_UNIT_IDS } from "./curriculum";

export const PROGRESS_STORAGE_KEY = "diversified-progress-v2";
/** Unscoped keys from releases predating per-user progress. */
export const LEGACY_PROGRESS_STORAGE_KEY = "diversified-progress-v1";
export const PROGRESS_EXPORT_FORMAT = "diversified-progress";
export const PROGRESS_VERSION = 2;
export const DEFAULT_LEARNER_ID = "default";
export const STREAK_STORAGE_PREFIX = "course-streak:v1:";

export type StreakSnapshot = {
  streakCount: number;
  lastStudyDate: string | null;
};

const EMPTY_STREAK: StreakSnapshot = { streakCount: 0, lastStudyDate: null };

const StreakSchema = z.object({
  streakCount: z.number().int().nonnegative(),
  lastStudyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export function streakStorageKey(userId: string | null): string {
  return `${STREAK_STORAGE_PREFIX}${userId ?? "anonymous"}`;
}

/** Local calendar date (`YYYY-MM-DD`) used for daily local study streaks. */
export function localCalendarDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function previousIsoDate(isoDate: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** Advances a daily study streak when the learner studies on `today` (`YYYY-MM-DD`). */
export function advanceStreak(current: StreakSnapshot, today: string): StreakSnapshot {
  if (current.lastStudyDate === today) {
    return current.streakCount >= 1 ? current : { streakCount: 1, lastStudyDate: today };
  }
  const yesterday = previousIsoDate(today);
  if (yesterday && current.lastStudyDate === yesterday) {
    return { streakCount: current.streakCount + 1, lastStudyDate: today };
  }
  return { streakCount: 1, lastStudyDate: today };
}

function readStoredStreak(userId: string | null): StreakSnapshot {
  if (typeof window === "undefined") return EMPTY_STREAK;
  try {
    const raw = window.localStorage.getItem(streakStorageKey(userId));
    if (!raw) return EMPTY_STREAK;
    const parsed = StreakSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : EMPTY_STREAK;
  } catch {
    return EMPTY_STREAK;
  }
}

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
  userId: z.string().optional(),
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

export function progressStorageKey(userId: string): string {
  return `course-progress:v2:${userId}`;
}

function deleteLegacyProgress(): void {
  try {
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_PROGRESS_STORAGE_KEY);
  } catch {
    // Progress storage may be disabled in this browser.
  }
}

const StoredProgressSchema = ProgressStateSchema.extend({ userId: z.string() });

function parseStored(raw: string | null, userId: string): ProgressState {
  try {
    const parsed = StoredProgressSchema.safeParse(JSON.parse(raw ?? "null"));
    if (parsed.success && parsed.data.userId === userId) {
      return ProgressStateSchema.parse(parsed.data);
    }
  } catch {
    // An invalid cache is treated as empty.
  }
  return EMPTY_STATE;
}

/** The state the course API reads (session_state): the saved lessons, the last lesson visited and Unlock All. */
export function learnerStateOf(state: ProgressState, userId = DEFAULT_LEARNER_ID): LearnerCourseState {
  return {
    schema_version: 1,
    learner_id: userId,
    lessons: { ...state.lessonStates },
    last_lesson_id: state.lastVisited?.unitId ?? null,
    unlock_all_mode: state.unlockAllMode,
  };
}

/** Apply the lesson states in a partial turn response before the next authoritative save. */
export function mergeLearnerState(state: ProgressState, incoming: LearnerCourseState): ProgressState {
  const lessonStates = { ...state.lessonStates, ...incoming.lessons };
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
export function serializeProgress(state: ProgressState, exportedAt: string, userId?: string): string {
  return JSON.stringify(
    { format: PROGRESS_EXPORT_FORMAT, version: PROGRESS_VERSION, exportedAt, userId, progress: state },
    null,
    2,
  );
}

/**
 * Reads exported progress back. Accepts the export file, a bare v2 state, a v1 state or the course API's
 * LearnerCourseState; anything else is refused with a reason and the saved progress is left alone.
 */
export function parseProgressJson(
  raw: string,
  userId?: string | null,
): { ok: true; state: ProgressState } | { ok: false; error: string } {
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
  const nested = record.progress;
  const nestedOwner = nested && typeof nested === "object" && "userId" in nested ? nested.userId : undefined;
  const owners = [record.userId, record.learner_id, nestedOwner];
  if (userId !== undefined && owners.some((owner) => owner !== undefined && owner !== userId)) {
    return { ok: false, error: "This progress file belongs to a different account." };
  }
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

export type JourneyStatus = "idle" | "loading" | "ready" | "error";
type JourneySnapshot = { journey: CourseJourneySummary | null; status: JourneyStatus };

const NO_JOURNEY: JourneySnapshot = { journey: null, status: "idle" };
export const PROGRESS_SYNC_DELAY_MS = 800;

function progressFromServer(state: LearnerCourseState): ProgressState {
  const visited = findLesson(state.last_lesson_id);
  return {
    ...mergeLearnerState(EMPTY_STATE, state),
    lastVisited: visited ? { moduleSlug: visited.course.slug, unitId: visited.unit.id } : null,
    unlockAllMode: state.unlock_all_mode,
  };
}

class ProgressSession {
  private state: ProgressState | undefined;
  private streak: StreakSnapshot | undefined;
  private journey: JourneySnapshot = NO_JOURNEY;
  private readonly listeners = new Set<() => void>();
  private readonly controller = new AbortController();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private loading: AbortController | null = null;
  private subscribers = 0;
  private reachable = false;
  private anonymousStateless = false;
  private revision = 0;
  private requestVersion = 0;
  private dirty = false;
  private savingPreference = false;

  constructor(private readonly userId: string | null) {}

  readSnapshot = (): ProgressState => {
    if (this.state !== undefined) return this.state;
    if (!this.userId || typeof window === "undefined") return EMPTY_STATE;
    try {
      this.state = parseStored(window.localStorage.getItem(progressStorageKey(this.userId)), this.userId);
    } catch {
      this.state = EMPTY_STATE;
    }
    return this.state;
  };

  readStreak = (): StreakSnapshot => {
    if (this.streak !== undefined) return this.streak;
    if (!this.userId || typeof window === "undefined") return EMPTY_STREAK;
    this.streak = readStoredStreak(this.userId);
    return this.streak;
  };

  readJourney = (): JourneySnapshot => this.journey;

  isOpen = (): boolean => !this.controller.signal.aborted;

  subscribe = (listener: () => void): (() => void) => {
    const wasEmpty = this.listeners.size === 0;
    this.listeners.add(listener);
    if (wasEmpty) {
      window.addEventListener("storage", this.onStorage);
      window.addEventListener("pagehide", this.onPageHide);
      document.addEventListener("visibilitychange", this.onVisibilityChange);
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        window.removeEventListener("storage", this.onStorage);
        window.removeEventListener("pagehide", this.onPageHide);
        document.removeEventListener("visibilitychange", this.onVisibilityChange);
      }
    };
  };

  private onPageHide = (): void => {
    this.flushPendingSave();
  };

  private onVisibilityChange = (): void => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      this.flushPendingSave();
    }
  };

  flushPendingSave(): void {
    if (this.timer === null || !this.userId || !this.reachable || this.savingPreference || !this.isOpen()) {
      return;
    }
    this.cancelSave();
    const state = this.getRequestState()?.state;
    if (!state) return;
    void saveProgress(state, undefined, { keepalive: true }).catch(() => undefined);
  }

  recordStudyActivity(now: Date = new Date()): void {
    if (this.controller.signal.aborted || typeof window === "undefined") return;
    const current = this.readStreak();
    const next = advanceStreak(current, localCalendarDate(now));
    if (next.streakCount === current.streakCount && next.lastStudyDate === current.lastStudyDate) {
      return;
    }
    this.streak = next;
    if (this.userId) {
      try {
        window.localStorage.setItem(streakStorageKey(this.userId), JSON.stringify(next));
      } catch {
        // Keep session usable if storage is disabled.
      }
    }
    this.emit();
  }

  private onStorage = (event: StorageEvent): void => {
    if (!this.userId || (event.key !== null && event.key !== progressStorageKey(this.userId))) return;
    if (event.newValue === null) {
      clearUserProgress(this.userId);
      return;
    }
    if (this.controller.signal.aborted || this.dirty) return;
    this.revision += 1;
    this.state = parseStored(event.newValue, this.userId);
    this.emit();
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private commit(next: ProgressState): void {
    if (this.controller.signal.aborted) return;
    this.revision += 1;
    this.state = next;
    if (this.userId) {
      try {
        window.localStorage.setItem(progressStorageKey(this.userId), JSON.stringify({ ...next, userId: this.userId }));
      } catch {
        // Keep this signed-in session usable when progress storage is blocked.
      }
    }
    this.emit();
  }

  private setJourney(status: JourneyStatus, journey = this.journey.journey): void {
    if (this.controller.signal.aborted) return;
    this.journey = { journey, status };
    this.emit();
  }

  private requireOwner(state: LearnerCourseState, journey?: CourseJourneySummary | null): void {
    if (state.learner_id !== this.userId || (journey && journey.learner_id !== this.userId)) {
      throw new Error("The course backend returned progress for a different account.");
    }
  }

  private accept(state: LearnerCourseState, journey?: CourseJourneySummary | null): void {
    this.requireOwner(state, journey);
    this.dirty = false;
    this.reachable = true;
    this.commit(progressFromServer(state));
    if (journey) this.setJourney("ready", journey);
  }

  getLearnerState = (): LearnerCourseState =>
    learnerStateOf(this.readSnapshot(), this.userId ?? DEFAULT_LEARNER_ID);

  getRequestState(allowStatelessAnonymous = false): ReturnType<NonNullable<LearnerStateStore["getForRequest"]>> {
    if (this.controller.signal.aborted) return null;
    const includeState = this.userId ? this.reachable : allowStatelessAnonymous && this.anonymousStateless;
    return {
      owner: this.userId ?? undefined,
      state: includeState ? this.getLearnerState() : null,
    };
  }

  private cancelSave(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private scheduleSave(): void {
    if (!this.userId || !this.reachable || this.savingPreference || !this.isOpen()) return;
    this.cancelSave();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.postState().catch(() => undefined);
    }, PROGRESS_SYNC_DELAY_MS);
  }

  private async postState(): Promise<void> {
    if (!this.userId) return;
    const state = this.getRequestState()?.state;
    if (!state) return;
    const version = ++this.requestVersion;
    const revision = this.revision;
    const response = await saveProgress(state, this.controller.signal);
    if (this.controller.signal.aborted || version !== this.requestVersion || revision !== this.revision) return;
    this.accept(response.state, response.journey);
  }

  update(next: ProgressState): void {
    this.dirty = true;
    this.commit(next);
    this.scheduleSave();
  }

  applyLearnerState = (
    incoming: LearnerCourseState,
    journey?: CourseJourneySummary,
    options?: { persisted?: boolean },
  ): void => {
    if (this.controller.signal.aborted) return;
    if (this.userId && (incoming.learner_id !== this.userId || (journey && journey.learner_id !== this.userId))) return;
    if (!this.userId && incoming.learner_id !== DEFAULT_LEARNER_ID && incoming.learner_id !== "offline-learner") return;
    this.recordStudyActivity();
    if (this.userId && (!this.reachable || options?.persisted)) {
      this.cancelSave();
      if (!this.reachable && this.loading) {
        // A real lesson response supersedes the in-flight initial read, even though browser edits cannot.
        this.loading.abort();
        this.loading = null;
        if (!journey) this.setJourney("ready");
      }
      this.accept(incoming, journey);
      return;
    }
    this.update(mergeLearnerState(this.readSnapshot(), incoming));
    if (journey) this.setJourney("ready", journey);
  };

  private loadJourney(): void {
    if (this.loading || this.savingPreference || !this.isOpen()) return;
    const controller = new AbortController();
    this.loading = controller;
    const revision = this.revision;
    const firstLoad = !this.reachable;
    const version = ++this.requestVersion;
    this.setJourney("loading");
    void fetchJourney(controller.signal, this.userId ?? undefined)
      .then((response) => {
        if (controller.signal.aborted || version !== this.requestVersion) return;
        if (!this.userId) {
          const stateless = !response.persisted && response.storage_backend === "none";
          // An offline backend without a store has no later copy of the active lesson.
          const keepMemory = stateless && (this.anonymousStateless || revision !== this.revision);
          const changedBackend = this.anonymousStateless && !stateless;
          this.anonymousStateless = stateless;
          this.reachable = true;
          if (!keepMemory && (changedBackend || revision === this.revision)) {
            this.commit(progressFromServer(response.state));
          }
          const journey = keepMemory ? this.journey.journey ?? response.journey : response.journey;
          this.setJourney("ready", journey);
          return;
        }
        this.requireOwner(response.state, response.journey);
        this.reachable = true;
        if (firstLoad || (!this.dirty && revision === this.revision)) {
          this.accept(response.state, response.journey);
        } else {
          this.setJourney("ready", response.journey);
          if (this.dirty) this.scheduleSave();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted && version === this.requestVersion) this.setJourney("error");
      })
      .finally(() => {
        if (this.loading === controller) this.loading = null;
      });
  }

  startSync(): () => void {
    this.subscribers += 1;
    if (!this.reachable) this.loadJourney();
    return () => {
      this.subscribers -= 1;
      if (this.subscribers !== 0 || !this.loading || this.reachable) return;
      this.loading.abort();
      this.loading = null;
      this.setJourney(this.journey.journey ? "ready" : "idle");
    };
  }

  refreshJourney = (): void => {
    this.loadJourney();
  };

  setUnlockAllMode = async (on: boolean): Promise<void> => {
    if (!this.userId || !this.isOpen()) throw new Error("Sign in to change your course preferences.");
    const version = ++this.requestVersion;
    const revision = this.revision;
    const current = this.getRequestState()?.state;
    this.cancelSave();
    this.savingPreference = true;
    try {
      const response = await setPreferences(
        { unlock_all_mode: on, session_state: current ? { ...current, unlock_all_mode: on } : null },
        this.controller.signal,
        this.userId,
      );
      if (!this.isOpen() || version !== this.requestVersion) return;
      if (this.reachable && this.dirty && revision !== this.revision) {
        this.requireOwner(response.state, response.journey);
        this.commit({ ...this.readSnapshot(), unlockAllMode: response.state.unlock_all_mode });
        this.setJourney("ready", response.journey);
      } else {
        this.accept(response.state, response.journey);
      }
    } finally {
      if (version === this.requestVersion) {
        this.savingPreference = false;
        if (this.dirty) this.scheduleSave();
      }
    }
  };

  close(publish = true): void {
    this.controller.abort();
    this.loading?.abort();
    this.cancelSave();
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", this.onStorage);
      window.removeEventListener("pagehide", this.onPageHide);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    this.state = EMPTY_STATE;
    this.streak = EMPTY_STREAK;
    this.journey = NO_JOURNEY;
    if (publish) this.emit();
  }
}

const sessions = new Map<string | null, ProgressSession>();
let observedUserId: string | null | undefined;

function sessionFor(userId: string | null): ProgressSession {
  // Server rendering uses a fresh empty snapshot and never retains browser accounts.
  if (typeof window === "undefined") return new ProgressSession(userId);
  const existing = sessions.get(userId);
  if (existing) return existing;
  const session = new ProgressSession(userId);
  sessions.set(userId, session);
  return session;
}

/** Used by the existing sign-out forms before they call WorkOS. */
export function clearUserProgress(userId: string): void {
  sessions.get(userId)?.close();
  try {
    window.localStorage.removeItem(progressStorageKey(userId));
    window.localStorage.removeItem(streakStorageKey(userId));
  } catch {
    // The in-memory progress was still cleared.
  }
}

/** Test-only: forget the current accounts and their in-flight requests. */
export function resetProgressMemoryCache(): void {
  for (const session of sessions.values()) session.close(false);
  sessions.clear();
  observedUserId = undefined;
  clearCourseSessionStorage();
}

export function startProgressServerSync(userId: string): () => void {
  return sessionFor(userId).startSync();
}

export type CourseProgress = ReturnType<typeof useCourseProgress>;

export function useCourseProgress(options: { serverSync?: boolean } = {}) {
  const { enabled, loading, user } = useDiversifiedAuth();
  const userId = user?.id ?? null;
  const session = sessionFor(userId);
  const state = useSyncExternalStore(session.subscribe, session.readSnapshot, () => EMPTY_STATE);
  const streak = useSyncExternalStore(session.subscribe, session.readStreak, () => EMPTY_STREAK);
  const journeyState = useSyncExternalStore(session.subscribe, session.readJourney, () => NO_JOURNEY);
  const progressSessionOpen = useSyncExternalStore(session.subscribe, session.isOpen, () => true);
  const requestState = useCallback(() => session.getRequestState(!enabled && !loading), [enabled, loading, session]);
  const syncWithServer = options.serverSync ?? false;

  useEffect(() => {
    deleteLegacyProgress();
  }, []);

  useEffect(() => {
    if (loading || observedUserId === userId) return;
    const previous = observedUserId;
    observedUserId = userId;
    if (previous === undefined) return;
    if (previous !== null) clearUserProgress(previous);
    else sessions.get(previous)?.close();
    sessions.delete(previous);
  }, [loading, userId]);

  useEffect(() => {
    if (!syncWithServer || loading || (enabled && !userId)) return;
    return session.startSync();
  }, [enabled, loading, session, syncWithServer, userId]);

  const isCompleted = useCallback(
    (unitId: string): boolean => state.completedUnitIds.includes(unitId),
    [state.completedUnitIds],
  );

  const toggleUnit = useCallback((unitId: string) => {
    const current = session.readSnapshot();
    const nextIds = current.completedUnitIds.includes(unitId)
      ? current.completedUnitIds.filter((id) => id !== unitId)
      : [...current.completedUnitIds, unitId];
    session.recordStudyActivity();
    session.update({ ...current, completedUnitIds: nextIds });
  }, [session]);

  const markCompleted = useCallback((unitId: string) => {
    const current = session.readSnapshot();
    if (current.completedUnitIds.includes(unitId)) return;
    session.recordStudyActivity();
    session.update({ ...current, completedUnitIds: [...current.completedUnitIds, unitId] });
  }, [session]);

  const recordVisit = useCallback((moduleSlug: string, unitId: string) => {
    const current = session.readSnapshot();
    session.recordStudyActivity();
    if (current.lastVisited?.moduleSlug === moduleSlug && current.lastVisited?.unitId === unitId) return;
    session.update({ ...current, lastVisited: { moduleSlug, unitId } });
  }, [session]);

  const lessonState = useCallback(
    (lessonId: string): LessonProgress | null => state.lessonStates[lessonId] ?? null,
    [state.lessonStates],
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
    session.update(EMPTY_STATE);
  }, [session]);

  /** The whole saved progress as a JSON file body. */
  const exportProgressJson = useCallback(
    (): string => serializeProgress(session.readSnapshot(), new Date().toISOString(), userId ?? undefined),
    [session, userId],
  );

  /** Replaces the saved progress with an exported file's; a file that does not validate changes nothing. */
  const importProgressJson = useCallback((raw: string): ImportResult => {
    const parsed = parseProgressJson(raw, userId);
    if (!parsed.ok) return parsed;
    session.update(parsed.state);
    return {
      ok: true,
      lessonCount: Object.keys(parsed.state.lessonStates).length,
      completedCount: parsed.state.completedUnitIds.length,
    };
  }, [session, userId]);

  return {
    completedUnitIds: state.completedUnitIds,
    lastVisited: state.lastVisited,
    lessonStates: state.lessonStates,
    /** Unlock All / Jump Ahead is on: every lesson is open. */
    unlockAllMode: state.unlockAllMode,
    /** Turns Unlock All on or off; rejects (and changes nothing) when the server cannot be reached. */
    setUnlockAllMode: session.setUnlockAllMode,
    /** The learner's journey as the server last worked it out, or null before it answers (needs `serverSync`). */
    journey: journeyState.journey,
    journeyStatus: journeyState.status,
    /** Asks the server for the journey again, e.g. after an error. */
    refreshJourney: session.refreshJourney,
    isCompleted,
    toggleUnit,
    markCompleted,
    recordVisit,
    lessonState,
    learnerState: session.getLearnerState,
    progressSessionOpen,
    requestState,
    applyLearnerState: session.applyLearnerState,
    courseProgress,
    overallProgress,
    resetProgress,
    exportProgressJson,
    importProgressJson,
    streakCount: streak.streakCount,
    lastStudyDate: streak.lastStudyDate,
  };
}
