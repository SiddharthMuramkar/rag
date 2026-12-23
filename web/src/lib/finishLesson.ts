// Tells the backend that someone reached the end of a lesson, which opens the next one. Safe to repeat.

import type { ClassroomView } from "@/generated/classroom";
import { bffGet, bffPost, bffPut } from "@/lib/bff";
import { forgetLesson, progressBody, readStored, type Work } from "./lessonMemory";

export async function finishLesson(id: string, work: Work): Promise<ClassroomView> {
  const path = `/api/classroom/${encodeURIComponent(id)}`;
  // It only counts a lesson as finished once it knows that step 3 was reached.
  await bffPut<ClassroomView>(`${path}/progress`, progressBody(work));
  return bffPost<ClassroomView>(`${path}/finish`);
}

/** The same for a lesson this device saw finished earlier. On a shared computer it may be someone else's, and then it goes. */
export async function passOnFinish(id: string): Promise<void> {
  const work = readStored(id);
  if (!work) return;
  const { learner } = await bffGet<{ learner?: string }>(`/api/classroom/${encodeURIComponent(id)}`);
  if (work.learner === undefined || work.learner === learner) await finishLesson(id, work);
  else forgetLesson(id);
}
