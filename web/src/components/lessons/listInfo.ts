"use client";

// What every row in the lesson list needs to know: how far they've got, what a closed lesson is waiting for, and how
// to open them all.

import { useMemo } from "react";
import { useUnlockAllPreference } from "@/components/chrome/useUnlockAllPreference";
import { LESSONS } from "@/copy/lessons";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { FIRST_LESSON_ID, lessonHref } from "@/lib/links";
import { comesFirst, isOpen, whereNext } from "@/lib/progress";
import type { ProgressView } from "./useProgress";

export type Mark = "done" | "here" | "open" | "closed";

export interface ListInfo {
  /** Null until anything is known about this learner. */
  markOf: (id: string) => Mark | null;
  /** What to call the row they're on. */
  hereLabel: string;
  /** The lesson they're on. */
  hereId: string | null;
  doneCount: (ids: readonly string[]) => number;
  /** What opens a closed row, with a link when that one is open itself. */
  before: (id: string) => { title: string; href: string | null } | null;
  openAll: { on: boolean | null; busy: boolean; error: string | null; toggle: () => void };
}

export const LESSON_TITLES: ReadonlyMap<string, string> = new Map(COURSE_CATALOG.flatMap((c) => c.lessons.map((l) => [l.id, l.name])));

export function useListInfo({ progress, contact }: Pick<ProgressView, "progress" | "contact">): ListInfo {
  const { value: on, busy, error, toggle } = useUnlockAllPreference(progress?.openAll ?? null);
  return useMemo(() => {
    const done = new Set([...(progress?.done ?? []), ...(progress?.labsDone ?? [])]);
    // Rows open once the setting is saved, not when the switch moves, so a failed save never opens and shuts them.
    const hereId = progress ? whereNext(progress) : null;
    const markOf = (id: string): Mark | null => {
      if (!progress) return null;
      if (done.has(id)) return "done";
      if (id === hereId) return "here";
      // Lessons work without the backend, so while it can't be reached nothing is held back.
      return isOpen(progress, id) || contact === "lost" ? "open" : "closed";
    };
    const begun = hereId !== null && progress?.steps[hereId] !== undefined;
    return {
      markOf,
      hereId,
      hereLabel: begun ? LESSONS.here : hereId === FIRST_LESSON_ID && done.size === 0 ? LESSONS.startHere : LESSONS.next,
      doneCount: (ids) => ids.filter((id) => done.has(id)).length,
      before: (id) => {
        const first = comesFirst(id);
        return first ? { title: LESSON_TITLES.get(first) ?? "", href: markOf(first) === "closed" ? null : lessonHref(first) } : null;
      },
      openAll: { on, busy, error, toggle: () => void toggle() },
    };
  }, [progress, contact, on, busy, error, toggle]);
}
