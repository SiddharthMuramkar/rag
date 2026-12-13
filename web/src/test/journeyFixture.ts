// Test data for the journey surfaces (CourseJourneyView, CurriculumBoard): a full 7-course journey and a fake
// course backend. Not app code: it stands in for the server, which alone decides what is open.

import { vi } from "vitest";
import type {
  CourseJourneySummary,
  CourseUnlockStatus,
  LearnerCourseState,
  LessonUnlockStatus,
} from "@/lib/a2ui/schemas";
import { COURSE_MODULES } from "@/lib/curriculum/curriculum";

/**
 * The journey the server would answer for a learner, over all 7 courses: test data standing in for
 * ragbot.course.state.course_journey. The sequential rule lives here and in the server, never in the app: a
 * lesson is open when it is the very first, was started or mastered, or the lesson before it (for a course's
 * first lesson, every lesson of the course before) is mastered; Unlock All opens them all.
 */
export function journeyOf(
  options: { mastered?: readonly string[]; started?: readonly string[]; unlockAll?: boolean; last?: string | null } = {},
): CourseJourneySummary {
  const mastered = new Set(options.mastered ?? []);
  const started = new Set(options.started ?? []);
  const unlockAll = options.unlockAll ?? false;
  const titleOf = (lessonId: string) =>
    COURSE_MODULES.flatMap((course) => course.units).find((unit) => unit.id === lessonId)?.title ?? lessonId;

  const courses = COURSE_MODULES.map((course, index): CourseUnlockStatus => {
    const previous = index > 0 ? COURSE_MODULES[index - 1] : null;
    const lessons = course.units.map((unit, position): LessonUnlockStatus => {
      const required =
        position > 0 ? [course.units[position - 1].id] : previous ? previous.units.map((item) => item.id) : [];
      const missing = required.filter((id) => !mastered.has(id));
      const unlocked = unlockAll || mastered.has(unit.id) || started.has(unit.id) || missing.length === 0;
      return {
        lesson_id: unit.id,
        course_slug: course.slug,
        order: unit.order,
        unlocked,
        mastered: mastered.has(unit.id),
        status: mastered.has(unit.id) ? "passed" : started.has(unit.id) ? "in_progress" : "not_started",
        lock_reason: unlocked
          ? null
          : `Pass '${titleOf(missing[0])}' (>= 75%) or enable Unlock All to start this lesson.`,
      };
    });
    const count = lessons.filter((lesson) => lesson.mastered).length;
    const unlocked = lessons.some((lesson) => lesson.unlocked);
    return {
      slug: course.slug,
      code: course.code,
      title: course.title,
      order: index + 1,
      unlocked,
      completed: count === lessons.length,
      mastered_lessons: count,
      total_lessons: lessons.length,
      next_lesson_id: lessons.find((lesson) => lesson.unlocked && !lesson.mastered)?.lesson_id ?? null,
      lock_reason:
        unlocked || !previous ? null : `Complete '${previous.title}' or enable Unlock All to start this course.`,
      lessons,
    };
  });
  const open = courses.flatMap((course) => course.lessons).filter((lesson) => lesson.unlocked && !lesson.mastered);
  const completed = courses.filter((course) => course.completed).length;
  return {
    learner_id: "default",
    unlock_all_mode: unlockAll,
    mastered_lessons: mastered.size,
    total_lessons: courses.reduce((sum, course) => sum + course.total_lessons, 0),
    completed_courses: completed,
    total_courses: courses.length,
    recommended_lesson_id:
      open.find((lesson) => lesson.lesson_id === options.last)?.lesson_id ?? open[0]?.lesson_id ?? null,
    all_courses_completed: completed === courses.length,
    courses,
  };
}

function learner(unlockAll = false): LearnerCourseState {
  return {
    schema_version: 1,
    learner_id: "default",
    lessons: {},
    last_lesson_id: null,
    unlock_all_mode: unlockAll,
    world_context: "",
    weak_concepts: {},
    active_detour: null,
  };
}

export type BackendCall = { path: string; method: string; body: Record<string, unknown> | null };

/** A course backend answering /journey and /preferences from `routes` (503 for a route left out); it records every call. */
export function installCourseBackend(routes: {
  journey?: () => CourseJourneySummary | undefined;
  preferences?: (body: Record<string, unknown>) => CourseJourneySummary | undefined;
}): BackendCall[] {
  const calls: BackendCall[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = String(input).replace("/api/rag/api/course", "");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ path, method: init?.method ?? "GET", body });
    let answer: unknown;
    if (path === "/journey") {
      const journey = routes.journey?.();
      answer = journey && {
        journey,
        state: learner(journey.unlock_all_mode),
        persisted: false,
        storage_backend: "none",
      };
    } else if (path === "/preferences") {
      const journey = routes.preferences?.(body ?? {});
      answer = journey && { journey, state: learner(journey.unlock_all_mode), persisted: false };
    }
    if (!answer) return new Response(JSON.stringify({ detail: "down" }), { status: 503 });
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}

