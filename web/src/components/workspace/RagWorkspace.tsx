"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GraduationCap, SlidersHorizontal } from "lucide-react";
import {
  CourseCompletionModal,
  type MasteryCelebration,
} from "@/components/studio/CourseCompletionModal";
import { LessonFlowRail, type RailCta } from "@/components/studio/LessonFlowRail";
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
  StillConfusedButton,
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
import { cn } from "./cn";
import { Composer } from "./Composer";
import { ErrorBanner } from "./ErrorBanner";
import { FilterStrip } from "./FilterStrip";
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
 * Calm 2-row Liquid Glass lesson workspace:
 * - Row 1 (52px): StudioHeader (.lg-glass) with Back, Lesson breadcrumb, and quiet Account / More menu.
 * - Row 2 (36px): LessonFlowRail in Lesson Flow, or compact inline Filter toggle in Open Q&A.
 * - Below: Headerless ResizableSplitPane (Tutor chat + floating glass Composer on left; solid Visual stage
 *   + whisper-quiet Sources trigger opening Liquid Glass SourcesSheet on right).
 */
export function RagWorkspace({
  initialModule = null,
  initialPrompt = null,
  initialLessonId = null,
  initialMode = null,
  onNavigateCourse,
  onLessonChange,
  onOpenJourney,
}: Props) {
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
    () => ({ get: progress.learnerState, set: progress.applyLearnerState }),
    [progress.learnerState, progress.applyLearnerState],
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
  // Filters only mount in Open Q&A mode, defaulting closed so there is zero chrome clutter.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [splitRatio, setSplitRatio] = useSplitRatio();
  const [maximize, setMaximize] = useState<PaneMaximize>("split");
  const [mobilePane, setMobilePane] = useState<MobilePane>("left");
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [handledInspect, setHandledInspect] = useState<string | null>(null);

  // Open the lesson's session whenever Lesson Flow shows a lesson.
  const openLesson = session.open;
  useEffect(() => {
    if (inCourse && lessonUnit) openLesson(sessionLessonOf(lessonUnit));
  }, [inCourse, lessonUnit, openLesson]);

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

  // Anti-flicker heldTurn: keep the previous visual mounted while a `still_confused` turn streams.
  const latestCourseTurn = inCourse ? (session.turns.at(-1) ?? null) : null;
  const composingSimpler =
    latestCourseTurn !== null &&
    latestCourseTurn.kind === "still_confused" &&
    latestCourseTurn.status === "streaming" &&
    !latestCourseTurn.surfaceIds.includes(WIDGETS_SURFACE_ID);
  const heldTurn = composingSimpler ? (widgetTurns.at(-1) ?? null) : null;

  const selectedTurn =
    (selectedTurnId ? turns.find((t) => t.id === selectedTurnId) : null) ?? heldTurn ?? latestTurn;
  const selectedHasWidgets = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));

  // Clicking an inline citation `[1]` or source link opens the Liquid Glass SourcesSheet immediately.
  const inspectKey = inspect ? `${inCourse ? "c" : "q"}${inspect.nonce}` : null;
  if (inspectKey !== null && inspectKey !== handledInspect) {
    setHandledInspect(inspectKey);
    setSourcesOpen(true);
  }

  const threadEndRef = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount === 0) return;
    threadEndRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [turnCount]);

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

  function handleRailCta(cta: NonNullable<RailCta>) {
    if (cta.kind === "next_lesson") {
      handleNextUnit();
      return;
    }
    if (cta.kind === "start" || cta.kind === "resume") session.startStep();
    else if (cta.kind === "next") session.advance();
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

  function focusTurn(turnId: string) {
    setSelectedTurnId(turnId);
    if (inCourse) setExamOpen(false);
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
  }

  // ── Lesson state for the rail and the stage ─────────────────────────────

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
  const selectedCourseTurn = inCourse ? (selectedTurn as CourseTurn | null) : null;
  const stageStepId = selectedCourseTurn?.focusStepId ?? activeStepId ?? stepIds[0] ?? null;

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

  const lessonContext: LessonWidgetContextValue | null =
    inCourse && lessonUnit && stageStepId
      ? {
          lessonId: lessonUnit.id,
          stepId: stageStepId,
          assessmentResults: examResults,
          onContinue: exam?.result?.passed ? () => handleContinue(exam.nextLessonId) : undefined,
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

  return (
    <div className="flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      {/* Row 1: Single 52px Apple Liquid Glass bar */}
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
      />

      {/* Row 2: Compact 36px LessonFlowRail (Lesson Flow) OR inline Filter toggle bar (Open Q&A) */}
      {inCourse && lessonUnit ? (
        <LessonFlowRail
          unit={lessonUnit}
          view={view}
          saved={saved}
          activeStepId={activeStepId}
          objective={objective}
          examOpen={examOnStage}
          busy={busy || opening}
          hasNextLesson={nextUnitTarget !== null}
          locked={gate === "locked"}
          onSelectStep={handleSelectStep}
          onCta={handleRailCta}
          onOpenExam={() => (exam ? setExamOpen(true) : startExam())}
        />
      ) : (
        <>
          <div className="flex min-h-[36px] shrink-0 items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 lg:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen((open) => !open)}
                className={cn(
                  "lg-glass-pill inline-flex h-7 cursor-pointer items-center gap-1.5 px-3 text-[12px] font-medium transition-colors duration-150",
                  filtersOpen
                    ? "text-[var(--ink)] ring-1 ring-[var(--line-strong)]"
                    : "text-[var(--ink-2)] hover:text-[var(--ink)]",
                )}
              >
                <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                <span>Filters</span>
                {activeFilterCount > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--blue)] px-1 font-mono text-[10px] font-semibold tabular-nums text-[var(--on-blue)]">
                    {activeFilterCount}
                  </span>
                ) : null}
              </button>
              {qaScopeSummary ? (
                <span className="truncate text-[12px] text-[var(--muted)]">{qaScopeSummary}</span>
              ) : null}
            </div>

            {lessonUnit || activeCourse ? (
              <button
                type="button"
                onClick={() => switchMode("course")}
                className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--paper)] px-3 text-[12px] font-medium text-[var(--ink-2)] transition-colors hover:border-[var(--line-strong)] hover:text-[var(--ink)]"
              >
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to lesson</span>
              </button>
            ) : null}
          </div>

          {filtersOpen ? (
            <FilterStrip
              facets={facets}
              facetsError={facetsError}
              filters={filters}
              onChange={(patch) => {
                setFilters(patch);
              }}
            />
          ) : null}
        </>
      )}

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
          left={
            <main
              aria-label="Conversation"
              className="studio-scroll relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
            >
              <div className="flex flex-1 flex-col px-4 pb-6 pt-5 @md:px-6">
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
                      <LessonIntro
                        course={lessonCourse}
                        unit={lessonUnit}
                        saved={saved}
                        detail={session.detail?.lesson.id === lessonUnit.id ? session.detail : null}
                        busy={busy}
                        opening={opening}
                        onStart={() => session.startStep()}
                      />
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
                            onFocusWidgets={focusTurn}
                            tone={tone}
                            stepSubtitle={stepObjective}
                            liveText={turn.streamingText}
                            answerAction={
                              latest && canBeConfused ? (
                                <StillConfusedButton
                                  busy={busy}
                                  onClick={() => session.stillConfused()}
                                />
                              ) : null
                            }
                            footer={
                              <CourseTurnFooter
                                turn={turn}
                                latest={latest}
                                busy={busy}
                                courseSlug={lessonCourse.slug}
                                onAsk={handleSend}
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
                <div ref={threadEndRef} className="scroll-mb-24" />
              </div>

              {/* Floating Liquid Glass Composer anchored over bottom of chat pane */}
              <div className="sticky bottom-3 z-10 mx-3 mb-3 shrink-0">
                <Composer
                  key={initialPrompt ?? "default-composer"}
                  onSend={handleSend}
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
            </main>
          }
          right={
            <WidgetStageBody
              selectedTurn={selectedTurn}
              sourceCount={activeSourceCount}
              sourcesOpen={sourcesOpen}
              onOpenSources={() => setSourcesOpen(true)}
              activeCourse={headerCourse}
              onTriggerPrompt={handleSend}
              lessonContext={lessonContext}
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
              emptyState={inCourse && lessonUnit ? <LessonStageEmpty unit={lessonUnit} /> : undefined}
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
