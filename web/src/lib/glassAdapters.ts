// Pure zero-dependency type guards and compatibility adapters bridging restored
// Liquid Glass UI components onto the current backend contracts and lesson model.

import {
  goalsOf,
  learned,
  worthAnotherLook,
  type LearnedCourse,
} from "@/components/progress/abilities";
import { MASTERY_LEVELS, type MasteryLevel } from "@/copy/glass/labels";
import { LAB_TITLES } from "@/copy/lessons";
import type {
  CurriculumOverviewResponse,
  DecisionBriefsResponse,
  LabMilestoneOverview,
  LegacyAttempt,
  LegacyHistory,
  LegacyLesson,
  MasteryOverviewResponse,
  SessionOverview,
} from "@/generated/api";
import type { DecisionBrief } from "@/generated/domain";
import type { StepNumber } from "@/generated/lesson-steps";
import { courseByTrackId } from "@/lib/curriculum/courseCatalog";
import { companyName } from "@/lib/curriculum/practiceLabs";
import type { Outline } from "@/lib/findLessons";
import {
  OWN_VALUATION_INPUTS,
  type ForecastAssumptions,
  type GuidedValuationInputs,
} from "@/lib/finance/guidedValuation";
import type { Work } from "@/lib/lessonMemory";
import { readProgress } from "@/lib/progress";

// ── 1. Zero-zod primitive type guards & storage parsing ──────────────────────

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isString(value: unknown): value is string {
  return typeof value === "string";
}

export function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

export function isNonNegativeInt(value: unknown): value is number {
  return isNumber(value) && Number.isInteger(value) && value >= 0;
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isNumber(value);
}

function isNullableBoolean(value: unknown): value is boolean | null {
  return value === null || isBoolean(value);
}

/** Parses a JSON string and validates it with a type guard; returns null on any failure. */
export function parseStoredJson<T>(
  raw: string | null | undefined,
  guard: (value: unknown) => value is T,
): T | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return guard(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseStoredJsonOrDefault<T>(
  raw: string | null | undefined,
  guard: (value: unknown) => value is T,
  fallback: T,
): T {
  return parseStoredJson(raw, guard) ?? fallback;
}

// ── 2. Zero-zod validators for HistoryView & GuidedValuator ──────────────────

export function isLegacyLesson(value: unknown): value is LegacyLesson {
  if (!isRecord(value)) return false;
  return (
    isString(value.lesson_id) &&
    isString(value.title) &&
    isBoolean(value.started) &&
    isBoolean(value.finished) &&
    isBoolean(value.mastered) &&
    isNonNegativeInt(value.attempts) &&
    isNumber(value.best_score) &&
    isNullableNumber(value.last_score)
  );
}

export function isLegacyAttempt(value: unknown): value is LegacyAttempt {
  if (!isRecord(value)) return false;
  return (
    isString(value.lesson_id) &&
    isString(value.title) &&
    isString(value.assessment_id) &&
    isString(value.submitted_at) &&
    value.submitted_at.length > 0 &&
    !Number.isNaN(Date.parse(value.submitted_at)) &&
    isNullableNumber(value.score) &&
    isNullableNumber(value.max_score) &&
    isNullableBoolean(value.passed)
  );
}

export function isLegacyHistory(value: unknown): value is LegacyHistory {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.lessons) &&
    value.lessons.every(isLegacyLesson) &&
    Array.isArray(value.attempts) &&
    value.attempts.every(isLegacyAttempt) &&
    (value.next_offset === null || isNonNegativeInt(value.next_offset))
  );
}

/** Drop-in replacement for zod schema.parse on GET /api/course/history payloads. */
export function parseLegacyHistory(value: unknown): LegacyHistory {
  if (!isLegacyHistory(value)) {
    throw new Error("Invalid history response payload.");
  }
  return value;
}

const CURRENCY_CODE_RE = /^[A-Z]{0,3}$/;

export function isForecastAssumptions(value: unknown): value is ForecastAssumptions {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.growth) &&
    isNumber(value.margin) &&
    isNumber(value.depreciation) &&
    isNumber(value.equipmentSpending) &&
    isNumber(value.workingCapitalIncrease)
  );
}

function hasGuidedValuationCoreFields(value: Record<string, unknown>): boolean {
  return (
    isString(value.currency) &&
    CURRENCY_CODE_RE.test(value.currency) &&
    isNumber(value.revenue) &&
    isNumber(value.operatingExpenses) &&
    isNumber(value.unusualExpense) &&
    isBoolean(value.includeUnusualExpense) &&
    isNumber(value.depreciation) &&
    isNumber(value.equipmentSpending) &&
    isNumber(value.workingCapitalIncrease) &&
    isNumber(value.taxRate) &&
    Array.isArray(value.laterYears) &&
    value.laterYears.length === 2 &&
    isForecastAssumptions(value.laterYears[0]) &&
    isForecastAssumptions(value.laterYears[1]) &&
    isNumber(value.riskFreeRate) &&
    isNumber(value.marketPremium) &&
    isNumber(value.countryPremium) &&
    isNumber(value.beta) &&
    isNumber(value.debtSpread) &&
    isNumber(value.stableGrowth) &&
    isNumber(value.excessCash) &&
    isNumber(value.debt) &&
    isNumber(value.sensitivity)
  );
}

export function isGuidedValuationInputs(value: unknown): value is GuidedValuationInputs {
  if (!isRecord(value)) return false;
  return isString(value.country) && hasGuidedValuationCoreFields(value);
}

/**
 * Parses a stored GuidedValuator draft without zod. Also migrates older drafts
 * that did not store `country` by filling it from `fallback.country`.
 */
export function parseGuidedValuationDraft(
  raw: string | null | undefined,
  fallback: GuidedValuationInputs = OWN_VALUATION_INPUTS,
): GuidedValuationInputs {
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !hasGuidedValuationCoreFields(parsed)) return fallback;
    const country = isString(parsed.country) ? parsed.country : fallback.country;
    const laterYears = parsed.laterYears as [ForecastAssumptions, ForecastAssumptions];
    return {
      country,
      currency: parsed.currency as string,
      revenue: parsed.revenue as number,
      operatingExpenses: parsed.operatingExpenses as number,
      unusualExpense: parsed.unusualExpense as number,
      includeUnusualExpense: parsed.includeUnusualExpense as boolean,
      depreciation: parsed.depreciation as number,
      equipmentSpending: parsed.equipmentSpending as number,
      workingCapitalIncrease: parsed.workingCapitalIncrease as number,
      taxRate: parsed.taxRate as number,
      laterYears: [{ ...laterYears[0] }, { ...laterYears[1] }],
      riskFreeRate: parsed.riskFreeRate as number,
      marketPremium: parsed.marketPremium as number,
      countryPremium: parsed.countryPremium as number,
      beta: parsed.beta as number,
      debtSpread: parsed.debtSpread as number,
      stableGrowth: parsed.stableGrowth as number,
      excessCash: parsed.excessCash as number,
      debt: parsed.debt as number,
      sensitivity: parsed.sensitivity as number,
    };
  } catch {
    return fallback;
  }
}

// ── 3. Lesson step & progress adapter (3 steps, every lesson has a test) ─────

export const STEPS_PER_LESSON = 3 as const;

export interface SessionProgressSummary {
  totalSteps: typeof STEPS_PER_LESSON;
  /** Completed steps in 0..3 (0 if not started or on step 1; 3 when completed). */
  completedSteps: number;
  /** Current 1-based step (1..3) while in progress; null when completed or not started. */
  currentStep: StepNumber | null;
  completed: boolean;
  inProgress: boolean;
  unlocked: boolean;
  hasTest: true;
  inProgressAssessmentId: string | null;
  assessmentPassed: boolean | null;
}

export function stepFromBeatId(beatId: string | null): StepNumber | null {
  if (!beatId) return null;
  const match = beatId.match(/\.rung_([123])$/);
  if (!match) return null;
  return Number(match[1]) as StepNumber;
}

/** Extracts the step number (1..3, or 4 when finished locally) from lessonMemory.Work. */
export function keptStepFromWork(
  work: Pick<Work, "place" | "furthest"> | null | undefined,
): number | undefined {
  if (!work) return undefined;
  return work.place === 4 ? 4 : work.furthest;
}

function normalizeKeptStep(keptStep: number | undefined): 1 | 2 | 3 | 4 | null {
  if (keptStep === undefined || !Number.isInteger(keptStep)) return null;
  if (keptStep >= 1 && keptStep <= 4) return keptStep as 1 | 2 | 3 | 4;
  return null;
}

/**
 * Derives step progress (0..3), completed flag, in-progress flag, and hasTest: true
 * from a backend SessionOverview plus an optional local step from lessonMemory / keptProgress.
 */
export function sessionProgressSummary(
  session: SessionOverview,
  keptStep?: number,
): SessionProgressSummary {
  const local = normalizeKeptStep(keptStep);
  const completed = session.completed || local === 4;

  if (completed) {
    return {
      totalSteps: STEPS_PER_LESSON,
      completedSteps: STEPS_PER_LESSON,
      currentStep: null,
      completed: true,
      inProgress: false,
      unlocked: session.unlocked,
      hasTest: true,
      inProgressAssessmentId: session.in_progress_assessment_id,
      assessmentPassed: session.assessment_passed,
    };
  }

  const backendStep = stepFromBeatId(session.current_beat_id);
  const localStep = local !== null && local <= 3 ? (local as StepNumber) : null;
  const started = session.started || localStep !== null;

  if (!started) {
    return {
      totalSteps: STEPS_PER_LESSON,
      completedSteps: 0,
      currentStep: null,
      completed: false,
      inProgress: false,
      unlocked: session.unlocked,
      hasTest: true,
      inProgressAssessmentId: session.in_progress_assessment_id,
      assessmentPassed: session.assessment_passed,
    };
  }

  const resolvedStep = Math.max(backendStep ?? 1, localStep ?? 1) as StepNumber;
  return {
    totalSteps: STEPS_PER_LESSON,
    completedSteps: resolvedStep - 1,
    currentStep: resolvedStep,
    completed: false,
    inProgress: true,
    unlocked: session.unlocked,
    hasTest: true,
    inProgressAssessmentId: session.in_progress_assessment_id,
    assessmentPassed: session.assessment_passed,
  };
}

// ── 4. Optional Real-World Lab adapter (labs never block any lesson) ─────────

export interface OptionalLabPresentation {
  labId: string;
  trackId: string;
  classNumber: LabMilestoneOverview["class_number"];
  afterSessionId: string;
  title: string;
  summary: string;
  enabled: boolean;
  unlocked: boolean;
  completed: boolean;
  lockedReason: string | null;
  isOptional: true;
  isClassGate: false;
}

/** Practice labs are always optional and never block any lesson or course. */
export function isLabOptional(lab: Pick<LabMilestoneOverview, "lab_id">): true {
  void lab;
  return true;
}

/** Resolves a lab's learner-facing title from LAB_TITLES, falling back to its title or a plain label. */
export function labTitleFor(
  labOrId: string | Pick<LabMilestoneOverview, "lab_id" | "title">,
): string {
  const labId = typeof labOrId === "string" ? labOrId : labOrId.lab_id;
  if (Object.hasOwn(LAB_TITLES, labId)) {
    return LAB_TITLES[labId];
  }
  if (typeof labOrId !== "string" && labOrId.title.trim().length > 0) {
    return labOrId.title;
  }
  return "Real-World Lab";
}

export function toOptionalLabPresentation(lab: LabMilestoneOverview): OptionalLabPresentation {
  return {
    labId: lab.lab_id,
    trackId: lab.track_id,
    classNumber: lab.class_number,
    afterSessionId: lab.after_session_id,
    title: labTitleFor(lab),
    summary: lab.summary,
    enabled: lab.enabled,
    unlocked: lab.unlocked,
    completed: lab.completed,
    lockedReason: lab.locked_reason,
    isOptional: isLabOptional(lab),
    isClassGate: false,
  };
}

// ── 5. Progress dashboard view model ─────────────────────────────────────────

export interface ClassBar {
  key: string;
  number: number;
  title: string;
  done: number;
  total: number;
  percent: number;
}

export interface IdeaRow {
  key: string;
  lessonId: string;
  name: string;
  level: MasteryLevel;
  goals: readonly string[];
}

export interface ClassIdeas {
  key: string;
  number: number;
  title: string;
  ideas: IdeaRow[];
  started: boolean;
}

export interface RefreshRow {
  key: string;
  name: string;
  classNumber: number;
  lessonId: string | null;
}

export interface LevelCount {
  level: MasteryLevel;
  count: number;
}

export interface DecisionBriefEvidenceItem {
  label: string;
  value: string;
}

export interface DecisionBriefRow {
  key: string;
  labId: string;
  classNumber: number;
  labTitle: string;
  ticker: string;
  companyName: string;
  peerTicker: string | null;
  peerCompanyName: string | null;
  primaryCall: string;
  secondaryCall: string | null;
  evidencePills: DecisionBriefEvidenceItem[];
  falsifier: string;
  isBaselineSnapshot: boolean;
  revisionCount: number;
}

export interface ProgressViewModel {
  evaluatedAt: string | null;
  totalLessons: number;
  completedLessons: number;
  overallPercent: number;
  testsTaken: number;
  started: boolean;
  classBars: ClassBar[];
  classIdeas: ClassIdeas[];
  levelCounts: LevelCount[];
  refreshRows: RefreshRow[];
  worthAnotherLookIds: string[];
  learnedCourses: LearnedCourse[];
  anchorTicker: string | null;
  briefRows: DecisionBriefRow[];
  submittedBriefRows: DecisionBriefRow[];
}

function classNumberForSession(
  sessionId: string | null,
  sessionTrackMap: ReadonlyMap<string, number>,
): number {
  if (!sessionId) return 1;
  const mapped = sessionTrackMap.get(sessionId);
  if (mapped !== undefined) return mapped;
  const match = sessionId.match(/^session\.(\d+)_/);
  if (match) {
    const parsed = Number(match[1]);
    if (parsed >= 1 && parsed <= 7) return parsed;
  }
  return 1;
}

function unwrapBriefs(
  briefs: readonly DecisionBrief[] | DecisionBriefsResponse | null | undefined,
): readonly DecisionBrief[] {
  if (!briefs) return [];
  return "briefs" in briefs ? briefs.briefs : briefs;
}

/**
 * Combines /api/curriculum, abilities.ts, mastery.due_for_refresh, and DecisionBrief[]
 * into clean structures for ProgressDashboard, ClassProgress, RefreshList, WhatYouKnow,
 * and DecisionBriefTimeline.
 */
export function buildProgressViewModel(
  curriculum: CurriculumOverviewResponse,
  mastery: MasteryOverviewResponse | null | undefined,
  briefs: readonly DecisionBrief[] | DecisionBriefsResponse | null | undefined,
  outline?: Outline | null,
): ProgressViewModel {
  const sortedTracks = [...curriculum.tracks].sort((a, b) => a.track.number - b.track.number);
  const dueList = mastery?.due_for_refresh ?? [];
  const dueSessionIds = new Set(
    dueList
      .map((item) => item.introduced_in_session_id)
      .filter((id): id is string => id !== null),
  );

  const sessionTrackMap = new Map<string, number>();
  for (const track of sortedTracks) {
    for (const mod of track.modules) {
      for (const entry of mod.sessions) {
        sessionTrackMap.set(entry.session.session_id, track.track.number);
      }
    }
  }

  const classBars: ClassBar[] = sortedTracks.map((entry) => {
    const total = Math.max(0, entry.total_count);
    const done = Math.min(Math.max(0, entry.completed_count), total);
    return {
      key: entry.track.track_id,
      number: entry.track.number,
      title: entry.track.title,
      done,
      total,
      percent: total === 0 ? 0 : Math.round((done / total) * 100),
    };
  });

  const allIdeas: IdeaRow[] = [];
  const classIdeas: ClassIdeas[] = sortedTracks.map((entry) => {
    const orderedSessions = [...entry.modules]
      .sort((a, b) => a.module.order - b.module.order)
      .flatMap((mod) => [...mod.sessions].sort((a, b) => a.session.order - b.session.order));

    const ideas: IdeaRow[] = orderedSessions.map((item) => {
      const id = item.session.session_id;
      let level: MasteryLevel;
      if (item.completed) {
        level =
          item.assessment_passed === false || dueSessionIds.has(id) ? "working" : "solid";
      } else if (item.started) {
        level = "introduced";
      } else {
        level = "unseen";
      }

      const row: IdeaRow = {
        key: id,
        lessonId: id,
        name: item.session.name || item.session.title,
        level,
        goals: outline ? goalsOf(id, outline) : [],
      };
      allIdeas.push(row);
      return row;
    });

    const catalogEntry = courseByTrackId(entry.track.track_id);
    return {
      key: entry.track.track_id,
      number: entry.track.number,
      title: entry.track.title || catalogEntry?.title || `Course ${entry.track.number}`,
      ideas,
      started: ideas.some((idea) => idea.level !== "unseen"),
    };
  });

  const levelCounts: LevelCount[] = [...MASTERY_LEVELS].reverse().map((level) => ({
    level,
    count: allIdeas.filter((idea) => idea.level === level).length,
  }));

  const refreshRows: RefreshRow[] = dueList.map((idea) => ({
    key: idea.concept_id,
    name: idea.name,
    classNumber: classNumberForSession(idea.introduced_in_session_id, sessionTrackMap),
    lessonId: idea.introduced_in_session_id,
  }));

  const rawBriefs = unwrapBriefs(briefs);
  const briefRows: DecisionBriefRow[] = rawBriefs.map((brief) => ({
    key: brief.brief_id,
    labId: brief.lab_id,
    classNumber: brief.class_number,
    labTitle: labTitleFor(brief.lab_id),
    ticker: brief.ticker,
    companyName: companyName(brief.ticker),
    peerTicker: brief.peer_ticker || null,
    peerCompanyName: brief.peer_ticker ? companyName(brief.peer_ticker) : null,
    primaryCall: brief.verdict.primary_call,
    secondaryCall: brief.verdict.secondary_call ?? null,
    evidencePills: brief.evidence_pills.map((pill) => ({
      label: pill.label,
      value: pill.formatted_value,
    })),
    falsifier: brief.falsifier,
    isBaselineSnapshot: brief.verdict.is_baseline_snapshot,
    revisionCount: brief.revision_count,
  }));

  const submittedBriefRows = briefRows.filter((row) => !row.isBaselineSnapshot);
  const anchorTicker = submittedBriefRows[0]?.ticker ?? briefRows[0]?.ticker ?? null;

  const progress = readProgress(curriculum);
  const learnedCourses = outline ? learned(progress, outline) : [];
  const worthAnotherLookIds = outline ? worthAnotherLook(progress, dueList, outline) : [];

  const totalLessons = classBars.reduce((sum, bar) => sum + bar.total, 0);
  const completedLessons = classBars.reduce((sum, bar) => sum + bar.done, 0);
  const overallPercent =
    totalLessons === 0 ? 0 : Math.round((completedLessons / totalLessons) * 100);
  const started =
    allIdeas.some((idea) => idea.level !== "unseen") || submittedBriefRows.length > 0;

  return {
    evaluatedAt: mastery?.evaluated_at ?? null,
    totalLessons,
    completedLessons,
    overallPercent,
    testsTaken: progress.testsTaken,
    started,
    classBars,
    classIdeas,
    levelCounts,
    refreshRows,
    worthAnotherLookIds,
    learnedCourses,
    anchorTicker,
    briefRows,
    submittedBriefRows,
  };
}
