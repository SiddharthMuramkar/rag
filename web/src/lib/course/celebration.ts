// The celebration a passed Mastery Test earns (v2 SPEC 9.3): which of the three it is, what comes next, and the
// learner's totals. Worked out from the static curriculum and the lessons the learner has mastered, because the
// grade response carries no journey. It names and counts; it never decides what is locked (the journey does).

import type { MasteryCelebration } from "@/components/studio/CourseCompletionModal";
import { COURSE_MODULES, findLesson, type CourseModule, type LessonUnit } from "@/lib/curriculum/curriculum";

function nextOf(course: CourseModule, unit: LessonUnit): NonNullable<MasteryCelebration["next"]> {
  return {
    lessonId: unit.id,
    lessonTitle: unit.title,
    lessonOrder: unit.order,
    courseSlug: course.slug,
    courseCode: course.code,
    courseTitle: course.title,
  };
}

/**
 * The celebration for passing `lessonId`'s Mastery Test with `score` (0 to 1), or null for an unknown lesson.
 * `isMastered` answers for every other lesson; the lesson just passed counts as mastered whatever it says.
 *
 * - `journey`: every lesson of every course is now mastered.
 * - `course`: every lesson of this course is; the next course's first lesson follows (nothing after the last course).
 * - `lesson`: the course has more to do: its next lesson follows, or, from its final lesson (reached out of order
 *   with Unlock All), the first lesson of the course still to master.
 */
export function masteryCelebrationOf(
  lessonId: string,
  score: number,
  isMastered: (lessonId: string) => boolean,
): MasteryCelebration | null {
  const found = findLesson(lessonId);
  if (!found) return null;
  const { course, unit } = found;
  const mastered = (id: string) => id === lessonId || isMastered(id);
  const courses = [...COURSE_MODULES].sort((a, b) => a.order - b.order);
  const done = (candidate: CourseModule) => candidate.units.every((lesson) => mastered(lesson.id));

  const totals = {
    masteredLessons: courses.reduce((sum, each) => sum + each.units.filter((lesson) => mastered(lesson.id)).length, 0),
    totalLessons: courses.reduce((sum, each) => sum + each.units.length, 0),
    completedCourses: courses.filter(done).length,
    totalCourses: courses.length,
  };
  const base = {
    score,
    lesson: { id: unit.id, title: unit.title, order: unit.order },
    course: { slug: course.slug, code: course.code, title: course.title, order: course.order },
    totals,
  };

  if (totals.completedCourses === totals.totalCourses) return { ...base, kind: "journey", next: null };

  if (done(course)) {
    const following = courses[courses.findIndex((each) => each.slug === course.slug) + 1];
    const first = following?.units[0];
    return { ...base, kind: "course", next: following && first ? nextOf(following, first) : null };
  }

  const after = course.units[course.units.findIndex((lesson) => lesson.id === unit.id) + 1];
  const upNext = after ?? course.units.find((lesson) => !mastered(lesson.id));
  return { ...base, kind: "lesson", next: upNext ? nextOf(course, upNext) : null };
}
