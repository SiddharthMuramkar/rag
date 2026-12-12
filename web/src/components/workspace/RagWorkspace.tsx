"use client";

import { ArrowRight, BookOpen, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import {
  CourseCompletionModal,
  type MasteryCelebration,
} from "@/components/studio/CourseCompletionModal";
import { useMediaQuery } from "@/components/studio/IosBottomSheet";
import { LessonMasteryBanner } from "@/components/studio/LessonMasteryBanner";
import {
  AdaptiveWidgetBadge,
  CourseTurnFooter,
  DEFAULT_LOCK_REASON,
  ExamStage,
  ExperimentBanner,
  LessonIntro,
  LessonLocked,
  LessonStageEmpty,
  SimplerVisualPending,
} from "@/components/studio/LessonStage";
import {
  COMPACT_LANDSCAPE_QUERY,
  ResizableSplitPane,
  useSplitRatio,
  type MobilePane,
  type PaneMaximize,
} from "@/components/studio/ResizableSplitPane";
import { EVIDENCE_DRAWER_ID, SourcesSheet } from "@/components/studio/SourcesSheet";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { SyllabusDrawer } from "@/components/studio/SyllabusDrawer";
import { WebSessionStatusPill } from "@/components/studio/WebSessionStatusPill";
import type { LessonWidgetContextValue } from "@/components/studio/WidgetInteractionBar";
import { WidgetStageBody } from "@/components/studio/WidgetStagePane";
import {
  WIDGETS_SURFACE_ID,
  type CourseJourneySummary,
  type LessonUnlockStatus,
} from "@/lib/a2ui/schemas";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import { masteryCelebrationOf } from "@/lib/course/celebration";
import { railCta, stepStatuses, type LessonCta } from "@/lib/course/lessonFlow";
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
import { useLiveActivitySync } from "@/lib/ios/liveActivityPublisher";
import { useVisualViewport } from "@/lib/ios/useVisualViewport";
import { Composer } from "./Composer";
import { ErrorBanner } from "./ErrorBanner";
import { StarterGallery } from "./StarterGallery";
import { TurnView } from "./TurnView";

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
  useVisualViewport(true);

  const isDesktopSplit = useMediaQuery("(min-width: 1024px)", true);
  const isCompactLandscape = useMediaQuery(COMPACT_LANDSCAPE_QUERY, false);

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
  const session = useCourseSession({ store, onRefreshJourney: progress.refreshJourney });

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
  const [quizProgress, setQuizProgress] = useState<{ answered: number; total: number } | null>(null);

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
    setQuizProgress(null);
    if (examId !== null) {
      setExamOpen(true);
      if (maximize === "left") setMaximize("split");
      setMobilePane("right");
    }
  }

  // Anti-flicker heldTurn: keep the previous visual mounted while a `still_confused` turn streams.
  const latestCourseTurn = inCourse ? (session.turns.at(-1) ?? null) : null;
  const composingSimpler =
    latestCourseTurn !== null &&
    latestCourseTurn.kind === "still_confused" &&
    (latestCourseTurn.status === "streaming" || latestCourseTurn.status === "resuming") &&
    !latestCourseTurn.surfaceIds.includes(WIDGETS_SURFACE_ID);
  const heldTurn = composingSimpler ? (widgetTurns.at(-1) ?? null) : null;

  const selectedTurn =
    (selectedTurnId ? turns.find((t) => t.id === selectedTurnId) : null) ?? heldTurn ?? latestTurn;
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

  // Mobile Tutor-tab readiness dot: lights up when a new tutor reply arrives while on Visual.
  const latestTutorReplyKey = latestTurn
    ? `${latestTurn.id}:${latestTurn.status}:${latestTurn.answer ? "ans" : latestCourseTurn?.streamingText ? "live" : "wait"}`
    : null;
  const [seenTutorReplyKey, setSeenTutorReplyKey] = useState<string | null>(latestTutorReplyKey);
  if (mobilePane === "left" && latestTutorReplyKey !== seenTutorReplyKey) {
    setSeenTutorReplyKey(latestTutorReplyKey);
  }
  const hasUnseenTutorReply =
    mobilePane === "right" &&
    latestTutorReplyKey !== null &&
    latestTutorReplyKey !== seenTutorReplyKey;

  // Clicking an inline citation `[1]` or source link opens the Liquid Glass SourcesSheet immediately.
  const inspectKey = inspect ? `${inCourse ? "c" : "q"}${inspect.nonce}` : null;
  if (inspectKey !== null && inspectKey !== handledInspect) {
    setHandledInspect(inspectKey);
    setSourcesOpen(true);
  }

  const threadScrollRef = useRef<HTMLElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  const latestStreamingLen = latestCourseTurn?.streamingText.length ?? 0;

  useEffect(() => {
    if (turnCount === 0) return;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    threadEndRef.current?.scrollIntoView?.({
      block: "end",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [turnCount]);

  // Smart-scroll as streaming prose grows when the learner is already near the bottom of the thread.
  useEffect(() => {
    if (latestStreamingLen === 0) return;
    const scroller = threadScrollRef.current;
    if (!scroller) return;
    const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (distanceFromBottom < 140) {
      threadEndRef.current?.scrollIntoView?.({ block: "end", behavior: "auto" });
    }
  }, [latestStreamingLen]);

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
    setMobilePane("right");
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
    if (inCourse && gate !== "open") return;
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

  function selectTurnVisual(turnId: string) {
    setSelectedTurnId(turnId);
    if (inCourse) setExamOpen(false);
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

  const handleQuizProgress = useCallback((answered: number, total: number) => {
    setQuizProgress((prev) =>
      prev && prev.answered === answered && prev.total === total ? prev : { answered, total },
    );
  }, []);

  const handleViewTutorReply = useCallback(() => {
    setMobilePane("left");
  }, [setMobilePane]);

  const isBusy = busy || opening;
  const lessonContext: LessonWidgetContextValue | null =
    inCourse && lessonUnit && stageStepId
      ? {
          lessonId: lessonUnit.id,
          stepId: stageStepId,
          assessmentResults: examResults,
          onContinue: exam?.result?.passed ? () => handleContinue(exam.nextLessonId) : undefined,
          busy: isBusy,
          onQuizProgress: handleQuizProgress,
          onViewTutorReply: handleViewTutorReply,
        }
      : null;

  // Progress percentage & Live Activity sync for Dynamic Island (native iOS) + WebSessionStatusPill (Safari/PWA)
  const lessonStepStatuses =
    inCourse && lessonUnit ? stepStatuses(lessonUnit, view, saved) : null;
  const completedStepsCount =
    lessonUnit && lessonStepStatuses
      ? lessonUnit.steps.filter((step) => lessonStepStatuses[step.id] === "completed").length
      : 0;
  const lessonProgressPct =
    inCourse && lessonUnit
      ? mastered
        ? 100
        : Math.min(100, Math.round((completedStepsCount / (lessonUnit.steps.length + 1)) * 100))
      : 0;
  const stageStepIndex =
    stageStepId && stepIds.includes(stageStepId) ? stepIds.indexOf(stageStepId) + 1 : 1;
  const activeStepWidget =
    examOnStage
      ? "LessonAssessmentCard"
      : (adaptive?.widget ??
          lessonUnit?.steps.find((step) => step.id === stageStepId)?.widget ??
          null);
  const overallTotals = progress.overallProgress();

  useLiveActivitySync({
    active: inCourse && Boolean(lessonUnit && lessonCourse),
    courseSlug: lessonCourse?.slug ?? "",
    courseCode: lessonCourse?.code,
    courseTitle: lessonCourse?.title ?? "",
    lessonId: lessonUnit?.id ?? "",
    lessonTitle: lessonUnit?.title ?? "",
    totalSteps: lessonUnit?.steps.length ?? 1,
    stepIndex: stageStepIndex,
    activeStepId: stageStepId,
    phase: latestTurn?.phase ?? null,
    busy: isBusy,
    hasStreamingText: latestStreamingLen > 0,
    activeWidgetName: activeStepWidget,
    isConfusionMode: composingSimpler || Boolean(adaptive?.triggered),
    isWelcome: latestCourseTurn?.kind === "welcome_lesson",
    stepStatus: stageStatus,
    waitingForInteraction: showExperiment,
    examActive: examOnStage,
    examStatus: exam?.status === "error" ? "idle" : (exam?.status ?? null),
    examUnlocked,
    quizAnswered: quizProgress?.answered ?? null,
    quizTotal: quizProgress?.total ?? exam?.assessment?.questions.length ?? null,
    examScorePct: exam?.result ? Math.round(exam.result.score * 100) : null,
    mastered,
    progressPct: lessonProgressPct,
    completedStepsCount,
    streakCount: progress.streakCount,
    masteredLessonsCount: overallTotals.completed,
    totalLessonsCount: overallTotals.total,
    completedCoursesCount: progress.journey?.completed_courses,
    totalCoursesCount: progress.journey?.total_courses,
  });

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
    setMobilePane("right");
    if (exam) setExamOpen(true);
    else startExam();
  };

  const canShowSourcesTrigger = activeSourceCount > 0 && !examOnStage;

  const portraitSourcesOrb =
    !isDesktopSplit && !isCompactLandscape && canShowSourcesTrigger ? (
      <button
        type="button"
        data-testid="sources-trigger"
        aria-label={`Sources (${activeSourceCount})`}
        aria-expanded={sourcesOpen}
        aria-controls={EVIDENCE_DRAWER_ID}
        onClick={() => setSourcesOpen(true)}
        className="ios-glass-dock !bottom-0 inline-flex h-[46px] min-h-[46px] min-w-[46px] cursor-pointer items-center justify-center gap-1 rounded-full px-3 text-[12.5px] font-medium text-[var(--ink)] transition-transform duration-150 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
      >
        <BookOpen className="h-4 w-4 shrink-0 text-[var(--blue)]" aria-hidden="true" />
        <span className="font-mono text-[11.5px] font-semibold tabular-nums">
          {activeSourceCount}
        </span>
      </button>
    ) : null;

  const landscapeSourcesPill =
    isCompactLandscape && canShowSourcesTrigger ? (
      <button
        type="button"
        data-testid="sources-trigger"
        aria-expanded={sourcesOpen}
        aria-controls={EVIDENCE_DRAWER_ID}
        onClick={() => setSourcesOpen(true)}
        className="lg-glass-pill relative inline-flex h-8 cursor-pointer items-center gap-1.5 px-2.5 text-[12px] font-medium text-[var(--ink-2)] after:absolute after:-inset-y-[7px] after:inset-x-0 after:content-['']"
      >
        <BookOpen className="h-3.5 w-3.5 text-[var(--muted)]" aria-hidden="true" />
        <span>Sources ({activeSourceCount})</span>
      </button>
    ) : null;

  return (
    <div className="flex h-[var(--vvh,100dvh)] min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      {/* Single 52px macOS Tahoe / iOS 26 Liquid Glass bar (zero Row 2 rail in both modes) */}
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
        exportProgressJson={progress.exportProgressJson}
        importProgressJson={progress.importProgressJson}
        returnTo={returnToPath}
        landscapeSourcesSlot={landscapeSourcesPill}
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

      {/* Graceful Safari/PWA-only session status pill (auto-null on native iOS or when idle) */}
      <WebSessionStatusPill
        lessonTitle={headerUnit?.title ?? headerCourse?.title ?? null}
        busy={isBusy}
        phase={latestTurn?.phase ?? null}
        isConfusionMode={composingSimpler || Boolean(adaptive?.triggered && isBusy)}
        examActive={examOnStage}
        quizAnswered={quizProgress?.answered ?? null}
        quizTotal={quizProgress?.total ?? exam?.assessment?.questions.length ?? null}
        progressPct={lessonProgressPct}
        activePane={mobilePane}
        hasAlternateActivity={mobilePane === "right" ? hasUnseenTutorReply : hasUnseenVisual}
        onJumpToPane={setMobilePane}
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
          overallProgress={overallTotals}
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
          leftBadge={hasUnseenTutorReply}
          rightBadge={hasUnseenVisual}
          sourcesSlot={portraitSourcesOrb}
          left={
            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <main
                ref={threadScrollRef}
                aria-label="Conversation"
                data-busy={isBusy ? "true" : "false"}
                className="studio-scroll flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain"
              >
                <div className="flex flex-1 flex-col px-4 pb-4 pt-5 @md:px-6">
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
                      ) : (
                        session.turns.map((turn, index) => {
                          const latest = index === session.turns.length - 1;
                          const tone = turnTone(turn);
                          const stepObjective =
                            tone === "step" ? objectiveForStep(turn.focusStepId) : null;
                          return (
                            <TurnView
                              key={turn.id}
                              turn={turn}
                              onRetry={handleRetry}
                              selected={turn.id === selectedTurn?.id}
                              onSelectTurn={selectTurnVisual}
                              onFocusWidgets={focusTurn}
                              tone={tone}
                              stepSubtitle={stepObjective}
                              liveText={turn.streamingText}
                              footer={
                                <CourseTurnFooter
                                  turn={turn}
                                  latest={latest}
                                  busy={busy}
                                  courseSlug={lessonCourse.slug}
                                  onAsk={handleSend}
                                  unit={lessonUnit}
                                  activeStepId={activeStepId}
                                  cta={latest ? cta : null}
                                  onCta={handleLessonCta}
                                  canBeConfused={latest && canBeConfused}
                                  onStillConfused={() => session.stillConfused()}
                                />
                              }
                            />
                          );
                        })
                      )}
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
                          onSelectTurn={selectTurnVisual}
                          onFocusWidgets={focusTurn}
                        />
                      ))}
                      {chat.actionError ? <ErrorBanner error={chat.actionError} /> : null}
                    </div>
                  )}
                  <div ref={threadEndRef} className="scroll-mb-6" />
                </div>
              </main>

              {/* Floating A2UI visual arrival toast pill on portrait Tutor pane */}
              {hasUnseenVisual && !isDesktopSplit && !isCompactLandscape ? (
                <div className="pointer-events-none flex shrink-0 justify-center px-3 pb-1.5 lg:hidden">
                  <button
                    type="button"
                    data-testid="visual-arrival-toast"
                    onClick={() => setMobilePane("right")}
                    className="lg-glass-pill lg-glass-tint pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-medium text-[var(--ink)] shadow-[var(--glass-shadow-md)] transition-transform duration-150 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--blue)]" aria-hidden="true" />
                    <span>{examOnStage ? "Mastery Test ready" : "New visual ready"}</span>
                    <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--blue)]">
                      {examOnStage ? "Open" : "View"}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              ) : null}

              {/* Flex-bottom Composer dock (rides cleanly above bottom dock & virtual keyboard with zero overlap) */}
              <div className="shrink-0 bg-gradient-to-t from-[var(--pane)] via-[var(--pane)] to-transparent px-3 pb-2.5 pt-1.5">
                <Composer
                  key={initialPrompt ?? "default-composer"}
                  onSend={handleSend}
                  onStop={inCourse ? session.stop : chat.stop}
                  scopeSummary={qaScopeSummary}
                  initialDraft={initialPrompt}
                  busy={busy}
                  placeholder={
                    inCourse
                      ? "Ask a question about this step…"
                      : "Ask any finance question…"
                  }
                  sendBlocked={
                    !inCourse || gate === "open"
                      ? null
                      : gate === "locked"
                        ? "This lesson is locked"
                        : "Opening the lesson…"
                  }
                />
              </div>
            </div>
          }
          right={
            <WidgetStageBody
              selectedTurn={selectedTurn}
              sourceCount={activeSourceCount}
              sourcesOpen={sourcesOpen}
              onOpenSources={() => setSourcesOpen(true)}
              showSourcesPill={isDesktopSplit}
              activeCourse={headerCourse}
              onTriggerPrompt={handleSend}
              lessonContext={lessonContext}
              hideInternalExperiment={inCourse}
              maximized={maximize === "right"}
              onToggleMaximize={() =>
                setMaximize((current) => (current === "right" ? "split" : "right"))
              }
              stageTop={
                showExperiment && experiment ? <ExperimentBanner experiment={experiment} /> : null
              }
              widgetNote={
                <>
                  {adaptive?.triggered ? <AdaptiveWidgetBadge adaptive={adaptive} /> : null}
                  {heldTurn !== null && selectedTurn?.id === heldTurn.id ? (
                    <SimplerVisualPending />
                  ) : null}
                </>
              }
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
