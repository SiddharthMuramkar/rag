// Test fixtures for the Lessons home: small curricula shaped exactly like
// GET /api/curriculum, with unlock and resume state worked out the way the
// backend does it (core/progression.py). Titles mirror real course titles.

import type {
  CurriculumOverviewResponse,
  LabMilestoneOverview,
  SessionOverview,
  TrackOverview,
} from "@/generated/api";
import type { Track } from "@/generated/domain";

export interface LessonSpec {
  id: string;
  title: string;
  hasTest?: boolean;
  beats?: number;
  doneBeats?: number;
  started?: boolean;
  completed?: boolean;
  testId?: string | null;
}

export interface ModuleSpec {
  id: string;
  title: string;
  lessons: LessonSpec[];
}

export interface TrackSpec {
  id: string;
  number: Track["number"];
  title: string;
  modules: ModuleSpec[];
  labs?: LabMilestoneOverview[];
}

export interface CurriculumOptions {
  unlockAll?: boolean;
  /** Leave out to compute it the way the backend does. */
  resumeId?: string | null;
}

export const SAMPLE_TRACKS: readonly TrackSpec[] = [
  {
    id: "track.1_accounting",
    number: 1,
    title: "Accounting",
    modules: [
      {
        id: "module.1_accounting",
        title: "Accounting",
        lessons: [
          { id: "session.1_00_preview", title: "Preview: Introduction to sessions", beats: 4 },
          { id: "session.1_01_overview", title: "1. Financial Statements: An Overview", hasTest: true, beats: 6 },
        ],
      },
    ],
  },
  {
    id: "track.2_statistics",
    number: 2,
    title: "Statistics",
    modules: [
      {
        id: "module.2_statistics",
        title: "Statistics",
        lessons: [
          { id: "session.2_01_data", title: "1. Data: Types and Sources", hasTest: true, beats: 5 },
          { id: "session.2_02_describing", title: "2. Describing Data", hasTest: true, beats: 5 },
        ],
      },
    ],
  },
  {
    id: "track.4_corporate_finance",
    number: 4,
    title: "Corporate Finance",
    modules: [
      {
        id: "module.4_hurdle_rates",
        title: "Hurdle Rates",
        lessons: [{ id: "session.4_01_risk", title: "1. Risk and Return", hasTest: true, beats: 7 }],
      },
      {
        id: "module.4_dividends",
        title: "Dividend Policy",
        lessons: [{ id: "session.4_02_dividends", title: "2. Returning Cash", beats: 3 }],
      },
    ],
  },
];

/** Marks lessons (by id) with extra state, leaving the sample titles intact. */
export function withProgress(
  tracks: readonly TrackSpec[],
  progress: Readonly<Record<string, Partial<LessonSpec>>>,
): TrackSpec[] {
  return tracks.map((track) => ({
    ...track,
    modules: track.modules.map((group) => ({
      ...group,
      lessons: group.lessons.map((lesson) => ({ ...lesson, ...progress[lesson.id] })),
    })),
  }));
}

export function allLessonIds(tracks: readonly TrackSpec[]): string[] {
  return tracks.flatMap((track) => track.modules.flatMap((group) => group.lessons.map((l) => l.id)));
}

export function buildCurriculum(
  tracks: readonly TrackSpec[] = SAMPLE_TRACKS,
  options: CurriculumOptions = {},
): CurriculumOverviewResponse {
  const unlockAll = options.unlockAll ?? false;
  const flat = tracks.flatMap((track) => track.modules.flatMap((group) => group.lessons));
  const unlocked = new Map<string, boolean>();
  flat.forEach((lesson, index) => {
    const previous = index > 0 ? flat[index - 1] : null;
    unlocked.set(
      lesson.id,
      unlockAll ||
        index === 0 ||
        Boolean(lesson.completed) ||
        Boolean(lesson.started) ||
        Boolean(previous?.completed),
    );
  });

  const toOverview = (lesson: LessonSpec, order: number, track: TrackSpec, moduleId: string): SessionOverview => {
    const beats = lesson.beats ?? 4;
    const isUnlocked = unlocked.get(lesson.id) ?? false;
    return {
      session: {
        session_id: lesson.id,
        module_id: moduleId,
        track_id: track.id,
        order,
        title: lesson.title,
        summary: `${lesson.title} summary`,
        lesson_id: `lesson.${lesson.id}`,
        objective_ids: [],
        callbacks: [],
        has_test: lesson.hasTest ?? false,
        is_capstone: false,
      },
      beat_count: beats,
      unlocked: isUnlocked,
      completed: lesson.completed ?? false,
      locked_reason: isUnlocked ? null : "Finish the previous lesson and pass its post-class test.",
      missing_prerequisites: [],
      started: lesson.started ?? Boolean(lesson.completed),
      completed_beat_count: lesson.completed ? beats : (lesson.doneBeats ?? 0),
      current_beat_id: null,
      assessment_passed: null,
      in_progress_assessment_id: lesson.testId ?? null,
    };
  };

  const overviews: TrackOverview[] = tracks.map((track) => {
    let order = 0;
    const modules = track.modules.map((group, moduleIndex) => ({
      module: {
        module_id: group.id,
        track_id: track.id,
        order: moduleIndex + 1,
        title: group.title,
        summary: `${group.title} summary`,
        session_ids: group.lessons.map((lesson) => lesson.id),
      },
      sessions: group.lessons.map((lesson) => toOverview(lesson, ++order, track, group.id)),
    }));
    const sessions = modules.flatMap((group) => group.sessions);
    return {
      track: {
        track_id: track.id,
        number: track.number,
        title: track.title,
        purpose: `${track.title} purpose`,
        module_ids: track.modules.map((group) => group.id),
      },
      modules,
      labs: track.labs ?? [],
      completed_count: sessions.filter((s) => s.completed).length,
      total_count: sessions.length,
      unlocked: sessions.some((s) => s.unlocked),
    };
  });

  return {
    tracks: overviews,
    concepts: [],
    mastery: {},
    unlock_all: unlockAll,
    resume_session_id: options.resumeId !== undefined ? options.resumeId : backendResume(flat, unlocked),
  };
}

function backendResume(flat: readonly LessonSpec[], unlocked: ReadonlyMap<string, boolean>): string | null {
  const open = (lesson: LessonSpec) => (unlocked.get(lesson.id) ?? false) && !lesson.completed;
  const started = flat.find((lesson) => lesson.started && open(lesson));
  if (started) return started.id;
  const next = flat.find(open);
  if (next) return next.id;
  return flat.at(-1)?.id ?? null;
}
