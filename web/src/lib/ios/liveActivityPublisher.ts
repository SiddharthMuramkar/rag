"use client";

import { useEffect, useRef } from "react";
import { iosBridge, isNativeBridgeHost } from "./bridge";

export type LiveActivityLessonStep = "welcome" | "concept" | "visual" | "quiz" | "mastery";
export type LiveActivityTutorPhase =
  | "idle"
  | "retrieving"
  | "synthesizing"
  | "streaming"
  | "waiting_answer"
  | "mastered";

export const LIVE_ACTIVITY_MAX_BYTES = 1500;
const MAX_COURSE_TITLE_LEN = 36;
const MAX_LESSON_TITLE_LEN = 56;
const MAX_WIDGET_NAME_LEN = 28;
const MAX_STEP_ID_LEN = 128;

export interface LiveActivityContentState {
  courseTitle: string;
  lessonTitle: string;
  lessonStep: LiveActivityLessonStep;
  tutorPhase: LiveActivityTutorPhase;
  progressPct: number;
  activeWidgetName: string | null;
  isConfusionMode: boolean;
  stepIndex: number;
  activeStepId: string | null;
  quizAnswered: number | null;
  quizTotal: number | null;
  examScorePct: number | null;
  examUnlocked: boolean;
  streakCount: number;
  sessionStartedAtEpoch: number;
}

export interface LiveActivitySyncInput {
  active: boolean;
  courseSlug: string;
  courseCode?: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  totalSteps: number;
  stepIndex: number;
  activeStepId?: string | null;
  phase?: string | null;
  busy?: boolean;
  hasStreamingText?: boolean;
  activeWidgetName?: string | null;
  activeWidgetPreset?: string | null;
  isConfusionMode?: boolean;
  isWelcome?: boolean;
  stepStatus?: string | null;
  waitingForInteraction?: boolean;
  examActive?: boolean;
  examStatus?: "idle" | "loading" | "ready" | "grading" | "graded" | null;
  examUnlocked?: boolean;
  quizAnswered?: number | null;
  quizTotal?: number | null;
  examScorePct?: number | null;
  mastered?: boolean;
  progressPct?: number;
  completedStepsCount?: number;
  streakCount?: number;
  masteredLessonsCount?: number;
  totalLessonsCount?: number;
  completedCoursesCount?: number;
  totalCoursesCount?: number;
  sessionStartedAtEpoch?: number;
}

export type LiveActivitySyncParams = LiveActivitySyncInput;

const CALCULATOR_PRESET_LABELS: Readonly<Record<string, string>> = Object.freeze({
  wacc: "WACC Calc",
  capm_beta: "CAPM Beta",
  dcf_tv: "DCF Terminal",
  npv_irr: "NPV & IRR",
  debt_tradeoff: "Debt Trade-Off",
  tvm_pv_fv: "TVM Calc",
  bond_valuation: "Bond Pricer",
  fcff_reinvestment: "FCFF Model",
  custom: "Valuation Calc",
});

const WIDGET_SHORT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  ValuationCalculator: "Valuation Calc",
  SensitivityMatrix: "Sensitivity Grid",
  FinancialComparisonTable: "Comparison Table",
  CashFlowTimelineChart: "Cash Flow Timeline",
  CapitalStructureCurveChart: "Capital Structure",
  FinancialStatementBridge: "Statement Bridge",
  DistributionChart: "Risk Distribution",
  CompoundGrowthVisualizer: "Compound Growth",
  ConceptBreakdownMap: "Concept Map",
  CorporateLifeCycleMap: "Life Cycle Map",
  FormulaBreakdownCard: "Formula Breakdown",
  ConceptQuizCard: "Concept Check",
  LessonAssessmentCard: "Mastery Test",
  SlideDeckViewer: "Lecture Slides",
  LectureVideoCard: "Lecture Clip",
  SourceCitationCard: "Lecture Citation",
  ExcerptComparisonPanel: "Notes Excerpt",
});

const COURSE_SLUG_CODES: Readonly<Record<string, string>> = Object.freeze({
  accounting: "ACC-101",
  "corporate-finance": "FIN-201",
  valuation: "VAL-301",
  "investment-philosophies": "INV-310",
  "markets-and-macro": "MAC-250",
  "advanced-valuation": "VAL-401",
  capstone: "CAP-500",
});

/** Maps all 17 catalog WidgetNames + 8 calculator presets to `<= 28`-char Dynamic Island labels. */
export function mapWidgetToShortLabel(
  widgetName?: string | null,
  preset?: string | null,
): string | null {
  const trimmedName = widgetName?.trim();
  if (!trimmedName) return null;

  if (trimmedName === "ValuationCalculator") {
    const normalizedPreset = preset?.trim().toLowerCase();
    if (normalizedPreset && normalizedPreset in CALCULATOR_PRESET_LABELS) {
      return CALCULATOR_PRESET_LABELS[normalizedPreset]!;
    }
    return WIDGET_SHORT_LABELS.ValuationCalculator;
  }

  if (trimmedName in WIDGET_SHORT_LABELS) {
    return WIDGET_SHORT_LABELS[trimmedName]!;
  }

  return trimmedName.slice(0, MAX_WIDGET_NAME_LEN);
}

/** Resolves compact native-only course code for Dynamic Island payloads (never rendered in web DOM). */
export function resolveNativeCourseCode(courseSlug: string, explicitCourseCode?: string): string {
  const trimmed = explicitCourseCode?.trim();
  if (trimmed) return trimmed.slice(0, 12);
  const key = courseSlug.trim().toLowerCase();
  if (key in COURSE_SLUG_CODES) {
    return COURSE_SLUG_CODES[key]!;
  }
  const letters = key.replace(/[^a-z]/g, "").slice(0, 3).toUpperCase() || "FIN";
  return `${letters}-101`;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function deriveLessonStep(input: LiveActivitySyncInput): LiveActivityLessonStep {
  if (input.mastered) return "mastery";
  if (
    input.examActive ||
    input.examStatus === "loading" ||
    input.examStatus === "ready" ||
    input.examStatus === "grading" ||
    input.activeWidgetName === "LessonAssessmentCard" ||
    input.activeWidgetName === "ConceptQuizCard"
  ) {
    return "quiz";
  }
  if (input.isWelcome) return "welcome";
  if (
    input.isConfusionMode ||
    input.phase === "composing_ui" ||
    input.stepStatus === "interacted" ||
    Boolean(input.activeWidgetName?.trim())
  ) {
    return "visual";
  }
  return "concept";
}

function deriveTutorPhase(input: LiveActivitySyncInput): LiveActivityTutorPhase {
  if (input.mastered) return "mastered";
  if (input.examStatus === "loading" || input.examStatus === "grading") {
    return "synthesizing";
  }
  if (input.busy) {
    const normalizedPhase = input.phase?.trim().toLowerCase();
    if (normalizedPhase === "retrieving" || normalizedPhase === "reranking") {
      return "retrieving";
    }
    if (normalizedPhase === "composing_ui") {
      return "synthesizing";
    }
    if (input.hasStreamingText) {
      return "streaming";
    }
    return "synthesizing";
  }
  if (
    input.examActive ||
    input.examStatus === "ready" ||
    input.waitingForInteraction ||
    input.stepStatus === "active" ||
    input.stepStatus === "interacted"
  ) {
    return "waiting_answer";
  }
  return "idle";
}

function deriveProgressPct(input: LiveActivitySyncInput): number {
  if (input.mastered) return 100;
  if (typeof input.progressPct === "number" && Number.isFinite(input.progressPct)) {
    return clampInt(input.progressPct, 0, 100);
  }
  const safeTotalSteps = Math.max(1, Math.round(input.totalSteps));
  if (typeof input.completedStepsCount === "number" && Number.isFinite(input.completedStepsCount)) {
    return clampInt((Math.max(0, input.completedStepsCount) / (safeTotalSteps + 1)) * 100, 0, 99);
  }
  const clampedStep = clampInt(input.stepIndex, 1, safeTotalSteps);
  return clampInt((clampedStep / (safeTotalSteps + 1)) * 100, 0, 99);
}

/** Pure reducer producing a compact (< 1,500-byte) ActivityKit ContentState snapshot. */
export function deriveLiveActivityState(input: LiveActivitySyncInput): LiveActivityContentState {
  const activeStepId =
    typeof input.activeStepId === "string" && input.activeStepId.trim().length > 0
      ? input.activeStepId.trim().slice(0, MAX_STEP_ID_LEN)
      : null;

  const quizAnswered =
    typeof input.quizAnswered === "number" && Number.isFinite(input.quizAnswered)
      ? Math.max(0, Math.round(input.quizAnswered))
      : null;
  const quizTotal =
    typeof input.quizTotal === "number" && Number.isFinite(input.quizTotal)
      ? Math.max(0, Math.round(input.quizTotal))
      : null;
  const examScorePct =
    typeof input.examScorePct === "number" && Number.isFinite(input.examScorePct)
      ? clampInt(input.examScorePct, 0, 100)
      : null;

  const sessionStartedAtEpoch =
    typeof input.sessionStartedAtEpoch === "number" && Number.isFinite(input.sessionStartedAtEpoch)
      ? Math.floor(input.sessionStartedAtEpoch)
      : Math.floor(Date.now() / 1000);

  return {
    courseTitle: input.courseTitle.trim().slice(0, MAX_COURSE_TITLE_LEN),
    lessonTitle: input.lessonTitle.trim().slice(0, MAX_LESSON_TITLE_LEN),
    lessonStep: deriveLessonStep(input),
    tutorPhase: deriveTutorPhase(input),
    progressPct: deriveProgressPct(input),
    activeWidgetName: mapWidgetToShortLabel(input.activeWidgetName, input.activeWidgetPreset),
    isConfusionMode: Boolean(input.isConfusionMode),
    stepIndex: Math.max(1, Math.round(input.stepIndex)),
    activeStepId,
    quizAnswered,
    quizTotal,
    examScorePct,
    examUnlocked: Boolean(input.examUnlocked),
    streakCount: Math.max(0, Math.round(input.streakCount ?? 0)),
    sessionStartedAtEpoch,
  };
}

/** Returns UTF-8 JSON byte size of a Live Activity state or envelope for ceiling assertions. */
export function measureLiveActivityBytes(payload: unknown): number {
  const encoded = JSON.stringify(payload);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(encoded).length;
  }
  return encoded.length;
}

function semanticCoalescingKey(state: LiveActivityContentState): string {
  // Intentionally excludes `sessionStartedAtEpoch` so elapsed time never causes updates.
  return JSON.stringify({
    courseTitle: state.courseTitle,
    lessonTitle: state.lessonTitle,
    lessonStep: state.lessonStep,
    tutorPhase: state.tutorPhase,
    progressPct: state.progressPct,
    activeWidgetName: state.activeWidgetName,
    isConfusionMode: state.isConfusionMode,
    stepIndex: state.stepIndex,
    activeStepId: state.activeStepId,
    quizAnswered: state.quizAnswered,
    quizTotal: state.quizTotal,
    examScorePct: state.examScorePct,
    examUnlocked: state.examUnlocked,
    streakCount: state.streakCount,
  });
}

/**
 * Synchronizes lesson & tutor state to native iOS Dynamic Island Live Activities and WidgetKit.
 *
 * Strictly coalesces updates on semantic transitions — NEVER fires per streaming `answer_delta`
 * token — and cleans up cleanly via `liveActivity.end` when leaving a lesson or unmounting.
 */
export function useLiveActivitySync(params: LiveActivitySyncParams): void {
  const {
    active,
    courseSlug,
    courseCode,
    courseTitle,
    lessonId,
    lessonTitle,
    totalSteps,
    stepIndex,
    activeStepId,
    phase,
    busy,
    hasStreamingText,
    activeWidgetName,
    activeWidgetPreset,
    isConfusionMode,
    isWelcome,
    stepStatus,
    waitingForInteraction,
    examActive,
    examStatus,
    examUnlocked,
    quizAnswered,
    quizTotal,
    examScorePct,
    mastered,
    progressPct,
    completedStepsCount,
    streakCount,
    masteredLessonsCount,
    totalLessonsCount,
    completedCoursesCount,
    totalCoursesCount,
    sessionStartedAtEpoch,
  } = params;

  const startedLessonIdRef = useRef<string | null>(null);
  const sessionStartedAtRef = useRef<number>(0);
  const lastSemanticKeyRef = useRef<string | null>(null);
  const lastStateRef = useRef<LiveActivityContentState | null>(null);
  const lastWidgetSyncKeyRef = useRef<string | null>(null);
  const lastBusyRef = useRef<boolean | null>(null);

  // Sync active streaming turn state to Swift so UIApplication.beginBackgroundTask protects live SSE.
  useEffect(() => {
    if (!isNativeBridgeHost()) return;
    const isBusy = Boolean(active && busy);
    if (lastBusyRef.current === isBusy) return;
    lastBusyRef.current = isBusy;
    void iosBridge.viewport.setTurnActive({ active: isBusy });
  }, [active, busy]);

  // Manage liveActivity.start / coalesced liveActivity.update / liveActivity.end & widget.syncProgress.
  useEffect(() => {
    if (!isNativeBridgeHost()) return;

    if (!active || !lessonId) {
      if (startedLessonIdRef.current) {
        const endingLessonId = startedLessonIdRef.current;
        const finalState = lastStateRef.current;
        const wasMastered = finalState?.tutorPhase === "mastered";
        startedLessonIdRef.current = null;
        lastSemanticKeyRef.current = null;
        lastStateRef.current = null;
        void iosBridge.liveActivity.end({
          lessonId: endingLessonId,
          dismissalPolicy: wasMastered ? "after_30m" : "default",
          ...(finalState ? { finalState } : {}),
        });
      }
      return;
    }

    const isNewLesson = startedLessonIdRef.current !== lessonId;
    if (isNewLesson) {
      if (startedLessonIdRef.current) {
        void iosBridge.liveActivity.end({
          lessonId: startedLessonIdRef.current,
          dismissalPolicy: "immediate",
        });
      }
      sessionStartedAtRef.current =
        typeof sessionStartedAtEpoch === "number"
          ? Math.floor(sessionStartedAtEpoch)
          : Math.floor(Date.now() / 1000);
      lastSemanticKeyRef.current = null;
    }

    const state = deriveLiveActivityState({
      active,
      courseSlug,
      courseCode,
      courseTitle,
      lessonId,
      lessonTitle,
      totalSteps,
      stepIndex,
      activeStepId,
      phase,
      busy,
      hasStreamingText,
      activeWidgetName,
      activeWidgetPreset,
      isConfusionMode,
      isWelcome,
      stepStatus,
      waitingForInteraction,
      examActive,
      examStatus,
      examUnlocked,
      quizAnswered,
      quizTotal,
      examScorePct,
      mastered,
      progressPct,
      completedStepsCount,
      streakCount,
      masteredLessonsCount,
      totalLessonsCount,
      completedCoursesCount,
      totalCoursesCount,
      sessionStartedAtEpoch: sessionStartedAtRef.current,
    });
    const nextSemanticKey = semanticCoalescingKey(state);
    lastStateRef.current = state;

    if (isNewLesson) {
      startedLessonIdRef.current = lessonId;
      lastSemanticKeyRef.current = nextSemanticKey;
      const startPayload = {
        courseSlug,
        courseCode: resolveNativeCourseCode(courseSlug, courseCode),
        lessonId,
        lessonTitle: state.lessonTitle,
        totalSteps: Math.max(1, Math.round(totalSteps)),
        state,
      };
      if (measureLiveActivityBytes(startPayload) < LIVE_ACTIVITY_MAX_BYTES) {
        void iosBridge.liveActivity.start(startPayload);
      }
    } else if (nextSemanticKey !== lastSemanticKeyRef.current) {
      lastSemanticKeyRef.current = nextSemanticKey;
      const updatePayload = {
        lessonId,
        state,
      };
      if (measureLiveActivityBytes(updatePayload) < LIVE_ACTIVITY_MAX_BYTES) {
        void iosBridge.liveActivity.update(updatePayload);
      }
    }

    // Sync WidgetKit progress snapshot on mastery or when mastery counters update.
    if (mastered || typeof masteredLessonsCount === "number") {
      const masteredLessons = Math.max(0, Math.round(masteredLessonsCount ?? (mastered ? 1 : 0)));
      const totalLessons = Math.max(masteredLessons, Math.round(totalLessonsCount ?? 45));
      const completedCourses = Math.max(0, Math.round(completedCoursesCount ?? 0));
      const totalCourses = Math.max(completedCourses, Math.round(totalCoursesCount ?? 7));
      const widgetKey = `${masteredLessons}/${totalLessons}:${completedCourses}/${totalCourses}:${lessonId}:${state.progressPct}:${state.streakCount}`;
      if (widgetKey !== lastWidgetSyncKeyRef.current && (mastered || isNewLesson)) {
        lastWidgetSyncKeyRef.current = widgetKey;
        void iosBridge.widget.syncProgress({
          masteredLessons,
          totalLessons,
          completedCourses,
          totalCourses,
          currentCourseSlug: courseSlug,
          currentCourseTitle: state.courseTitle,
          currentLessonId: lessonId,
          currentLessonTitle: state.lessonTitle,
          currentLessonPercent: state.progressPct,
          streakCount: state.streakCount,
          updatedAtEpochMs: Date.now(),
        });
      }
    }
  }, [
    active,
    courseSlug,
    courseCode,
    courseTitle,
    lessonId,
    lessonTitle,
    totalSteps,
    stepIndex,
    activeStepId,
    phase,
    busy,
    hasStreamingText,
    activeWidgetName,
    activeWidgetPreset,
    isConfusionMode,
    isWelcome,
    stepStatus,
    waitingForInteraction,
    examActive,
    examStatus,
    examUnlocked,
    quizAnswered,
    quizTotal,
    examScorePct,
    mastered,
    progressPct,
    completedStepsCount,
    streakCount,
    masteredLessonsCount,
    totalLessonsCount,
    completedCoursesCount,
    totalCoursesCount,
    sessionStartedAtEpoch,
  ]);

  // End active Live Activity and release turn background task cleanly on unmount.
  useEffect(() => {
    return () => {
      if (!isNativeBridgeHost()) return;
      if (lastBusyRef.current) {
        lastBusyRef.current = false;
        void iosBridge.viewport.setTurnActive({ active: false });
      }
      if (startedLessonIdRef.current) {
        const endingLessonId = startedLessonIdRef.current;
        const finalState = lastStateRef.current;
        const wasMastered = finalState?.tutorPhase === "mastered";
        startedLessonIdRef.current = null;
        lastSemanticKeyRef.current = null;
        lastStateRef.current = null;
        void iosBridge.liveActivity.end({
          lessonId: endingLessonId,
          dismissalPolicy: wasMastered ? "after_30m" : "default",
          ...(finalState ? { finalState } : {}),
        });
      }
    };
  }, []);
}
