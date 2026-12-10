import { describe, expect, it } from "vitest";
import { COURSE_MODULES } from "@/lib/curriculum/curriculum";
import { masteryCelebrationOf } from "./celebration";

const ACCOUNTING = COURSE_MODULES[0];
const STATISTICS = COURSE_MODULES[1];
const LAST_COURSE = COURSE_MODULES[COURSE_MODULES.length - 1];
const ALL_LESSONS = COURSE_MODULES.flatMap((course) => course.units.map((unit) => unit.id));

function masteredSet(ids: readonly string[]): (id: string) => boolean {
  const set = new Set(ids);
  return (id) => set.has(id);
}

describe("masteryCelebrationOf", () => {
  it("names the next lesson after a lesson mid-course, counting the lesson just passed", () => {
    const [first, second] = ACCOUNTING.units;
    // The saved state may not have caught up with the grade yet: the lesson just passed counts all the same.
    const celebration = masteryCelebrationOf(first.id, 0.8, () => false);
    expect(celebration).toEqual({
      kind: "lesson",
      score: 0.8,
      lesson: { id: first.id, title: first.title, order: 1 },
      course: { slug: "accounting", code: "ACC-101", title: "Accounting", order: 1 },
      next: {
        lessonId: second.id,
        lessonTitle: second.title,
        lessonOrder: 2,
        courseSlug: "accounting",
        courseCode: "ACC-101",
        courseTitle: "Accounting",
      },
      totals: { masteredLessons: 1, totalLessons: 45, completedCourses: 0, totalCourses: 7 },
    });
  });

  it("graduates a course on its final lesson and names the next course's first lesson", () => {
    const final = ACCOUNTING.units[ACCOUNTING.units.length - 1];
    const others = ACCOUNTING.units.slice(0, -1).map((unit) => unit.id);
    const celebration = masteryCelebrationOf(final.id, 1, masteredSet(others));
    expect(celebration).toMatchObject({
      kind: "course",
      course: { title: "Accounting" },
      next: {
        lessonId: STATISTICS.units[0].id,
        lessonOrder: 1,
        courseSlug: "statistics",
        courseCode: "STAT-102",
        courseTitle: "Statistics",
      },
      totals: { masteredLessons: ACCOUNTING.units.length, completedCourses: 1, totalCourses: 7 },
    });
  });

  it("celebrates the whole journey once every lesson of every course is mastered", () => {
    const final = LAST_COURSE.units[LAST_COURSE.units.length - 1];
    const celebration = masteryCelebrationOf(final.id, 0.92, masteredSet(ALL_LESSONS.filter((id) => id !== final.id)));
    expect(celebration).toMatchObject({
      kind: "journey",
      next: null,
      course: { code: "CLC-501", order: 7 },
      totals: { masteredLessons: 45, totalLessons: 45, completedCourses: 7, totalCourses: 7 },
    });
  });

  it("graduates the last course with nothing after it when earlier courses were skipped with Unlock All", () => {
    const final = LAST_COURSE.units[LAST_COURSE.units.length - 1];
    const others = LAST_COURSE.units.slice(0, -1).map((unit) => unit.id);
    expect(masteryCelebrationOf(final.id, 0.75, masteredSet(others))).toMatchObject({
      kind: "course",
      next: null,
      totals: { completedCourses: 1 },
    });
  });

  it("sends a learner who jumped to a course's final lesson back to the first lesson still to master", () => {
    const units = ACCOUNTING.units;
    const final = units[units.length - 1];
    // Lesson 1 mastered, then the final lesson out of order: Lesson 2 is what is left.
    const celebration = masteryCelebrationOf(final.id, 0.8, masteredSet([units[0].id]));
    expect(celebration).toMatchObject({ kind: "lesson", next: { lessonId: units[1].id, lessonOrder: 2 } });
  });

  it("has nothing to celebrate for a lesson the curriculum does not know", () => {
    expect(masteryCelebrationOf("no-such-lesson", 1, () => true)).toBeNull();
  });
});
