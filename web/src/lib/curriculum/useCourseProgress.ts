"use client";

import { useCallback, useSyncExternalStore } from "react";
import { getCourseBySlug, getTotalUnitCount } from "./curriculum";

export const PROGRESS_STORAGE_KEY = "diversified-progress-v1";

export type ProgressState = {
  completedUnitIds: readonly string[];
  lastVisited: { moduleSlug: string; unitId: string } | null;
};

const EMPTY_STATE: ProgressState = {
  completedUnitIds: [],
  lastVisited: null,
};

const listeners = new Set<() => void>();

// Module-level snapshot cache so useSyncExternalStore gets referentially stable snapshots.
let cachedRaw: string | null | undefined = undefined;
let cachedState: ProgressState = EMPTY_STATE;

function parseState(raw: string | null): ProgressState {
  if (!raw) return EMPTY_STATE;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return EMPTY_STATE;
    const record = parsed as Record<string, unknown>;
    const ids = Array.isArray(record.completedUnitIds)
      ? record.completedUnitIds.filter((x): x is string => typeof x === "string")
      : [];
    let lastVisited: ProgressState["lastVisited"] = null;
    if (record.lastVisited && typeof record.lastVisited === "object") {
      const lv = record.lastVisited as Record<string, unknown>;
      if (typeof lv.moduleSlug === "string" && typeof lv.unitId === "string") {
        lastVisited = { moduleSlug: lv.moduleSlug, unitId: lv.unitId };
      }
    }
    return { completedUnitIds: ids, lastVisited };
  } catch {
    return EMPTY_STATE;
  }
}

function readSnapshot(): ProgressState {
  if (typeof window === "undefined") return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (raw === cachedRaw) return cachedState;
    cachedRaw = raw;
    cachedState = parseState(raw);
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
  cachedRaw = serialized;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, serialized);
    } catch {
      // Storage blocked — keep in-memory state for this session.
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
    if (event.key === PROGRESS_STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Test-only helper to reset cached snapshot between tests. */
export function resetProgressMemoryCache(): void {
  cachedRaw = undefined;
  cachedState = EMPTY_STATE;
}

export function useCourseProgress() {
  const state = useSyncExternalStore(subscribe, readSnapshot, () => EMPTY_STATE);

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
    commitState({ ...current, completedUnitIds: nextIds });
  }, []);

  const markCompleted = useCallback((unitId: string) => {
    const current = readSnapshot();
    if (current.completedUnitIds.includes(unitId)) return;
    commitState({
      ...current,
      completedUnitIds: [...current.completedUnitIds, unitId],
    });
  }, []);

  const recordVisit = useCallback((moduleSlug: string, unitId: string) => {
    const current = readSnapshot();
    if (
      current.lastVisited?.moduleSlug === moduleSlug &&
      current.lastVisited?.unitId === unitId
    ) {
      return;
    }
    commitState({ ...current, lastVisited: { moduleSlug, unitId } });
  }, []);

  const courseProgress = useCallback(
    (slug: string): { completed: number; total: number; percent: number } => {
      const course = getCourseBySlug(slug);
      if (!course || course.units.length === 0) {
        return { completed: 0, total: 0, percent: 0 };
      }
      const completed = course.units.filter((u) =>
        state.completedUnitIds.includes(u.id),
      ).length;
      const total = course.units.length;
      return {
        completed,
        total,
        percent: Math.round((completed / total) * 100),
      };
    },
    [state.completedUnitIds],
  );

  const overallProgress = useCallback((): {
    completed: number;
    total: number;
    percent: number;
  } => {
    const total = getTotalUnitCount();
    const completed = state.completedUnitIds.length;
    return {
      completed,
      total,
      percent: total === 0 ? 0 : Math.min(100, Math.round((completed / total) * 100)),
    };
  }, [state.completedUnitIds.length]);

  const resetProgress = useCallback(() => {
    commitState(EMPTY_STATE);
  }, []);

  return {
    completedUnitIds: state.completedUnitIds,
    lastVisited: state.lastVisited,
    isCompleted,
    toggleUnit,
    markCompleted,
    recordVisit,
    courseProgress,
    overallProgress,
    resetProgress,
  };
}
