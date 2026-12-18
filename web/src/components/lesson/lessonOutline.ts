// Lookups over the generated course outline (same linear order the backend
// uses to open lessons: class 1 -> class 7, lessons in order within a class).

import { COURSE_OUTLINE, type CourseOutlineLesson } from "@/generated/courseOutline";

const FLAT_LESSONS: readonly CourseOutlineLesson[] = COURSE_OUTLINE.flatMap((track) => track.lessons);

export function outlineLessonTitle(lessonId: string): string | null {
  return FLAT_LESSONS.find((lesson) => lesson.id === lessonId)?.title ?? null;
}

/** The lesson just before `lessonId` in course order, or null for the first lesson / unknown ids. */
export function previousOutlineLesson(lessonId: string): CourseOutlineLesson | null {
  const index = FLAT_LESSONS.findIndex((lesson) => lesson.id === lessonId);
  return index > 0 ? (FLAT_LESSONS[index - 1] ?? null) : null;
}

export function lessonHref(lessonId: string): string {
  return `/learn/${encodeURIComponent(lessonId)}`;
}
