// Pure shaping for /progress: course progress bars, learned abilities preview,
// ideas worth a quick refresh, and practice lab decision briefs.
// Only plain fields leave this module; raw timestamps, confidence scores, and
// internal identifiers never surface in learner-facing strings.

import {
  afterYouCan,
  goalsOf,
  learned,
  worthAnotherLook,
  type LearnedCourse,
  type LearnedLesson,
} from "@/components/progress/abilities";
import { PROGRESS } from "@/copy/progress";
import type {
  CurriculumOverviewResponse,
  DecisionBriefsResponse,
  IdeaToRefresh,
  MasteryOverviewResponse,
} from "@/generated/api";
import type { DecisionBrief } from "@/generated/domain";
import type { StepNumber } from "@/generated/lesson-steps";
import {
  COURSE_CATALOG,
  FIRST_LESSON_ID,
  courseByTrackId,
  courseJourneyHref,
} from "@/lib/curriculum/courseCatalog";
import { companyName, labHref } from "@/lib/curriculum/practiceLabs";
import type { Outline } from "@/lib/findLessons";
import {
  buildProgressViewModel,
  labTitleFor,
  type ClassBar as AdapterClassBar,
  type ClassIdeas,
  type DecisionBriefEvidenceItem,
  type DecisionBriefRow as AdapterDecisionBriefRow,
  type IdeaRow,
  type LevelCount,
} from "@/lib/glassAdapters";
import { stepHref } from "@/lib/links";
import { readProgress, whereNext, type Progress } from "@/lib/progress";

export type {
  ClassIdeas,
  DecisionBriefEvidenceItem,
  IdeaRow,
  LearnedCourse,
  LearnedLesson,
  LevelCount,
};

export interface ClassBar extends AdapterClassBar {
  slug: string;
  href: string;
}

export interface RefreshRow {
  key: string;
  name: string;
  lessonTitle: string | null;
  classNumber: number;
  lessonId: string | null;
  href: string | null;
}

export interface DecisionBriefRow extends AdapterDecisionBriefRow {
  href: string;
  decisionSummary: string;
}

export interface FirstLessonPreview {
  lessonId: string;
  goals: readonly string[];
  currentStep: StepNumber | undefined;
}

export interface RefreshRowsOptions {
  progress?: Progress | null;
  curriculum?: Pick<CurriculumOverviewResponse, "tracks"> | null;
  outline?: Outline | null;
}

export interface DecisionBriefRowsOptions {
  /** Include skipped baseline snapshots (default false: skipped practices are not decisions). */
  includeBaselines?: boolean;
  /** Order newest-first instead of API's oldest-first order (default true). */
  newestFirst?: boolean;
}

export interface ProgressDashboardInput {
  curriculum?: CurriculumOverviewResponse | null;
  progress?: Progress | null;
  mastery?: Pick<MasteryOverviewResponse, "due_for_refresh"> | readonly IdeaToRefresh[] | null;
  briefs?: readonly DecisionBrief[] | Pick<DecisionBriefsResponse, "briefs"> | null;
  outline?: Outline | null;
}

export interface ProgressDashboardModel {
  totalLessons: number;
  completedLessons: number;
  overallPercent: number;
  testsTaken: number;
  started: boolean;
  classBars: ClassBar[];
  learnedCourses: LearnedCourse[];
  firstLesson: FirstLessonPreview;
  refreshRows: RefreshRow[];
  anchorTicker: string | null;
  decisionBriefRows: DecisionBriefRow[];
}

/** Pure map from session_id to learner-facing lesson title, derived from COURSE_CATALOG. */
export const LESSON_TITLE_MAP: ReadonlyMap<string, string> = new Map(
  COURSE_CATALOG.flatMap((course) => course.lessons.map((lesson) => [lesson.id, lesson.name])),
);

const LESSON_COURSE_NUMBER_MAP: ReadonlyMap<string, number> = new Map(
  COURSE_CATALOG.flatMap((course) =>
    course.lessons.map((lesson) => [lesson.id, course.courseNumber]),
  ),
);

function slugFromTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolveCourseSlug(trackId: string, courseNumber: number, title: string): string {
  return (
    courseByTrackId(trackId)?.slug ??
    COURSE_CATALOG.find((course) => course.courseNumber === courseNumber)?.slug ??
    slugFromTitle(title)
  );
}

/** Builds one progress bar per course from local/cached `Progress`. */
export function classBarsFromProgress(progress: Pick<Progress, "done">): ClassBar[] {
  const doneSet = new Set(progress.done);
  return COURSE_CATALOG.map((course) => {
    const total = course.lessons.length;
    const done = Math.min(
      course.lessons.filter((lesson) => doneSet.has(lesson.id)).length,
      total,
    );
    return {
      key: course.trackId,
      number: course.courseNumber,
      title: course.title,
      slug: course.slug,
      href: courseJourneyHref(course.slug),
      done,
      total,
      percent: total === 0 ? 0 : Math.round((done / total) * 100),
    };
  });
}

/** Builds one bar per course in course order, clamped to [0, total], with `/learn?course=<slug>` links. */
export function classBars(
  source: Pick<CurriculumOverviewResponse, "tracks"> | Pick<Progress, "done">,
): ClassBar[] {
  if (!("tracks" in source)) {
    return classBarsFromProgress(source);
  }
  return [...source.tracks]
    .sort((a, b) => a.track.number - b.track.number)
    .map((entry) => {
      const total = Math.max(0, entry.total_count);
      const done = Math.min(Math.max(0, entry.completed_count), total);
      const slug = resolveCourseSlug(entry.track.track_id, entry.track.number, entry.track.title);
      return {
        key: entry.track.track_id,
        number: entry.track.number,
        title: entry.track.title,
        slug,
        href: courseJourneyHref(slug),
        done,
        total,
        percent: total === 0 ? 0 : Math.round((done / total) * 100),
      };
    });
}

function buildSessionTrackMap(
  curriculum?: Pick<CurriculumOverviewResponse, "tracks"> | null,
): Map<string, number> {
  const map = new Map<string, number>();
  if (!curriculum) return map;
  for (const track of curriculum.tracks) {
    for (const mod of track.modules) {
      for (const entry of mod.sessions) {
        map.set(entry.session.session_id, track.track.number);
      }
    }
  }
  return map;
}

function resolveClassNumber(
  lessonId: string | null,
  sessionTrackMap: ReadonlyMap<string, number>,
): number {
  if (!lessonId) return 1;
  const fromCurriculum = sessionTrackMap.get(lessonId);
  if (fromCurriculum !== undefined) return fromCurriculum;
  const fromCatalog = LESSON_COURSE_NUMBER_MAP.get(lessonId);
  if (fromCatalog !== undefined) return fromCatalog;
  const match = lessonId.match(/^session\.(\d+)_/);
  if (match) {
    const parsed = Number(match[1]);
    if (parsed >= 1 && parsed <= 7) return parsed;
  }
  return 1;
}

function unwrapDueList(
  mastery: Pick<MasteryOverviewResponse, "due_for_refresh"> | readonly IdeaToRefresh[] | null | undefined,
): readonly IdeaToRefresh[] {
  if (!mastery) return [];
  return "due_for_refresh" in mastery ? (mastery.due_for_refresh ?? []) : mastery;
}

/** Builds refresh rows from `abilities.worthAnotherLook` (shaky short tests + faded finished lessons). */
export function refreshRowsFromAbilities(
  progress: Progress,
  mastery: Pick<MasteryOverviewResponse, "due_for_refresh"> | readonly IdeaToRefresh[] | null | undefined,
  outline: Outline,
  curriculum?: Pick<CurriculumOverviewResponse, "tracks"> | null,
): RefreshRow[] {
  const dueList = unwrapDueList(mastery);
  const sessionTrackMap = buildSessionTrackMap(curriculum);
  const lessonIds = worthAnotherLook(progress, [...dueList], outline);

  return lessonIds.map((lessonId) => {
    const goals = goalsOf(lessonId, outline);
    const rest = afterYouCan(goals[0] ?? "");
    const lessonTitle = LESSON_TITLE_MAP.get(lessonId) ?? null;
    return {
      key: lessonId,
      name: rest ? PROGRESS.stillAsk(rest) : (lessonTitle ?? "Revisit this lesson"),
      lessonTitle,
      classNumber: resolveClassNumber(lessonId, sessionTrackMap),
      lessonId,
      href: stepHref(lessonId, 1),
    };
  });
}

/**
 * Shapes ideas worth a quick refresh for `RefreshList`, linking every lesson to `?step=1`.
 * When `progress` and `outline` are provided, delegates to `abilities.worthAnotherLook`
 * so shaky short tests come first and fresh/unreached lessons are filtered out.
 */
export function refreshRows(
  mastery: Pick<MasteryOverviewResponse, "due_for_refresh"> | readonly IdeaToRefresh[] | null | undefined,
  options: RefreshRowsOptions = {},
): RefreshRow[] {
  if (options.progress && options.outline) {
    return refreshRowsFromAbilities(options.progress, mastery, options.outline, options.curriculum);
  }

  const dueList = unwrapDueList(mastery);
  const sessionTrackMap = buildSessionTrackMap(options.curriculum);
  const seen = new Set<string>();
  const rows: RefreshRow[] = [];

  for (let index = 0; index < dueList.length; index += 1) {
    const idea = dueList[index];
    const lessonId = idea.introduced_in_session_id ?? null;
    const key = idea.concept_id || lessonId || `refresh-${index}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const lessonTitle = lessonId ? (LESSON_TITLE_MAP.get(lessonId) ?? null) : null;
    const rawName = typeof idea.name === "string" ? idea.name.trim() : "";
    const goalRest =
      lessonId && options.outline ? afterYouCan(goalsOf(lessonId, options.outline)[0] ?? "") : null;
    const name = rawName || (goalRest ? PROGRESS.stillAsk(goalRest) : lessonTitle) || "Revisit this lesson";

    rows.push({
      key,
      name,
      lessonTitle,
      classNumber: resolveClassNumber(lessonId, sessionTrackMap),
      lessonId,
      href: lessonId ? stepHref(lessonId, 1) : null,
    });
  }

  return rows;
}

function resolveLabClassNumber(brief: Pick<DecisionBrief, "lab_id"> & { class_number?: number }): number {
  if (
    typeof brief.class_number === "number" &&
    Number.isInteger(brief.class_number) &&
    brief.class_number >= 1 &&
    brief.class_number <= 7
  ) {
    return brief.class_number;
  }
  const match = brief.lab_id.match(/^lab\.(\d+)_/);
  if (match) {
    const parsed = Number(match[1]);
    if (parsed >= 1 && parsed <= 7) return parsed;
  }
  return 1;
}

function unwrapBriefList(
  source: readonly DecisionBrief[] | Pick<DecisionBriefsResponse, "briefs"> | null | undefined,
): readonly DecisionBrief[] {
  if (!source) return [];
  return "briefs" in source ? (source.briefs ?? []) : source;
}

/**
 * Shapes saved practice lab decisions (`DecisionBrief[]` or `DecisionBriefsResponse`)
 * into plain learner-facing timeline rows with zero raw timestamps or internal ids.
 */
export function decisionBriefRows(
  source: readonly DecisionBrief[] | Pick<DecisionBriefsResponse, "briefs"> | null | undefined,
  options: DecisionBriefRowsOptions = {},
): DecisionBriefRow[] {
  const raw = unwrapBriefList(source);
  if (raw.length === 0) return [];
  const { includeBaselines = false, newestFirst = true } = options;

  const filtered = includeBaselines
    ? raw
    : raw.filter((brief) => !brief.verdict.is_baseline_snapshot);
  const ordered = newestFirst ? [...filtered].reverse() : [...filtered];

  return ordered.map((brief) => {
    const company = companyName(brief.ticker);
    const peerTicker =
      typeof brief.peer_ticker === "string" && brief.peer_ticker.trim().length > 0
        ? brief.peer_ticker.trim()
        : null;
    const peerCompany = peerTicker ? companyName(peerTicker) : null;
    const primaryCall = brief.verdict.primary_call;
    const secondaryCall = brief.verdict.secondary_call ?? null;
    const evidencePills = Array.isArray(brief.evidence_pills)
      ? brief.evidence_pills.map((pill) => ({
          label: pill.label,
          value: pill.formatted_value,
        }))
      : [];
    const revisionCount =
      typeof brief.revision_count === "number" && Number.isFinite(brief.revision_count)
        ? Math.max(0, Math.floor(brief.revision_count))
        : 0;

    return {
      key: brief.brief_id,
      labId: brief.lab_id,
      classNumber: resolveLabClassNumber(brief),
      labTitle: labTitleFor(brief.lab_id),
      ticker: brief.ticker,
      companyName: company,
      peerTicker,
      peerCompanyName: peerCompany,
      primaryCall,
      secondaryCall,
      evidencePills,
      falsifier: typeof brief.falsifier === "string" ? brief.falsifier.trim() : "",
      isBaselineSnapshot: Boolean(brief.verdict.is_baseline_snapshot),
      revisionCount,
      href: labHref(brief.lab_id, brief.ticker),
      decisionSummary: PROGRESS.decision(company, primaryCall, secondaryCall),
    };
  });
}

/** Preview of the learner's first (or next) lesson's 3 ability lines for the empty state. */
export function firstLessonPreview(
  progress: Progress,
  outline: Outline | null | undefined,
): FirstLessonPreview {
  const lessonId = whereNext(progress) ?? FIRST_LESSON_ID;
  const goals = outline ? goalsOf(lessonId, outline) : [];
  return {
    lessonId,
    goals,
    currentStep: progress.steps[lessonId],
  };
}

/** True when the learner has finished or started any lesson, or saved a practice decision. */
export function hasStarted(
  source: Pick<Progress, "done" | "steps"> | readonly LearnedCourse[],
  briefs: readonly DecisionBriefRow[] = [],
): boolean {
  if (briefs.some((row) => !row.isBaselineSnapshot)) return true;
  if ("done" in source) {
    return source.done.length > 0 || Object.keys(source.steps).length > 0;
  }
  return source.length > 0;
}

const EMPTY_PROGRESS: Progress = {
  openAll: false,
  resume: null,
  done: [],
  fresh: [],
  labsDone: [],
  open: [],
  steps: {},
  halfTest: null,
  testsTaken: 0,
  shaky: [],
};

/**
 * Combines `/api/curriculum` (or `useProgress()`'s `Progress`), `/api/mastery`,
 * `/api/labs/briefs`, and the lesson step `outline` into the complete view model
 * for `ProgressDashboard` and the four Liquid Glass progress cards.
 */
export function buildProgressDashboardModel(
  input: ProgressDashboardInput,
): ProgressDashboardModel {
  const progress =
    input.progress ?? (input.curriculum ? readProgress(input.curriculum) : EMPTY_PROGRESS);

  const rawDue = unwrapDueList(input.mastery);
  const rawBriefs = unwrapBriefList(input.briefs);
  const adapterVm = input.curriculum
    ? buildProgressViewModel(
        input.curriculum,
        input.mastery ? { evaluated_at: "", due_for_refresh: [...rawDue] } : null,
        input.briefs ? [...rawBriefs] : null,
        input.outline,
      )
    : null;

  const bars = input.curriculum ? classBars(input.curriculum) : classBarsFromProgress(progress);
  const learnedCourses = input.outline ? learned(progress, input.outline) : [];
  const firstLesson = firstLessonPreview(progress, input.outline);
  const refresh = refreshRows(input.mastery, {
    progress,
    curriculum: input.curriculum,
    outline: input.outline,
  });
  const briefs = decisionBriefRows(input.briefs);

  const totalLessons =
    adapterVm?.totalLessons ?? bars.reduce((sum, bar) => sum + bar.total, 0);
  const completedLessons =
    adapterVm?.completedLessons ?? bars.reduce((sum, bar) => sum + bar.done, 0);
  const overallPercent =
    totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);

  return {
    totalLessons,
    completedLessons,
    overallPercent,
    testsTaken: progress.testsTaken,
    started: hasStarted(progress, briefs),
    classBars: bars,
    learnedCourses,
    firstLesson,
    refreshRows: refresh,
    anchorTicker: briefs[0]?.ticker ?? null,
    decisionBriefRows: briefs,
  };
}
