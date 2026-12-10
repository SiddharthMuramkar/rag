"use client";

// Placeholder for V2-M7 subagent A: the mastery and course progression celebration (v2 SPEC 9.3).

/**
 * What the learner just achieved by passing a lesson's Mastery Test:
 * - `lesson`: a lesson with more of its course to go (score badge, the lesson it unlocked, "Next Lesson →");
 * - `course`: the course's final lesson (the graduation banner: "Accounting Complete! Next up: Statistics");
 * - `journey`: the final lesson of the last course (the 7-Class Complete celebration across every lesson).
 */
export type MasteryCelebration = {
  kind: "lesson" | "course" | "journey";
  /** The passing Mastery Test score, from 0 to 1. */
  score: number;
  /** The lesson just mastered. */
  lesson: { id: string; title: string; order: number };
  /** Its course. */
  course: { slug: string; code: string; title: string; order: number };
  /**
   * The lesson the primary button opens: the next lesson of the course (`lesson`), or the first lesson of the next
   * course (`course`). Null for `journey`, and whenever nothing follows.
   */
  next: {
    lessonId: string;
    lessonTitle: string;
    lessonOrder: number;
    courseSlug: string;
    courseCode: string;
    courseTitle: string;
  } | null;
  /** The learner's totals, counting the lesson just mastered. */
  totals: { masteredLessons: number; totalLessons: number; completedCourses: number; totalCourses: number };
};

type Props = {
  /** The celebration to show, or null when there is none (the modal renders nothing). */
  celebration: MasteryCelebration | null;
  /** The primary button: opens `celebration.next`, or goes back to the journey map when nothing follows. */
  onContinue: () => void;
  /** Dismissed: the close button, Escape, or the backdrop. */
  onClose: () => void;
};

export function CourseCompletionModal({ celebration }: Props) {
  if (!celebration) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={`${celebration.lesson.title} mastered`}>
      <h2>{celebration.lesson.title} mastered</h2>
    </div>
  );
}
