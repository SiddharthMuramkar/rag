// What finished lessons have left someone able to do, and which of those are worth another look.

import type { MasteryOverviewResponse } from "@/generated/api";
import { COURSE_CATALOG, type CourseCatalogEntry } from "@/lib/curriculum/courseCatalog";
import type { Outline } from "@/lib/findLessons";
import { lessonSlug } from "@/lib/links";
import type { Progress } from "@/lib/progress";

export interface LearnedLesson { id: string; goals: readonly string[] }
export interface LearnedCourse { course: CourseCatalogEntry; lessons: LearnedLesson[] }

/** How many lessons to suggest going back to. More than a few would read as homework. */
const AGAIN_LIMIT = 3;

const START = "You can ";
/** The part after "You can", or null for a goal that is worded some other way. */
export const afterYouCan = (goal: string): string | null => (goal.startsWith(START) ? goal.slice(START.length) : null);

export const goalsOf = (id: string, outline: Outline): string[] => (outline[lessonSlug(id)] ?? []).map((s) => s.goal);

/** Finished lessons by course: the course they were in last comes first, and so does the newest lesson in each. */
export function learned(progress: Progress, outline: Outline): LearnedCourse[] {
  const groups = new Map<string, LearnedCourse>();
  for (const id of progress.done) {
    const goals = goalsOf(id, outline);
    const course = COURSE_CATALOG.find((c) => c.lessons.some((l) => l.id === id));
    if (!course || goals.length === 0) continue;
    const group = groups.get(course.slug) ?? { course, lessons: [] };
    group.lessons.push({ id, goals });
    groups.set(course.slug, group);
  }
  return [...groups.values()];
}

/** Finished lessons worth another look: the ones a short test found gaps in, then the ones they're likeliest to have
 *  forgotten. The backend also lists ideas from lessons they haven't reached, or first met long before finishing the
 *  lesson yesterday, and neither would make sense to them. */
export function worthAnotherLook(progress: Progress, due: MasteryOverviewResponse["due_for_refresh"], outline: Outline): string[] {
  const ids = [...progress.shaky, ...due.map((d) => d.introduced_in_session_id).filter((id) => id !== null && !progress.fresh.includes(id))];
  return [...new Set(ids)].filter((id): id is string => id !== null && progress.done.includes(id) && goalsOf(id, outline).length > 0).slice(0, AGAIN_LIMIT);
}
