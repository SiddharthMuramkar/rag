"use client";

// One lesson's own file, and what this device remembers about it.

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { readWork, storedText, type Work } from "@/lib/lessonMemory";
import type { StepLesson } from "@/generated/lesson-steps";
import { loadLesson } from "@/lib/lessons";

/** Lessons already fetched on this visit, so coming back to the list shows the picture at once. */
const fetched = new Map<string, StepLesson | null>();

/** Undefined while it's on its way, null when it can't be had. */
export function useLesson(id: string | null): StepLesson | null | undefined {
  const [got, setGot] = useState<{ id: string; lesson: StepLesson | null } | null>(null);
  useEffect(() => {
    if (id === null || fetched.has(id)) return;
    let live = true;
    const show = (lesson: StepLesson | null) => {
      if (live) setGot({ id, lesson });
    };
    loadLesson(id).then((lesson) => {
      fetched.set(id, lesson);
      show(lesson);
    }, () => show(null));
    return () => { live = false; };
  }, [id]);
  if (id === null) return null;
  return got?.id === id ? got.lesson : fetched.get(id);
}

const nothingToWatch = () => () => undefined;

/** The step, answers and picture settings the lesson page will open with on this device. */
export function useLessonMemory(id: string): Work | null {
  const text = useSyncExternalStore(nothingToWatch, () => storedText(id), () => null);
  return useMemo(() => readWork(text), [text]);
}
