// Gets what someone did in a lesson to the backend, now or later. Answers given without a connection wait on this device,
// and so does a lesson finished then. Everything here is safe to repeat.

import type { ClassroomView, LessonLocked } from "@/generated/classroom";
import { bffGet, bffPost, bffPut, isBffError, type BffInit } from "@/lib/bff";
import { forgetLesson, markSent, progressBody, readStored, storedText, unsentLessons, type Work } from "./lessonMemory";
import { lessonHref } from "./links";

export const classroomPath = (id: string): string => `/api/classroom/${encodeURIComponent(id)}`;

/** Why a lesson is closed, when that is what went wrong. */
export const lockedFrom = (e: unknown): LessonLocked | null => (isBffError(e) && e.code === "lesson_locked" ? (e.detail as LessonLocked) : null);

/** Saves a lesson's work. Someone who has reached the end has finished it, which opens the next one. */
export async function sendWork(id: string, work: Work, init?: BffInit): Promise<ClassroomView> {
  const [path, text] = [classroomPath(id), storedText(id)];
  let view = await bffPut<ClassroomView>(`${path}/progress`, progressBody(work), init);
  // A lesson only counts as finished once the backend knows that step 3 was reached.
  if (work.place === 4) view = await bffPost<ClassroomView>(`${path}/finish`);
  markSent(id, text);
  return view;
}

/** False when the lesson before it has to go first. */
async function sendStored(id: string, whoIsHere: () => Promise<string>): Promise<boolean> {
  const work = readStored(id);
  if (!work) return true;
  try {
    // On a shared computer it may be someone else's, and then it goes.
    if (work.learner !== undefined && work.learner !== (await whoIsHere())) forgetLesson(id);
    else await sendWork(id, work);
  } catch (error) {
    if (lockedFrom(error)) return false;
    // The backend doesn't know this lesson, or can't read what's here. Trying again now won't change that.
    if (!isBffError(error) || (error.status !== 404 && error.status !== 422)) throw error;
  }
  return true;
}

async function sendAll(ids: readonly string[]): Promise<void> {
  let me: string | undefined;
  for (let left = ids; left.length; ) {
    const later: string[] = [];
    for (const id of left) {
      const whoIsHere = async () => (me ??= (await bffGet<ClassroomView>(classroomPath(id))).learner);
      if (!(await sendStored(id, whoIsHere))) later.push(id);
    }
    // Finishing one lesson opens the next, so go round again for as long as that helps.
    if (later.length === left.length) return;
    left = later;
  }
}

let line: Promise<void> = Promise.resolve();

/** Passes on everything that waits on this device, and the lessons named here. The lesson on screen saves itself. */
export function passOn(named: readonly string[] = []): Promise<void> {
  const next = () => sendAll([...new Set([...unsentLessons(), ...named])].filter((id) => lessonHref(id) !== window.location.pathname));
  line = line.then(next, next);
  return line;
}

/** Everything saved about a lesson. When it's closed only because the backend hasn't heard that the one before it was finished here, it hears that first. */
export async function openLesson(id: string, init?: BffInit): Promise<ClassroomView> {
  const ask = () => bffGet<ClassroomView>(classroomPath(id), init);
  try {
    return await ask();
  } catch (error) {
    const first = lockedFrom(error)?.finish_first?.id;
    if (!first || readStored(first)?.place !== 4) throw error;
    await passOn([first]);
    return ask();
  }
}
