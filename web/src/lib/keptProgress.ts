"use client";

// The learner's progress, shared by every page and kept on this device, so someone coming back sees their place
// before the backend has answered. The backend's answer always replaces it.

import { useSyncExternalStore } from "react";
import { forgetLessons } from "./lessonMemory";
import { forgetPractices } from "./practiceMemory";
import type { Progress } from "./progress";
import { forgetDrafts } from "./useDraft";

interface Kept {
  /** Whose it is. Missing until sign-in has told us. */
  user?: string;
  progress: Progress;
}

const KEY = "diversified:progress:1";
const listeners = new Set<() => void>();
/** Undefined until this page has looked in storage. */
let kept: Kept | null | undefined;
/** The backend has answered on this visit, so what's kept belongs to whoever is signed in now. */
let fresh = false;

/** Something else may have written here, or an earlier version of this page. */
const isProgress = (p: Partial<Progress> | undefined): boolean =>
  typeof p?.steps === "object" && p.steps !== null && [p.done, p.fresh, p.open, p.labsDone, p.shaky].every((list) => Array.isArray(list) && list.every((id) => typeof id === "string"));

function look(): Kept | null {
  if (kept !== undefined) return kept;
  try {
    const found = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Kept | null;
    kept = isProgress(found?.progress) ? found : null;
  } catch {
    kept = null;
  }
  return kept;
}

function put(next: Kept): void {
  kept = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full disk: this page still has it.
  }
  for (const tell of listeners) tell();
}

export function keepProgress(progress: Progress): void {
  const user = look()?.user;
  fresh = true;
  put({ user, progress });
}

/** Change one part before the backend has confirmed the whole. */
export function patchProgress(part: Partial<Progress>): void {
  const now = look();
  if (now) put({ ...now, progress: { ...now.progress, ...part } });
}

/** Count a practice as done before the backend's list says so. */
export function keepLabDone(id: string): void {
  const labs = look()?.progress.labsDone;
  if (labs && !labs.includes(id)) patchProgress({ labsDone: [...labs, id] });
}

/** Say who is signed in. On a shared computer, what the last person left behind is dropped here. */
export function claimProgress(user: string): void {
  const now = look();
  if (!now || now.user === user) return;
  if (now.user === undefined) return put({ ...now, user });
  const mine = fresh ? now.progress : null;
  forgetProgress();
  if (mine) put({ user, progress: mine });
}

/** Clears this device of the learner's progress, of every lesson and practice they opened, and of what they were typing. The backend has its own copy. */
export function forgetProgress(): void {
  kept = null;
  fresh = false;
  try {
    window.localStorage.removeItem(KEY);
    forgetLessons();
    forgetPractices();
    forgetDrafts();
  } catch {
    // Nothing was stored.
  }
  for (const tell of listeners) tell();
}

function listen(tell: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY && e.key !== null) return;
    kept = undefined;
    tell();
  };
  listeners.add(tell);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(tell);
    window.removeEventListener("storage", onStorage);
  };
}

export const useKeptProgress = (): Progress | null => useSyncExternalStore(listen, look, () => null)?.progress ?? null;
