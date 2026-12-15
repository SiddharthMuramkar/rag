"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import {
  CourseCompletionModal,
  type MasteryCelebration,
} from "@/components/studio/CourseCompletionModal";
import { LessonMasteryBanner } from "@/components/studio/LessonMasteryBanner";
import {
  AdaptiveWidgetBadge,
  CourseTurnFooter,
  DEFAULT_LOCK_REASON,
  DetourBanner,
  ExamStage,
  ExperimentBanner,
  LessonIntro,
  LessonLocked,
  LessonStageEmpty,
  SimplerVisualPending,
} from "@/components/studio/LessonStage";
import {
  ResizableSplitPane,
  useSplitRatio,
  type MobilePane,
  type PaneMaximize,
} from "@/components/studio/ResizableSplitPane";
import { SourcesSheet } from "@/components/studio/SourcesSheet";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { SyllabusDrawer } from "@/components/studio/SyllabusDrawer";
import type { LessonWidgetContextValue } from "@/components/studio/WidgetInteractionBar";
import { WidgetStageBody } from "@/components/studio/WidgetStagePane";
import {
  WIDGETS_SURFACE_ID,
  type CourseJourneySummary,
  type LessonUnlockStatus,
} from "@/lib/a2ui/schemas";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import { masteryCelebrationOf } from "@/lib/course/celebration";
import { railCta, type LessonCta } from "@/lib/course/lessonFlow";
import { JOURNEY_HREF } from "@/lib/course/routes";
import type { CourseTurn, LearnerStateStore, StudioMode } from "@/lib/course/types";
import { useCourseSession, type SessionLesson } from "@/lib/course/useCourseSession";
import {
  findLesson,
  getCourseBySlug,
  getNextUnit,
  getUnitById,
  type CourseModule,
  type LessonUnit,
} from "@/lib/curriculum/curriculum";
import { useCourseProgress } from "@/lib/curriculum/useCourseProgress";
import { Composer } from "./Composer";
import { ErrorBanner } from "./ErrorBanner";
import { StarterGallery } from "./StarterGallery";
import { TurnView } from "./TurnView";

const STACKED_LESSON_QUERY = "(max-width: 63.999rem)";

function subscribeToLessonViewport(listener: () => void) {
  const query = window.matchMedia?.(STACKED_LESSON_QUERY);
  query?.addEventListener("change", listener);
  return () => query?.removeEventListener("change", listener);
}

function lessonViewportIsNarrow() {
  return window.matchMedia?.(STACKED_LESSON_QUERY).matches ?? false;
}

type Props = {
  initialModule?: string | null;
  initialPrompt?: string | null;
  /** A lesson to open in Lesson Flow mode (`?lesson=`). */
  initialLessonId?: string | null;
  /** The workspace mode to open in (`?mode=`); defaults to Open Q&A for a prompt, else Lesson Flow in a course. */
  initialMode?: StudioMode | null;
  onNavigateCourse?: (slug: string | null, mode?: StudioMode) => void;
  /**
   * Called when the open lesson changes, to keep the URL in step. Returns true when the page navigates away to
   * open it (another course's page), so the workspace does not start a step it is about to leave.
   */
  onLessonChange?: (courseSlug: string, lessonId: string) => boolean | void;
  /** Back to the 7-course journey map; defaults to a full navigation there. */
  onOpenJourney?: () => void;
};

/** The session's view of a syllabus lesson. */
export function sessionLessonOf(unit: LessonUnit): SessionLesson {
  const found = findLesson(unit.id);
  return {
    id: unit.id,
    courseSlug: found?.course.slug ?? "",
    title: unit.title,
    stepIds: unit.steps.map((step) => step.id),
    stepTitles: Object.fromEntries(unit.steps.map((step) => [step.id, step.title])),
    stepWidgets: Object.fromEntries(unit.steps.map((step) => [step.id, step.widget])),
    examStepId: unit.examStepId,
  };
}

/**
 * What the server's journey says of one lesson (open or locked, and why), or null when the journey has not
 * arrived or does not list it.
 */
export function journeyLessonOf(
  journey: CourseJourneySummary | null,
  lessonId: string,
): LessonUnlockStatus | null {
  for (const course of journey?.courses ?? []) {
    const lesson = course.lessons.find((item) => item.lesson_id === lessonId);
    if (lesson) return lesson;
  }
  return null;
}

/**
 * Where a lesson with nothing in its thread stands:
 * - `open`: the lesson can be worked on (unstarted lessons auto-welcome).
 * - `pending`: waiting on journey lock status or navigating away.
 * - `locked`: locked by sequential mastery progression.
 */
export type LessonGate = "open" | "pending" | "locked";

/** The lesson to open for a course: the first one not yet mastered, else the first. */
export function nextLessonToLearn(
  course: CourseModule,
  isMastered: (lessonId: string) => boolean,
): LessonUnit | null {
  return course.units.find((unit) => !isMastered(unit.id)) ?? course.units[0] ?? null;
}

function turnTone(turn: CourseTurn): "question" | "step" | "interaction" {
  if (turn.kind === "user_message" || turn.kind === "still_confused") return "question";
  if (turn.kind === "widget_interaction") return "interaction";
  return "step";
}

/**
 * Single-row 52px Liquid Glass Lesson Studio:
 * - Top bar (52px): StudioHeader (.lg-glass-bar) with Back, split-typography Lesson breadcrumb,
 *   ambient LessonStepPopover + 2px hairline progress (or floating Q&A Filters popover), and quiet Account/More menu.
 * - Below: Headerless ResizableSplitPane (Tutor chat + overlaid floating glass Composer on left;
 *   elevated Visual stage + floating expand orb + sticky Sources pill opening SourcesSheet on right).
 */
export function RagWorkspace(props: Props) {
  const { user, loading, enabled } = useDiversifiedAuth();
  const ready = !loading && (!enabled || Boolean(user));
  return <Workspace key={user?.id ?? "signed-out"} {...props} courseIdentityReady={ready} />;
}

function Workspace({
  initialModule = null,
  initialPrompt = null,
  initialLessonId = null,
  initialMode = null,
  onNavigateCourse,
  onLessonChange,
  onOpenJourney,
  courseIdentityReady,
}: Props & { courseIdentityReady: boolean }) {
  const chat = useRagChat({ initialModule });
  const {
    turns: chatTurns,
    busy: chatBusy,
    inspect: chatInspect,
    facets,
    facetsError,
    filters,
    setFilters,
  } = chat;

  const progress = useCourseProgress({ serverSync: true });
  const store = useMemo<LearnerStateStore>(
    () => ({ get: progress.learnerState, getForRequest: progress.requestState, set: progress.applyLearnerState }),
    [progress.learnerState, progress.requestState, progress.applyLearnerState],
  );
  const session = useCourseSession({ store });

  const initialLesson = findLesson(initialLessonId);
  const [mode, setMode] = useState<StudioMode>(
    () =>
      initialMode ??
      (initialPrompt ? "qa" : initialLesson || getCourseBySlug(initialModule) ? "course" : "qa"),
  );
  const [lessonId, setLessonId] = useState<string | null>(() => {
    if (initialLesson) return initialLesson.unit.id;
    const course = getCourseBySlug(initialModule);
    return course ? (nextLessonToLearn(course, () => false)?.id ?? null) : null;
  });
  const [examOpen, setExamOpen] = useState(false);
  const [leavingFor, setLeavingFor] = useState<string | null>(null);

  const activeCourse = getCourseBySlug(filters.module);
  const lessonFound = findLesson(lessonId);
  const lessonUnit = lessonFound?.unit ?? null;
  const lessonCourse = lessonFound?.course ?? null;
  const inCourse = mode === "course" && lessonUnit !== null && lessonCourse !== null;

  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [splitRatio, setSplitRatio] = useSplitRatio();
  const [maximize, setMaximize] = useState<PaneMaximize>("split");
  const [mobilePane, setMobilePane] = useState<MobilePane>("left");
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [handledInspect, setHandledInspect] = useState<string | null>(null);

  // Open the lesson's session whenever Lesson Flow shows a lesson.
  const openLesson = session.open;
  const closeLesson = session.close;
  const progressSessionOpen = progress.progressSessionOpen;
  useEffect(() => {
    if (!progressSessionOpen) closeLesson();
    else if (courseIdentityReady && inCourse && lessonUnit) openLesson(sessionLessonOf(lessonUnit));
  }, [closeLesson, courseIdentityReady, inCourse, lessonUnit, openLesson, progressSessionOpen]);

  // Reset navigation flag when returning to a cached page.
  useEffect(() => () => setLeavingFor(null), []);

  const turns: readonly CourseTurn[] | ReturnType<typeof useRagChat>["turns"] = inCourse
    ? session.turns
    : chatTurns;
  const inspect = inCourse ? session.inspect : chatInspect;
  const busy = inCourse ? session.busy : chatBusy;

  const sourceTurns = turns.filter((turn) => turn.sources !== null);
  const widgetTurns = turns.filter((turn) => turn.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const latestTurn = turns.at(-1) ?? null;

  // A new course turn takes the stage back from the mastery test; a newly generated test takes it over.
  const courseTurnCount = session.turns.length;
  const [seenCourseTurns, setSeenCourseTurns] = useState(courseTurnCount);
  if (courseTurnCount !== seenCourseTurns) {
    setSeenCourseTurns(courseTurnCount);
    if (courseTurnCount > seenCourseTurns) {
      setExamOpen(false);
      setSelectedTurnId(null);
    }
  }

  const examId = session.exam?.id ?? null;
  const [seenExamId, setSeenExamId] = useState(examId);
  if (examId !== seenExamId) {
    setSeenExamId(examId);
    if (examId !== null) {
      setExamOpen(true);
      if (maximize === "left") setMaximize("split");
    }
  }

  // Keep the current exercise available while the answer loads or a follow-up has no new exercise.
  const latestCourseTurn = inCourse ? (session.turns.at(-1) ?? null) : null;
  const previousExercise = latestCourseTurn && !latestCourseTurn.surfaceIds.includes(WIDGETS_SURFACE_ID)
    ? (session.turns.findLast((turn) =>
      turn.focusStepId === latestCourseTurn.focusStepId && turn.surfaceIds.includes(WIDGETS_SURFACE_ID),
    ) ?? null)
    : null;
  const heldTurn = latestCourseTurn?.status === "streaming" ? previousExercise : null;
  const composingSimpler = heldTurn !== null && latestCourseTurn?.kind === "still_confused";

  const selectedTurn =
    (selectedTurnId ? turns.find((t) => t.id === selectedTurnId) : null) ?? previousExercise ?? latestTurn;
  const selectedHasWidgets = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));

  // Mobile Visual-tab readiness dot: lights up when a new visual or mastery test arrives while on Tutor.
  const latestVisualKey =
    examOpen && session.exam !== null
      ? `exam:${examId}`
      : widgetTurns.length > 0
        ? `turn:${widgetTurns.at(-1)?.id}`
        : null;
  const [seenVisualKey, setSeenVisualKey] = useState<string | null>(latestVisualKey);
  if (mobilePane === "right" && latestVisualKey !== seenVisualKey) {
    setSeenVisualKey(latestVisualKey);
  }
  const hasUnseenVisual =
    mobilePane === "left" && latestVisualKey !== null && latestVisualKey !== seenVisualKey;

  // Clicking an inline citation `[1]` or source link opens the Liquid Glass SourcesSheet immediately.
  const inspectKey = inspect ? `${inCourse ? "c" : "q"}${inspect.nonce}` : null;
  if (inspectKey !== null && inspectKey !== handledInspect) {
    setHandledInspect(inspectKey);
    setSourcesOpen(true);
  }

  const threadEndRef = useRef<HTMLDivElement>(null);
  const currentTurnRef = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount === 0) return;
    const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    if (inCourse && window.matchMedia?.("(max-width: 63.999rem)").matches) {
      if (turnCount > 1) currentTurnRef.current?.scrollIntoView?.({ block: "start", behavior });
    } else {
      threadEndRef.current?.scrollIntoView?.({ block: "end", behavior });
    }
  }, [inCourse, turnCount]);

  const headerCourse = inCourse ? lessonCourse : activeCourse;
  const headerUnit = inCourse
    ? lessonUnit
    : activeCourse && lessonId
      ? getUnitById(activeCourse.slug, lessonId)
      : null;
  const nextUnitTarget =
    headerCourse && headerUnit ? getNextUnit(headerCourse.slug, headerUnit.id) : null;
  const activeFilterCount = (filters.module ? 1 : 0) + (filters.sourceKind ? 1 : 0);

  const isMastered = (id: string) => progress.lessonState(id)?.mastered ?? false;

  // ── Lesson Flow actions ─────────────────────────────────────────────────

  function wasStarted(unitId: string): boolean {
    const lesson = progress.lessonState(unitId);
    return lesson !== null && lesson.status !== "not_started";
  }

  function announceLesson(courseSlug: string, unitId: string): boolean {
    const leaving = onLessonChange?.(courseSlug, unitId) === true;
    setLeavingFor(leaving ? unitId : null);
    return leaving;
  }

  function recheckLock(unitId: string) {
    if (wasStarted(unitId) || progress.journeyStatus !== "ready") return;
    if (journeyLessonOf(progress.journey, unitId)?.unlocked === false) progress.refreshJourney();
  }

  function showLesson(courseSlug: string, unit: LessonUnit, start: boolean) {
    const course = getCourseBySlug(courseSlug);
    if (!course) return;
    if (filters.module !== course.slug) setFilters({ module: course.slug });
    setMode("course");
    setLessonId(unit.id);
    setExamOpen(false);
    setSelectedTurnId(null);
    setSourcesOpen(false);
    progress.recordVisit(course.slug, unit.id);
    const leaving = announceLesson(course.slug, unit.id);
    session.open(sessionLessonOf(unit));
    if (start && !leaving && wasStarted(unit.id)) session.startStep();
    if (!leaving) recheckLock(unit.id);
    setSyllabusOpen(false);
    setMobilePane("left");
  }

  function handleLaunchUnit(courseSlug: string, unit: LessonUnit) {
    showLesson(courseSlug, unit, true);
  }

  function handleSelectCourse(slug: string | null) {
    const course = getCourseBySlug(slug);
    setSelectedTurnId(null);
    setSourcesOpen(false);
    setFilters({ module: slug });
    if (mode === "course" && course) {
      const unit = nextLessonToLearn(course, isMastered);
      if (unit) {
        setLessonId(unit.id);
        setExamOpen(false);
        if (!announceLesson(course.slug, unit.id)) recheckLock(unit.id);
        return;
      }
    }
    if (!course) setMode("qa");
    onNavigateCourse?.(slug, course ? mode : "qa");
  }

  function handleNextUnit() {
    if (!nextUnitTarget) return;
    if (!inCourse && headerUnit) progress.markCompleted(headerUnit.id);
    handleLaunchUnit(nextUnitTarget.courseSlug, nextUnitTarget.unit);
  }

  function handleContinue(nextLessonId: string | null) {
    const target = findLesson(nextLessonId);
    if (target) handleLaunchUnit(target.course.slug, target.unit);
  }

  function startExam() {
    session.startExam();
  }

  function handleLessonCta(ctaChoice: NonNullable<LessonCta>) {
    if (ctaChoice.kind === "next_lesson") {
      handleNextUnit();
      return;
    }
    if (ctaChoice.kind === "start" || ctaChoice.kind === "resume") session.startStep();
    else if (ctaChoice.kind === "next") session.advance();
    else if (!examUnlocked && activeStepId) {
      session.advance({ thenStartExam: true });
    } else startExam();
  }

  function handleSelectStep(stepId: string) {
    setExamOpen(false);
    setSelectedTurnId(null);
    if (stepId !== activeStepId || session.turns.length === 0) session.startStep(stepId);
  }

  // ── Shared actions ──────────────────────────────────────────────────────

  function handleSend(question: string) {
    if (inCourse && (gate !== "open" || examOnStage)) return;
    setSelectedTurnId(null);
    if (inCourse) session.ask(question);
    else chat.send(question);
  }

  async function handleUnlockAll(unitId: string) {
    await progress.setUnlockAllMode(true);
    session.welcome(unitId);
  }

  async function handleHeaderToggleUnlockAll(next: boolean) {
    await progress.setUnlockAllMode(next);
    if (next && inCourse && lessonUnit && gate === "locked") {
      session.welcome(lessonUnit.id);
    }
  }

  function handleRetry(turnId: string) {
    if (inCourse) session.retry(turnId);
    else chat.retry(turnId);
  }

  function handleReset() {
    setSelectedTurnId(null);
    setExamOpen(false);
    setSourcesOpen(false);
    if (inCourse && lessonUnit) {
      session.close();
      session.open(sessionLessonOf(lessonUnit));
    } else {
      chat.reset();
    }
  }

  function switchMode(next: StudioMode) {
    setSelectedTurnId(null);
    setSourcesOpen(false);
    if (next === "course" && !lessonFound) {
      const visited = findLesson(progress.lastVisited?.unitId);
      const course = activeCourse ?? visited?.course ?? null;
      const unit =
        visited && (!activeCourse || visited.course.slug === activeCourse.slug)
          ? visited.unit
          : course
            ? nextLessonToLearn(course, isMastered)
            : null;
      if (course && unit) {
        if (filters.module !== course.slug) setFilters({ module: course.slug });
        setLessonId(unit.id);
        if (!announceLesson(course.slug, unit.id)) recheckLock(unit.id);
      }
    }
    setMode(next);
  }

  function focusTurn(turnId: string) {
    setSelectedTurnId(turnId);
    if (inCourse) setExamOpen(false);
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
  }

  // ── Lesson state for the header step popover, syllabus & stage ──────────

  const saved = lessonUnit ? progress.lessonState(lessonUnit.id) : null;
  const sessionOpen = lessonUnit !== null && session.lesson?.id === lessonUnit.id;
  const view = inCourse && sessionOpen ? session.view : null;
  const lessonStarted = view !== null || (saved !== null && saved.status !== "not_started");
  const examOnStage = examOpen && session.exam !== null;

  // ── The lesson's gate (auto-welcome once journey status settles) ────────
  const atGate = inCourse && lessonUnit !== null && !lessonStarted && session.turns.length === 0;
  const journeySettled = progress.journeyStatus === "ready" || progress.journeyStatus === "error";
  const journeyLesson =
    lessonUnit && progress.journeyStatus === "ready"
      ? journeyLessonOf(progress.journey, lessonUnit.id)
      : null;
  const lockReason =
    journeyLesson && !journeyLesson.unlocked
      ? (journeyLesson.lock_reason ?? DEFAULT_LOCK_REASON)
      : session.lockedReason;
  const gate: LessonGate = !atGate
    ? "open"
    : !sessionOpen || !journeySettled || leavingFor === lessonUnit?.id
      ? "pending"
      : lockReason !== null
        ? "locked"
        : "open";
  const welcomeDue = atGate && gate === "open" && lessonUnit !== null ? lessonUnit.id : null;
  const opening = atGate && gate !== "locked";
  const welcomeLesson = session.welcome;
  useEffect(() => {
    if (welcomeDue !== null) welcomeLesson(welcomeDue);
  }, [welcomeDue, welcomeLesson]);

  const stepIds = lessonUnit?.steps.map((step) => step.id) ?? [];
  const rawActive = view?.active_step_id ?? saved?.active_step_id ?? null;
  const activeStepId = rawActive && stepIds.includes(rawActive) ? rawActive : null;
  const examUnlocked = view?.exam_unlocked ?? saved?.exam_unlocked ?? false;
  const mastered = saved?.mastered ?? false;
  const attempted = (saved?.attempts ?? 0) > 0;
  const selectedCourseTurn = inCourse ? (selectedTurn as CourseTurn | null) : null;
  const stageStepId = selectedCourseTurn?.focusStepId ?? activeStepId ?? stepIds[0] ?? null;

  const cta: LessonCta =
    inCourse && lessonUnit
      ? railCta(lessonUnit, {
          started: lessonStarted,
          activeStepId: view ? activeStepId : null,
          examUnlocked,
          attempted,
          examOpen: examOnStage,
          mastered,
          hasNextLesson: nextUnitTarget !== null,
          locked: gate === "locked",
        })
      : null;

  const objectiveForStep = (stepId: string | null): string | null => {
    if (!stepId || session.detail?.lesson.id !== lessonUnit?.id) return null;
    return (
      session.detail?.lesson.steps.find((step) => step.id === stepId)?.learning_objective ?? null
    );
  };
  const objective = objectiveForStep(stageStepId);

  const stageStatus = stageStepId
    ? (view?.step_statuses[stageStepId] ?? saved?.steps[stageStepId]?.status ?? null)
    : null;
  const experiment =
    selectedCourseTurn?.lessonState?.guided_experiment ??
    (selectedCourseTurn?.id === latestTurn?.id ? (view?.guided_experiment ?? null) : null);
  const showExperiment =
    inCourse && !examOpen && Boolean(experiment) && stageStatus === "active" && selectedHasWidgets;

  const canBeConfused = inCourse && lessonStarted && !examOnStage;
  const adaptive = selectedCourseTurn?.adaptiveWidget ?? null;
  const detour = view?.active_detour && !view.active_detour.completed ? view.active_detour : null;
  const historicalExercise = Boolean(selectedTurnId && selectedCourseTurn && selectedCourseTurn.id !== latestCourseTurn?.id);

  const exam = session.exam;
  const examResults =
    exam?.result && exam.assessment ? { [exam.assessment.assessment_id]: exam.result } : {};
  const nextLesson = exam?.nextLessonId ? findLesson(exam.nextLessonId) : null;

  // ── Celebration modal on passed Mastery Test ────────────────────────────
  const passedExamId = inCourse && exam?.result?.passed ? exam.id : null;
  const [celebratedExamId, setCelebratedExamId] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<MasteryCelebration | null>(null);
  if (passedExamId !== null && passedExamId !== celebratedExamId) {
    setCelebratedExamId(passedExamId);
    setCelebration(
      lessonUnit && exam?.result
        ? masteryCelebrationOf(lessonUnit.id, exam.result.score, isMastered)
        : null,
    );
  }

  function handleCelebrationContinue() {
    const next = celebration?.next ?? null;
    setCelebration(null);
    if (next) handleContinue(next.lessonId);
    else if (onOpenJourney) onOpenJourney();
    else window.location.assign(JOURNEY_HREF);
  }

  const isBusy = busy || opening;
  const lessonContext: LessonWidgetContextValue | null =
    inCourse && lessonUnit && stageStepId
      ? {
          lessonId: lessonUnit.id,
          stepId: stageStepId,
          assessmentResults: examResults,
          onPracticeAssessmentQuestion: session.practiceAssessmentQuestion,
          assessmentSubmitting: exam?.status === "grading",
          assessmentSubmissionError: Boolean(exam?.error || session.actionError),
          onContinue: exam?.result?.passed ? () => handleContinue(exam.nextLessonId) : undefined,
          busy: isBusy,
        }
      : null;

  // Suppress LessonMasteryBanner whenever LessonAssessmentCard's internal ResultPanel is active,
  // eliminating stacked duplicate ScoreRing banners.
  const cardShowsLiveResult = Boolean(exam?.result && exam.processor && exam.assessment);
  const stageOverride =
    inCourse && examOpen && exam && lessonUnit && lessonContext ? (
      <ExamStage
        exam={exam}
        context={lessonContext}
        onRetry={startExam}
        banner={
          exam.result && !cardShowsLiveResult ? (
            <LessonMasteryBanner
              result={exam.result}
              unit={lessonUnit}
              nextLesson={
                nextLesson
                  ? {
                      id: nextLesson.unit.id,
                      title: nextLesson.unit.title,
                      courseTitle: nextLesson.course.title,
                    }
                  : null
              }
              onContinue={() => handleContinue(exam.nextLessonId)}
              onRemediate={(stepId) => {
                setExamOpen(false);
                session.remediate(stepId);
              }}
              onRetake={startExam}
            />
          ) : null
        }
      />
    ) : null;

  const qaScopeSummary =
    !inCourse && (activeCourse || filters.sourceKind)
      ? [
          activeCourse ? activeCourse.title : "All 7 courses",
          filters.sourceKind ? `${filters.sourceKind}s only` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  const activeSourceCount =
    selectedTurn?.sources?.chunks.length ??
    sourceTurns.reduce((sum, turn) => sum + (turn.sources?.chunks.length ?? 0), 0);

  const returnToPath =
    headerCourse && headerUnit
      ? `/learn/${headerCourse.slug}?lesson=${encodeURIComponent(headerUnit.id)}`
      : headerCourse
        ? `/learn/${headerCourse.slug}`
        : "/learn";

  const openExamStage = () => {
    if (exam) setExamOpen(true);
    else startExam();
  };

  const narrowViewport = useSyncExternalStore(subscribeToLessonViewport, lessonViewportIsNarrow, () => false);
  const stackedLesson = inCourse && narrowViewport;
  const lessonActions = (showTakeaway: boolean, showActions: boolean) => latestCourseTurn && lessonUnit && lessonCourse ? (
    <CourseTurnFooter
      turn={latestCourseTurn}
      latest
      busy={busy}
      courseSlug={lessonCourse.slug}
      onAsk={handleSend}
      unit={lessonUnit}
      activeStepId={activeStepId}
      cta={detour ? null : cta}
      canAdvance={view?.can_advance ?? false}
      examUnlocked={examUnlocked}
      onCta={handleLessonCta}
      canBeConfused={canBeConfused}
      onStillConfused={() => session.stillConfused()}
      showTakeaway={showTakeaway}
      showActions={showActions && !examOnStage}
      assessmentPractice={Boolean(session.assessmentPractice)}
      onReturnToAssessment={startExam}
    />
  ) : null;

  const questionComposer = (
    <Composer
      key={initialPrompt ?? "default-composer"}
      onSend={handleSend}
      scopeSummary={qaScopeSummary}
      initialDraft={initialPrompt}
      busy={busy}
      placeholder={inCourse ? "Ask a question about this step…" : "Ask any finance question…"}
      sendBlocked={
        inCourse && examOnStage
          ? "Choose Practice this idea to get help during a test"
          : !inCourse || gate === "open"
            ? null
            : gate === "locked"
              ? "This lesson is locked"
              : "Opening the lesson…"
      }
    />
  );

  return (
    <div className="flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      {/* Single 52px macOS Tahoe Liquid Glass bar (zero Row 2 rail in both modes) */}
      <StudioHeader
        activeCourse={headerCourse}
        activeUnit={headerUnit}
        mode={mode}
        onSwitchMode={switchMode}
        syllabusOpen={syllabusOpen}
        onToggleSyllabus={() => setSyllabusOpen((open) => !open)}
        onReset={handleReset}
        hasTurns={turns.length > 0}
        unlockAllMode={progress.unlockAllMode}
        onToggleUnlockAll={handleHeaderToggleUnlockAll}
        worldContext={progress.worldContext}
        onChangeWorldContext={progress.setWorldContext}
        exportProgressJson={progress.exportProgressJson}
        importProgressJson={progress.importProgressJson}
        returnTo={returnToPath}
        stepProgress={
          inCourse && lessonUnit
            ? {
                unit: lessonUnit,
                view,
                saved,
                activeStepId,
                objective,
                examOpen: examOnStage,
                busy: isBusy,
                hasNextLesson: nextUnitTarget !== null,
                locked: gate === "locked",
                cta,
                onSelectStep: handleSelectStep,
                onCta: handleLessonCta,
                onOpenExam: openExamStage,
              }
            : null
        }
        qaFilters={
          !inCourse
            ? {
                facets,
                facetsError,
                filters,
                activeFilterCount,
                onChange: (patch) => setFilters(patch),
                canReturnToLesson: Boolean(lessonUnit || activeCourse),
              }
            : null
        }
      />

      <div
        id="main-content"
        tabIndex={-1}
        className="flex min-h-0 min-w-0 flex-1 overflow-hidden outline-none"
      >
        <SyllabusDrawer
          open={syllabusOpen}
          activeCourse={headerCourse}
          activeUnitId={inCourse ? lessonId : null}
          journey={progress.journey}
          courseProgress={progress.courseProgress}
          overallProgress={progress.overallProgress()}
          onSelectUnit={handleLaunchUnit}
          onSelectCourse={(slug) => handleSelectCourse(slug)}
          onClose={() => setSyllabusOpen(false)}
          lessonState={progress.lessonState}
          activeLessonView={view}
          activeStepId={activeStepId}
          examOpen={examOnStage}
          busy={isBusy}
          onSelectStep={handleSelectStep}
          onOpenExam={openExamStage}
        />

        {/* Headerless 2-Pane Split Workspace */}
        <ResizableSplitPane
          ratio={splitRatio}
          onRatioChange={setSplitRatio}
          maximize={maximize}
          onMaximizeChange={setMaximize}
          mobileActivePane={mobilePane}
          onMobilePaneChange={setMobilePane}
          leftLabel="Tutor"
          rightLabel="Visual"
          rightBadge={hasUnseenVisual}
          stackOnMobile={inCourse}
          floatingTutorComposer={inCourse ? questionComposer : undefined}
          left={
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <main
                aria-label="Conversation"
                data-busy={isBusy ? "true" : "false"}
                className="studio-scroll flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
              >
                <div className={`flex flex-1 flex-col px-4 pt-5 @md:px-6 ${inCourse ? "pb-4 lg:pb-28" : "pb-28"}`}>
                  {inCourse && lessonUnit && lessonCourse ? (
                    <div className="flex min-w-0 flex-col">
                      {gate === "locked" && lockReason !== null ? (
                        <LessonLocked
                          key={lessonUnit.id}
                          course={lessonCourse}
                          unit={lessonUnit}
                          reason={lockReason}
                          onUnlockAll={() => handleUnlockAll(lessonUnit.id)}
                        />
                      ) : session.turns.length === 0 ? (
                        opening ? (
                          /* Suppress single-tick LessonIntro flash while auto-welcome prepares */
                          <section
                            role="status"
                            aria-live="polite"
                            aria-label="Opening lesson"
                            className="flex flex-col gap-4 py-3"
                          >
                            <div className="flex flex-col gap-1.5">
                              <p className="text-[12.5px] font-medium text-[var(--blue)]">
                                {lessonCourse.title} · Lesson {lessonUnit.order} of{" "}
                                {lessonCourse.units.length}
                              </p>
                              <h2 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.025em] text-[var(--ink)]">
                                {lessonUnit.title}
                              </h2>
                            </div>
                            <p className="inline-flex items-center gap-2 text-[13.5px] font-medium text-[var(--muted)]">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full bg-[var(--blue)] motion-safe:animate-pulse"
                              />
                              Opening your lesson…
                            </p>
                            <div aria-hidden="true" className="flex flex-col gap-2.5 pt-1">
                              <div className="h-3.5 w-11/12 rounded-full bg-[var(--rule)]/70 motion-safe:animate-pulse" />
                              <div className="h-3.5 w-4/5 rounded-full bg-[var(--rule)]/55 motion-safe:animate-pulse" />
                              <div className="h-3.5 w-2/3 rounded-full bg-[var(--rule)]/45 motion-safe:animate-pulse" />
                            </div>
                          </section>
                        ) : (
                          <LessonIntro
                            course={lessonCourse}
                            unit={lessonUnit}
                            saved={saved}
                            busy={busy}
                            cta={cta}
                            onStart={() => session.startStep()}
                            onCta={handleLessonCta}
                          />
                        )
                      ) : latestCourseTurn ? (
                        <>
                          {session.assessmentPractice ? (
                            <p role="status" className="mb-4 rounded-xl border border-[var(--rule)] px-3 py-2 text-sm text-[var(--ink-2)]">
                              Test paused. Try this exercise, then return to a fresh test.
                            </p>
                          ) : null}
                          {session.turns.length > 1 ? (
                            <details className="mb-4 rounded-xl border border-[var(--rule)] px-3 py-2">
                              <summary className="cursor-pointer text-sm font-medium text-[var(--ink-2)]">Earlier in this lesson</summary>
                              <div className="mt-4">
                                {session.turns.slice(0, -1).map((turn) => (
                                  <TurnView
                                    key={turn.id}
                                    turn={turn}
                                    onRetry={handleRetry}
                                    selected={turn.id === selectedTurn?.id}
                                    onFocusWidgets={focusTurn}
                                    tone={turnTone(turn)}
                                    liveText={turn.streamingText}
                                  />
                                ))}
                              </div>
                            </details>
                          ) : null}
                          <div ref={currentTurnRef}>
                            <TurnView
                              key={latestCourseTurn.id}
                              turn={latestCourseTurn}
                              onRetry={handleRetry}
                              selected={latestCourseTurn.id === selectedTurn?.id}
                              onFocusWidgets={focusTurn}
                              tone={turnTone(latestCourseTurn)}
                              liveText={latestCourseTurn.streamingText}
                              footer={lessonActions(true, !stackedLesson)}
                            />
                          </div>
                        </>
                      ) : null}
                      {session.actionError ? <ErrorBanner error={session.actionError} /> : null}
                    </div>
                  ) : chatTurns.length === 0 ? (
                    <StarterGallery
                      onPick={handleSend}
                      course={activeCourse}
                      journey={progress.journey}
                      isUnitCompleted={progress.isCompleted}
                      onPickUnit={handleLaunchUnit}
                    />
                  ) : (
                    <div className="flex min-w-0 flex-col">
                      {chatTurns.map((turn) => (
                        <TurnView
                          key={turn.id}
                          turn={turn}
                          onRetry={handleRetry}
                          selected={turn.id === selectedTurn?.id}
                          onFocusWidgets={focusTurn}
                        />
                      ))}
                    </div>
                  )}
                  <div ref={threadEndRef} className="scroll-mb-28" />
                </div>
              </main>

              {!inCourse ? <div className="absolute inset-x-3 bottom-3 z-20">{questionComposer}</div> : null}
            </div>
          }
          right={
            <WidgetStageBody
              selectedTurn={selectedTurn}
              sourceCount={activeSourceCount}
              sourcesOpen={sourcesOpen}
              onOpenSources={() => setSourcesOpen(true)}
              activeCourse={headerCourse}
              onTriggerPrompt={handleSend}
              lessonContext={historicalExercise || heldTurn ? null : lessonContext}
              hideInternalExperiment={inCourse}
              maximized={maximize === "right"}
              onToggleMaximize={() =>
                setMaximize((current) => (current === "right" ? "split" : "right"))
              }
              afterExercise={stackedLesson && !examOnStage ? lessonActions(false, true) : undefined}
              stageTop={detour || (showExperiment && experiment) || historicalExercise ? (
                <>
                  {historicalExercise ? (
                    <button type="button" onClick={() => setSelectedTurnId(null)} className="lg-btn-glass w-fit px-3 py-2 text-sm">
                      Return to current exercise
                    </button>
                  ) : null}
                  {detour ? (
                    <DetourBanner
                      detour={detour}
                      busy={isBusy}
                      onReturn={() => {
                        if (!activeStepId) return;
                        const widget =
                          lessonUnit?.steps.find((s) => s.id === activeStepId)?.widget ??
                          "PredictCheckCard";
                        session.reportInteraction(activeStepId, {
                          widget_name: widget,
                          interaction_type: "detour_complete",
                          summary: "Completed earlier idea refresher and returned to lesson",
                          inputs: { prereq_step_id: detour.prereq_step_id },
                          outputs: { passed: 1 },
                          baseline_outputs: {},
                        });
                      }}
                    />
                  ) : null}
                  {showExperiment && experiment ? <ExperimentBanner experiment={experiment} /> : null}
                </>
              ) : undefined}
              widgetNote={adaptive?.triggered || composingSimpler ? (
                <>
                  {adaptive?.triggered ? <AdaptiveWidgetBadge adaptive={adaptive} /> : null}
                  {adaptive?.triggered && !detour && !historicalExercise && heldTurn === null ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => session.startStep()}
                      className="lg-btn-glass mt-2 min-h-9 w-fit px-3 text-sm"
                    >
                      Back to your question
                    </button>
                  ) : null}
                  {composingSimpler && selectedTurn?.id === heldTurn.id ? (
                    <SimplerVisualPending />
                  ) : null}
                </>
              ) : undefined}
              stageOverride={stageOverride}
              emptyState={
                inCourse && lessonUnit ? (
                  opening ? (
                    <div
                      aria-hidden="true"
                      className="flex flex-1 flex-col rounded-[16px] border border-[var(--rule)] bg-[var(--raised)]/65 p-5"
                    >
                      <div className="h-4 w-40 rounded-full bg-[var(--rule)]/70 motion-safe:animate-pulse" />
                      <div className="mt-3 h-3 w-3/4 rounded-full bg-[var(--rule)]/50 motion-safe:animate-pulse" />
                    </div>
                  ) : (
                    <LessonStageEmpty unit={lessonUnit} />
                  )
                ) : undefined
              }
            />
          }
        />
      </div>

      {/* Quiet slide-over Liquid Glass SourcesSheet */}
      <SourcesSheet
        open={sourcesOpen}
        turns={sourceTurns}
        activeTurnId={selectedTurn?.id ?? null}
        inspect={inspect}
        onClose={() => setSourcesOpen(false)}
      />

      <CourseCompletionModal
        celebration={celebration}
        onContinue={handleCelebrationContinue}
        onClose={() => setCelebration(null)}
      />
    </div>
  );
}
