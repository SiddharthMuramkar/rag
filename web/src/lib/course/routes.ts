// Where the course-first pages live (v2 SPEC 9.1). A leaf module, so the journey map,
// curriculum explorer, and lesson workspace can name course/lesson URLs without cycles.

import type { CourseModule } from "@/lib/curriculum/curriculum";

/** The 7-course journey map: every course and lesson in order, with the learner's progress. */
export const JOURNEY_HREF = "/learn";

/** Open Q&A over every course: ask anything across the curriculum. */
export const OPEN_QA_HREF = "/learn?mode=qa";

/** Signed-in FCFF Valuator studio (Beta). */
export const BETA_VALUATOR_HREF = "/learn/beta";

/** The URL for a specific lesson inside a course. */
export function lessonHref(courseSlug: string, lessonId: string): string {
  return `/learn/${courseSlug}?lesson=${encodeURIComponent(lessonId)}`;
}

/** Where a course is entered: its first lesson not yet mastered, or its first lesson. */
export function courseEntryHref(
  course: CourseModule,
  isMastered: (lessonId: string) => boolean,
): string {
  const lesson = course.units.find((unit) => !isMastered(unit.id)) ?? course.units[0];
  return lesson ? lessonHref(course.slug, lesson.id) : `/learn/${course.slug}`;
}
