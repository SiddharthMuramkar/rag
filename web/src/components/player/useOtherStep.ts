// A step of another lesson: a question from earlier at the end, or a picture the tutor brings in. The list of lessons
// is only fetched when one of those is really shown, so opening a lesson stays light.

import { useEffect, useState } from "react";
import type { PictureRef } from "@/generated/classroom";
import type { LessonStep } from "@/generated/lesson-steps";

export interface OtherStep { step: LessonStep; course: string }

async function loadOtherStep(lessonId: string, step: number): Promise<OtherStep | null> {
  const [{ loadLesson }, { COURSE_CATALOG }] = await Promise.all([import("@/lib/lessons"), import("@/lib/curriculum/courseCatalog")]);
  const found = (await loadLesson(lessonId))?.steps[step - 1];
  return found ? { step: found, course: COURSE_CATALOG.find((c) => c.lessons.some((l) => l.id === lessonId))?.shortTitle ?? "" } : null;
}

/** Null until it's here, and for good when it can't be fetched: the page works without it. */
export function useOtherStep({ session_id: lessonId, step }: PictureRef): OtherStep | null {
  const [other, setOther] = useState<OtherStep | null>(null);
  useEffect(() => {
    let live = true;
    loadOtherStep(lessonId, step).catch(() => null).then((found) => { if (live) setOther(found); });
    return () => { live = false; };
  }, [lessonId, step]);
  return other;
}
