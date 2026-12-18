// Pure view model for the Lessons home, built from GET /api/curriculum.
// Curriculum order matches the backend's linear progression: classes by
// number, then lessons by their order inside the class.

import type { CurriculumOverviewResponse, SessionOverview, TrackOverview } from "@/generated/api";
import { lessonStatusOf, type LessonStatus } from "@/copy/labels";

export interface LessonItem {
  lesson: SessionOverview;
  status: LessonStatus;
  /** Title of the lesson just before this one in curriculum order (null for the very first). */
  previousTitle: string | null;
}

export interface ClassGroup {
  key: string;
  /** Group title (course text). Null when the class has a single group: no sub-heading needed. */
  title: string | null;
  lessons: LessonItem[];
}

export interface ClassItem {
  trackId: string;
  title: string;
  doneCount: number;
  totalCount: number;
  groups: ClassGroup[];
}

export type ResumeModel =
  | { kind: "continue"; classTitle: string; lesson: SessionOverview; step: number | null }
  | { kind: "first"; classTitle: string; lesson: SessionOverview }
  | { kind: "done" };

export interface LessonsModel {
  classes: ClassItem[];
  resume: ResumeModel | null;
  /** The one class that starts open: the class holding the resume lesson. */
  openTrackId: string | null;
}

interface OrderedLesson {
  lesson: SessionOverview;
  track: TrackOverview;
}

export function lessonHref(sessionId: string): string {
  return `/learn/${encodeURIComponent(sessionId)}`;
}

export function testHref(assessmentId: string): string {
  return `/test/${encodeURIComponent(assessmentId)}`;
}

/**
 * 1-based step the learner is on: the step after the last finished one,
 * capped at the last step. Null when the lesson has no steps.
 */
export function currentStep(
  lesson: Pick<SessionOverview, "completed_beat_count" | "beat_count">,
): number | null {
  if (lesson.beat_count <= 0) return null;
  return Math.min(Math.max(lesson.completed_beat_count, 0) + 1, lesson.beat_count);
}

function sortedTracks(data: CurriculumOverviewResponse): TrackOverview[] {
  return [...data.tracks].sort((a, b) => a.track.number - b.track.number);
}

/** Every lesson in curriculum order (class number, then lesson order). */
export function orderedLessons(data: CurriculumOverviewResponse): OrderedLesson[] {
  return sortedTracks(data).flatMap((track) =>
    track.modules
      .flatMap((group) => group.sessions)
      .sort((a, b) => a.session.order - b.session.order)
      .map((lesson) => ({ lesson, track })),
  );
}

function hasAnyProgress(lessons: readonly OrderedLesson[]): boolean {
  return lessons.some(
    ({ lesson }) => lesson.completed || lesson.started || lesson.in_progress_assessment_id !== null,
  );
}

function buildResume(
  data: CurriculumOverviewResponse,
  ordered: readonly OrderedLesson[],
): { resume: ResumeModel | null; holder: OrderedLesson | null } {
  const byId = (id: string | null) =>
    id === null ? null : (ordered.find(({ lesson }) => lesson.session.session_id === id) ?? null);
  const pointed = byId(data.resume_session_id);
  if (ordered.length === 0) return { resume: null, holder: null };
  if (ordered.every(({ lesson }) => lesson.completed)) {
    return { resume: { kind: "done" }, holder: pointed };
  }
  if (!hasAnyProgress(ordered)) {
    const first = ordered[0];
    return {
      resume: { kind: "first", classTitle: first.track.track.title, lesson: first.lesson },
      holder: first,
    };
  }
  if (pointed === null) return { resume: null, holder: null };
  return {
    resume: {
      kind: "continue",
      classTitle: pointed.track.track.title,
      lesson: pointed.lesson,
      step: currentStep(pointed.lesson),
    },
    holder: pointed,
  };
}

export function buildLessonsModel(data: CurriculumOverviewResponse): LessonsModel {
  const ordered = orderedLessons(data);
  const previousTitles = new Map<string, string | null>();
  ordered.forEach(({ lesson }, index) => {
    previousTitles.set(
      lesson.session.session_id,
      index > 0 ? ordered[index - 1].lesson.session.title : null,
    );
  });

  const toItem = (lesson: SessionOverview): LessonItem => ({
    lesson,
    status: lessonStatusOf(lesson),
    previousTitle: previousTitles.get(lesson.session.session_id) ?? null,
  });

  const classes: ClassItem[] = sortedTracks(data).map((track) => {
    const single = track.modules.length <= 1;
    return {
      trackId: track.track.track_id,
      title: track.track.title,
      doneCount: track.completed_count,
      totalCount: track.total_count,
      groups: track.modules.map((group) => ({
        key: group.module.module_id,
        title: single ? null : group.module.title,
        lessons: [...group.sessions]
          .sort((a, b) => a.session.order - b.session.order)
          .map(toItem),
      })),
    };
  });

  const { resume, holder } = buildResume(data, ordered);
  return { classes, resume, openTrackId: holder?.track.track.track_id ?? null };
}
