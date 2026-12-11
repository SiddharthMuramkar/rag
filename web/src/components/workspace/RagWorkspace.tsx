"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GraduationCap, MessageCircleQuestion } from "lucide-react";
import { CourseCompletionModal, type MasteryCelebration } from "@/components/studio/CourseCompletionModal";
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
import { StudioHeader } from "@/components/studio/StudioHeader";
import { SyllabusDrawer } from "@/components/studio/SyllabusDrawer";
import type { LessonWidgetContextValue } from "@/components/studio/WidgetInteractionBar";
import {
  WidgetStageBody,
  WidgetStageHeader,
  type RightPaneTab,
} from "@/components/studio/WidgetStagePane";
import { WIDGETS_SURFACE_ID, type CourseJourneySummary, type LessonUnlockStatus } from "@/lib/a2ui/schemas";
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

type TabChoice = { turnKey: string; tab: RightPaneTab };

type Props = {
  initialModule?: string | null;
  initialPrompt?: string | null;
  /** A lesson to open in Lesson Flow mode (`?lesson=`). */
  initialLessonId?: string | null;
  /** The studio mode to open in (`?mode=`); by default Open Q&A for a prompt, else Lesson Flow in a course. */
  initialMode?: StudioMode | null;
  onNavigateCourse?: (slug: string | null, mode?: StudioMode) => void;
  /**
   * Called when the open lesson changes, to keep the URL in step. Returns true when the page navigates away to
   * open it (another course's page), so the studio does not start a step it is about to leave.
   */
  onLessonChange?: (courseSlug: string, lessonId: string) => boolean | void;
  /** Back to the 7-class journey map (a celebration with nothing after it); by default a full navigation there. */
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
 * arrived or does not list it. The journey is the only source of lock state: nothing here works a lock out.
 */
export function journeyLessonOf(journey: CourseJourneySummary | null, lessonId: string): LessonUnlockStatus | null {
  for (const course of journey?.courses ?? []) {
    const lesson = course.lessons.find((item) => item.lesson_id === lessonId);
    if (lesson) return lesson;
  }
  return null;
}

/**
 * Where a lesson with nothing in its thread stands (v2 SPEC 9.2):
 * - `open`: the lesson can be worked on. A lesson not started yet is welcomed by itself.
 * - `pending`: a lesson not started yet whose lock state is not known (the journey is on its way), or that this
 *   page is navigating away from: nothing that would start it may be sent yet.
 * - `locked`: the journey, or the server's refusal of the welcome, keeps the lesson locked: no turn is sent.
 */
export type LessonGate = "open" | "pending" | "locked";

/** The lesson to open for a course: the first one not yet mastered, else the first. */
export function nextLessonToLearn(
  course: CourseModule,
  isMastered: (lessonId: string) => boolean,
): LessonUnit | null {
  return course.units.find((unit) => !isMastered(unit.id)) ?? course.units[0] ?? null;
}

const TURN_EYEBROW: Record<CourseTurn["kind"], string> = {
  welcome_lesson: "Welcome",
  start_step: "Lesson step",
  advance_step: "Next concept",
  remediate: "Review",
  user_message: "Question",
  widget_interaction: "Widget experiment",
  still_confused: "Simpler visual",
};

function turnTone(turn: CourseTurn): "question" | "step" | "interaction" {
  // "I don't understand" is the learner speaking, as a question is.
  if (turn.kind === "user_message" || turn.kind === "still_confused") return "question";
  if (turn.kind === "widget_interaction") return "interaction";
  return "step";
}

function turnKeyOf(turn: { id: string; surfaceIds: string[]; sources: unknown } | null): string {
  return `${turn?.id ?? "none"}:${turn?.surfaceIds.includes(WIDGETS_SURFACE_ID) ? "w" : ""}:${
    turn?.sources ? "s" : ""
  }`;
}

/**
 * Diversified full-viewport 2-pane Lesson Studio, in two modes (SPEC 7.1):
 * - Lesson Flow: the LessonFlowRail over a patient tutor thread (left) and the step's live widget stage (right),
 *   then the graded mastery test.
 * - Open Q&A: free questions over the corpus through /api/chat/stream, with filters.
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
  const { turns: chatTurns, busy: chatBusy, inspect: chatInspect, facets, facetsError, filters, setFilters } =
    chat;

  const progress = useCourseProgress({ serverSync: true });
  const store = useMemo<LearnerStateStore>(
    () => ({ get: progress.learnerState, set: progress.applyLearnerState }),
    [progress.learnerState, progress.applyLearnerState],
  );
  const session = useCourseSession({ store });

  const initialLesson = findLesson(initialLessonId);
  const [mode, setMode] = useState<StudioMode>(
    () => initialMode ?? (initialPrompt ? "qa" : initialLesson || getCourseBySlug(initialModule) ? "course" : "qa"),
  );
  const [lessonId, setLessonId] = useState<string | null>(() => {
    if (initialLesson) return initialLesson.unit.id;
    const course = getCourseBySlug(initialModule);
    return course ? (nextLessonToLearn(course, () => false)?.id ?? null) : null;
  });
  const [examOpen, setExamOpen] = useState(false);
  // The lesson this page is navigating away for (it lives on another course's page): not started from here.
  const [leavingFor, setLeavingFor] = useState<string | null>(null);

  const activeCourse = getCourseBySlug(filters.module);
  const lessonFound = findLesson(lessonId);
  const lessonUnit = lessonFound?.unit ?? null;
  const lessonCourse = lessonFound?.course ?? null;
  const inCourse = mode === "course" && lessonUnit !== null && lessonCourse !== null;

  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [splitRatio, setSplitRatio] = useSplitRatio();
  const [maximize, setMaximize] = useState<PaneMaximize>("split");
  const [mobilePane, setMobilePane] = useState<MobilePane>("left");
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [tabChoice, setTabChoice] = useState<TabChoice | null>(null);
  const [handledInspect, setHandledInspect] = useState<string | null>(null);

  // Open the lesson's session (no request but its blueprint) whenever Lesson Flow shows a lesson.
  const openLesson = session.open;
  useEffect(() => {
    if (inCourse && lessonUnit) openLesson(sessionLessonOf(lessonUnit));
  }, [inCourse, lessonUnit, openLesson]);

  // A page Next hid and shows again (cacheComponents) is no longer on its way elsewhere.
  useEffect(() => () => setLeavingFor(null), []);

  const turns: readonly CourseTurn[] | ReturnType<typeof useRagChat>["turns"] = inCourse
    ? session.turns
    : chatTurns;
  const inspect = inCourse ? session.inspect : chatInspect;
  const busy = inCourse ? session.busy : chatBusy;

  const sourceTurns = turns.filter((turn) => turn.sources !== null);
  const widgetTurns = turns.filter((turn) => turn.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const latestTurn = turns.at(-1) ?? null;

  // A new course turn (a step, a question, a review) takes the stage back from the mastery test, and a newly
  // generated test takes it over, whichever control (the rail or a widget action) asked for it.
  const courseTurnCount = session.turns.length;
  const [seenCourseTurns, setSeenCourseTurns] = useState(courseTurnCount);
  if (courseTurnCount !== seenCourseTurns) {
    setSeenCourseTurns(courseTurnCount);
    if (courseTurnCount > seenCourseTurns) {
      setExamOpen(false);
      setSelectedTurnId(null);
      setTabChoice(null);
    }
  }
  // Keyed on the test's id, not its status: "loading" and "ready" can land in the same render.
  const examId = session.exam?.id ?? null;
  const [seenExamId, setSeenExamId] = useState(examId);
  if (examId !== seenExamId) {
    setSeenExamId(examId);
    if (examId !== null) {
      setExamOpen(true);
      setTabChoice(null);
      if (maximize === "left") setMaximize("split");
    }
  }

  // While the tutor composes a simpler visual ("I don't understand"), the stage keeps the widget the learner is
  // looking at. The simpler one takes its place when it arrives: no skeleton in between, nothing jumps.
  const latestCourseTurn = inCourse ? (session.turns.at(-1) ?? null) : null;
  const composingSimpler =
    latestCourseTurn !== null &&
    latestCourseTurn.kind === "still_confused" &&
    latestCourseTurn.status === "streaming" &&
    !latestCourseTurn.surfaceIds.includes(WIDGETS_SURFACE_ID);
  const heldTurn = composingSimpler ? (widgetTurns.at(-1) ?? null) : null;

  const selectedTurn =
    (selectedTurnId ? turns.find((t) => t.id === selectedTurnId) : null) ?? heldTurn ?? latestTurn;
  const turnKey = turnKeyOf(selectedTurn);
  const selectedHasWidgets = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const selectedHasSources = Boolean(selectedTurn?.sources);
  // A lesson turn always ends with a widget, so the stage waits for it on the Widgets tab instead of showing the
  // turn's sources for the moment between the two frames (the pane would flip back and forth).
  const awaitingWidget = inCourse && selectedTurn?.status === "streaming";
  const defaultRightTab: RightPaneTab =
    selectedHasWidgets || !selectedHasSources || (inCourse && examOpen) || awaitingWidget ? "widgets" : "sources";
  const rightTab: RightPaneTab =
    tabChoice !== null && tabChoice.turnKey === turnKey ? tabChoice.tab : defaultRightTab;

  // An inspect_chunk action switches the Right Pane to Sources and brings it into view.
  const inspectKey = inspect ? `${inCourse ? "c" : "q"}${inspect.nonce}` : null;
  if (inspectKey !== null && inspectKey !== handledInspect) {
    setHandledInspect(inspectKey);
    setTabChoice({ turnKey, tab: "sources" });
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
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
  const nextUnitTarget = headerCourse && headerUnit ? getNextUnit(headerCourse.slug, headerUnit.id) : null;
  const activeFilterCount = (filters.module ? 1 : 0) + (filters.sourceKind ? 1 : 0);

  const isMastered = (id: string) => progress.lessonState(id)?.mastered ?? false;

  // ── Lesson Flow actions ─────────────────────────────────────────────────

  /** Whether the saved progress says the lesson was started (or mastered) before. */
  function wasStarted(unitId: string): boolean {
    const lesson = progress.lessonState(unitId);
    return lesson !== null && lesson.status !== "not_started";
  }

  /**
   * Tells the page which lesson is shown (the URL follows). True when the page navigates away for it: the lesson
   * then starts on the page it lives on, not here.
   */
  function announceLesson(courseSlug: string, unitId: string): boolean {
    const leaving = onLessonChange?.(courseSlug, unitId) === true;
    setLeavingFor(leaving ? unitId : null);
    return leaving;
  }

  /**
   * Before a lesson the journey lists as locked is shown as locked, the server is asked again. The journey can
   * be a moment behind the learner: a passed Mastery Test reaches it with the next save, and "Next lesson" is
   * often clicked sooner than that.
   */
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
    setTabChoice(null);
    progress.recordVisit(course.slug, unit.id);
    const leaving = announceLesson(course.slug, unit.id);
    session.open(sessionLessonOf(unit));
    // A lesson started before resumes at once. One not started yet is welcomed by the gate below, once the
    // journey says it is open.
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
    setTabChoice(null);
    setFilters({ module: slug });
    if (mode === "course" && course) {
      const unit = nextLessonToLearn(course, isMastered);
      if (unit) {
        // In Lesson Flow the course's next lesson opens, and the URL names it.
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
    if (cta.kind === "start" || cta.kind === "resume") session.startStep();
    else if (cta.kind === "next") session.advance();
    else if (!examUnlocked && activeStepId) {
      // From the final concept: advancing unlocks the test, then the test opens.
      session.advance({ thenStartExam: true });
    } else startExam();
  }

  function handleSelectStep(stepId: string) {
    setExamOpen(false);
    setSelectedTurnId(null);
    setTabChoice(null);
    if (stepId !== activeStepId || session.turns.length === 0) session.startStep(stepId);
  }

  // ── Shared actions ──────────────────────────────────────────────────────

  function handleSend(question: string) {
    if (inCourse && gate !== "open") return;
    setSelectedTurnId(null);
    setTabChoice(null);
    if (inCourse) session.ask(question);
    else chat.send(question);
  }

  /** Unlock All from a locked lesson's panel: the preference is saved, then the lesson starts. */
  async function handleUnlockAll(unitId: string) {
    await progress.setUnlockAllMode(true);
    // Also for a lesson the server refused: its refusal stands until the lesson is welcomed anew.
    session.welcome(unitId);
  }

  function handleRetry(turnId: string) {
    if (inCourse) session.retry(turnId);
    else chat.retry(turnId);
  }

  function handleReset() {
    setSelectedTurnId(null);
    setTabChoice(null);
    setExamOpen(false);
    if (inCourse && lessonUnit) {
      session.close();
      session.open(sessionLessonOf(lessonUnit));
    } else {
      chat.reset();
    }
  }

  function switchMode(next: StudioMode) {
    setSelectedTurnId(null);
    setTabChoice(null);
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

  function focusTurn(turnId: string, tab: RightPaneTab) {
    setSelectedTurnId(turnId);
    if (inCourse) setExamOpen(false);
    const target = turns.find((t) => t.id === turnId) ?? null;
    setTabChoice({ turnKey: turnKeyOf(target), tab });
    if (maximize === "left") setMaximize("split");
    setMobilePane("right");
  }

  // ── Lesson state for the rail and the stage ─────────────────────────────

  const saved = lessonUnit ? progress.lessonState(lessonUnit.id) : null;
  // The session follows the lesson shown one effect later: until then its view is another lesson's.
  const sessionOpen = lessonUnit !== null && session.lesson?.id === lessonUnit.id;
  const view = inCourse && sessionOpen ? session.view : null;
  const lessonStarted = view !== null || (saved !== null && saved.status !== "not_started");
  const examOnStage = examOpen && session.exam !== null;

  // ── The lesson's gate (v2 SPEC 9.2) ──────────────────────────────────────
  // A lesson not started yet, with nothing in its thread, starts by itself: the tutor's welcome is sent as soon
  // as the server's journey says the lesson is open. Until the journey has answered nothing is sent: this
  // browser's saved state may be empty while the server holds the learner's real progress and Unlock All
  // preference, and the server would refuse the welcome of the wrong state. When the journey cannot be had
  // (`error`) the welcome is sent anyway, and the server's refusal of a locked lesson is shown as the same lock.
  const atGate = inCourse && lessonUnit !== null && !lessonStarted && session.turns.length === 0;
  const journeySettled = progress.journeyStatus === "ready" || progress.journeyStatus === "error";
  const journeyLesson =
    lessonUnit && progress.journeyStatus === "ready" ? journeyLessonOf(progress.journey, lessonUnit.id) : null;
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
  // The lesson is about to start by itself (its journey is on its way, or its welcome is due): the controls that
  // would start it wait, so nothing is asked for twice.
  const opening = atGate && gate !== "locked";
  const welcomeLesson = session.welcome;
  useEffect(() => {
    // Exactly once: the session welcomes only an empty thread, and is written for effects that React or Next
    // tear down and set up again (see the top of useCourseSession.ts).
    if (welcomeDue !== null) welcomeLesson(welcomeDue);
  }, [welcomeDue, welcomeLesson]);
  const stepIds = lessonUnit?.steps.map((step) => step.id) ?? [];
  const rawActive = view?.active_step_id ?? saved?.active_step_id ?? null;
  const activeStepId = rawActive && stepIds.includes(rawActive) ? rawActive : null;
  const examUnlocked = view?.exam_unlocked ?? saved?.exam_unlocked ?? false;
  const selectedCourseTurn = inCourse ? (selectedTurn as CourseTurn | null) : null;
  const stageStepId = selectedCourseTurn?.focusStepId ?? activeStepId ?? stepIds[0] ?? null;
  const objective =
    stageStepId && session.detail?.lesson.id === lessonUnit?.id
      ? (session.detail?.lesson.steps.find((step) => step.id === stageStepId)?.learning_objective ?? null)
      : null;
  const stageStatus =
    stageStepId ? (view?.step_statuses[stageStepId] ?? saved?.steps[stageStepId]?.status ?? null) : null;
  const experiment =
    selectedCourseTurn?.lessonState?.guided_experiment ??
    (selectedCourseTurn?.id === latestTurn?.id ? (view?.guided_experiment ?? null) : null);
  const showExperiment =
    inCourse && !examOpen && Boolean(experiment) && stageStatus === "active" && selectedHasWidgets;

  // "I don't understand" needs a concept step the tutor has opened, and is no part of the Mastery Test.
  const canBeConfused = inCourse && lessonStarted && !examOnStage;
  // The simpler widget the tutor swapped in on the turn the stage shows, if it did.
  const adaptive = selectedCourseTurn?.adaptiveWidget ?? null;

  const exam = session.exam;
  const examResults = exam?.result && exam.assessment ? { [exam.assessment.assessment_id]: exam.result } : {};
  const nextLesson = exam?.nextLessonId ? findLesson(exam.nextLessonId) : null;

  // ── The celebration of a passed Mastery Test (v2 SPEC 9.3) ───────────────
  // A pass is an event: its celebration is worked out once, when the graded test arrives, and shown until the
  // learner moves on or closes it. Keyed on the test's id, so a later render or a reload never shows it again,
  // and a retake that passes (a new id) is celebrated in its own right.
  const passedExamId = inCourse && exam?.result?.passed ? exam.id : null;
  const [celebratedExamId, setCelebratedExamId] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<MasteryCelebration | null>(null);
  if (passedExamId !== null && passedExamId !== celebratedExamId) {
    setCelebratedExamId(passedExamId);
    setCelebration(
      lessonUnit && exam?.result ? masteryCelebrationOf(lessonUnit.id, exam.result.score, isMastered) : null,
    );
  }

  /** The celebration's primary button: on to what follows, or back to the journey map when nothing does. */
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

  const stageOverride =
    inCourse && examOpen && exam && lessonUnit && lessonContext ? (
      <ExamStage
        exam={exam}
        context={lessonContext}
        onRetry={startExam}
        banner={
          exam.result ? (
            <LessonMasteryBanner
              result={exam.result}
              unit={lessonUnit}
              nextLesson={
                nextLesson
                  ? { id: nextLesson.unit.id, title: nextLesson.unit.title, courseTitle: nextLesson.course.title }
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

  const scopeParts: string[] = [];
  scopeParts.push(
    inCourse && lessonCourse ? `${lessonCourse.title} · ${lessonUnit?.title}` : activeCourse ? activeCourse.title : "All 7 courses",
  );
  if (!inCourse && filters.sourceKind) scopeParts.push(`${filters.sourceKind}s only`);
  const scopeSummary = `${inCourse ? "Lesson" : "Scope"}: ${scopeParts.join(" · ")}`;

  const modeTabs = (
    <div role="tablist" aria-label="Studio mode" className="flex items-center gap-0.5 rounded-[7px] bg-[var(--track)] p-0.5">
      {(
        [
          { id: "course", label: "Lesson Flow", icon: GraduationCap },
          { id: "qa", label: "Open Q&A", icon: MessageCircleQuestion },
        ] as const
      ).map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={mode === id}
          onClick={() => switchMode(id)}
          className={cn(
            "inline-flex h-6 items-center gap-1 rounded-[5px] px-2 text-[11.5px] font-medium transition-colors",
            mode === id
              ? "bg-[var(--paper)] text-[var(--ink)] shadow-[0_0_0_1px_var(--line)]"
              : "text-[var(--muted)] hover:text-[var(--ink)]",
          )}
        >
          <Icon aria-hidden className="size-3" />
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <StudioHeader
        activeCourse={headerCourse}
        activeUnit={headerUnit}
        activeUnitCompleted={headerUnit ? progress.isCompleted(headerUnit.id) : false}
        onToggleActiveUnitComplete={headerUnit ? () => progress.toggleUnit(headerUnit.id) : undefined}
        onNextUnit={handleNextUnit}
        hasNextUnit={nextUnitTarget !== null}
        onSelectCourse={handleSelectCourse}
        syllabusOpen={syllabusOpen}
        onToggleSyllabus={() => setSyllabusOpen((open) => !open)}
        filtersOpen={filtersOpen}
        activeFilterCount={activeFilterCount}
        onToggleFilters={() => setFiltersOpen((open) => !open)}
        splitRatio={splitRatio}
        maximize={maximize}
        onSelectSplitPreset={(preset) => {
          setMaximize("split");
          setSplitRatio(preset);
        }}
        onReset={handleReset}
      />

      {inCourse && lessonUnit ? (
        <LessonFlowRail
          unit={lessonUnit}
          view={view}
          saved={saved}
          activeStepId={activeStepId}
          objective={objective}
          examOpen={examOnStage}
          busy={busy || opening}
          locked={gate === "locked"}
          onSelectStep={handleSelectStep}
          onCta={handleRailCta}
          onOpenExam={() => (exam ? setExamOpen(true) : startExam())}
        />
      ) : filtersOpen ? (
        <FilterStrip
          facets={facets}
          facetsError={facetsError}
          filters={filters}
          onChange={(patch) => {
            setFilters(patch);
          }}
        />
      ) : null}

      <div
        id="main-content"
        tabIndex={-1}
        className="flex min-h-0 min-w-0 flex-1 overflow-hidden outline-none"
      >
        <SyllabusDrawer
          open={syllabusOpen}
          activeCourse={headerCourse}
          activeUnitId={inCourse ? lessonId : null}
          isCompleted={progress.isCompleted}
          onToggleComplete={progress.toggleUnit}
          courseProgress={progress.courseProgress}
          overallProgress={progress.overallProgress()}
          onSelectUnit={handleLaunchUnit}
          onSelectCourse={(slug) => handleSelectCourse(slug)}
          onClose={() => setSyllabusOpen(false)}
          lessonState={progress.lessonState}
          exportProgressJson={progress.exportProgressJson}
          importProgressJson={progress.importProgressJson}
        />

        <ResizableSplitPane
          ratio={splitRatio}
          onRatioChange={setSplitRatio}
          maximize={maximize}
          onMaximizeChange={setMaximize}
          mobileActivePane={mobilePane}
          onMobilePaneChange={setMobilePane}
          leftLabel="RAG Tutor"
          rightLabel="Widgets & Sources"
          leftBadge={turns.length || null}
          rightBadge={widgetTurns.length + sourceTurns.length || null}
          leftHeader={
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--logo-blue)]"
                aria-hidden="true"
              />
              <span className="truncate font-mono text-[11.5px] font-medium uppercase tracking-[0.06em] text-[var(--ink)]">
                {inCourse ? "Patient Tutor" : "RAG Tutor"}
              </span>
              {modeTabs}
              {headerCourse ? (
                <span className="hidden truncate rounded-[5px] border border-[var(--rule)] bg-[var(--wash)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--muted)] sm:inline">
                  {headerCourse.code}
                </span>
              ) : null}
            </div>
          }
          rightHeader={
            <WidgetStageHeader
              activeTab={rightTab}
              onChangeTab={(nextTab) => setTabChoice({ turnKey, tab: nextTab })}
              widgetTurnCount={widgetTurns.length}
              sourceTurnCount={sourceTurns.length}
              turns={turns}
              selectedTurnId={selectedTurn?.id ?? null}
              onSelectTurn={(id) => focusTurn(id, "widgets")}
            />
          }
          left={
            <main aria-label="Conversation" className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 @md:px-5">
                {inCourse && lessonUnit && lessonCourse ? (
                  <div className="flex min-w-0 flex-col gap-7">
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
                        onOpenQa={() => switchMode("qa")}
                      />
                    ) : (
                      session.turns.map((turn, index) => {
                        const latest = index === session.turns.length - 1;
                        return (
                          <TurnView
                            key={turn.id}
                            turn={turn}
                            onRetry={handleRetry}
                            selected={turn.id === selectedTurn?.id}
                            onFocusWidgets={(id) => focusTurn(id, "widgets")}
                            onFocusSources={(id) => focusTurn(id, "sources")}
                            eyebrow={TURN_EYEBROW[turn.kind]}
                            tone={turnTone(turn)}
                            liveText={turn.streamingText}
                            answerAction={
                              latest && canBeConfused ? (
                                <StillConfusedButton busy={busy} onClick={() => session.stillConfused()} />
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
                    {session.actionError ? (
                      <ErrorBanner error={session.actionError} onRetry={() => undefined} />
                    ) : null}
                  </div>
                ) : chatTurns.length === 0 ? (
                  <StarterGallery
                    onPick={handleSend}
                    course={activeCourse}
                    isUnitCompleted={progress.isCompleted}
                    onPickUnit={handleLaunchUnit}
                  />
                ) : (
                  <div className="flex min-w-0 flex-col gap-7">
                    {chatTurns.map((turn) => (
                      <TurnView
                        key={turn.id}
                        turn={turn}
                        onRetry={handleRetry}
                        selected={turn.id === selectedTurn?.id}
                        onFocusWidgets={(id) => focusTurn(id, "widgets")}
                        onFocusSources={(id) => focusTurn(id, "sources")}
                      />
                    ))}
                  </div>
                )}
                <div ref={threadEndRef} />
              </div>

              <Composer
                key={initialPrompt ?? "default-composer"}
                onSend={handleSend}
                scopeSummary={scopeSummary}
                initialDraft={initialPrompt}
                busy={busy}
                onStillConfused={canBeConfused ? () => session.stillConfused() : undefined}
                sendBlocked={
                  !inCourse || gate === "open"
                    ? null
                    : gate === "locked"
                      ? "This lesson is locked"
                      : "Opening the lesson…"
                }
              />
            </main>
          }
          right={
            <WidgetStageBody
              activeTab={rightTab}
              onChangeTab={(nextTab) => setTabChoice({ turnKey, tab: nextTab })}
              selectedTurn={selectedTurn}
              sourceTurns={sourceTurns}
              inspect={inspect}
              activeCourse={headerCourse}
              onTriggerPrompt={handleSend}
              lessonContext={lessonContext}
              stageTop={showExperiment && experiment ? <ExperimentBanner experiment={experiment} /> : null}
              widgetNote={
                <>
                  {adaptive?.triggered ? <AdaptiveWidgetBadge adaptive={adaptive} /> : null}
                  {heldTurn !== null && selectedTurn?.id === heldTurn.id ? <SimplerVisualPending /> : null}
                </>
              }
              stageOverride={stageOverride}
              emptyState={inCourse && lessonUnit ? <LessonStageEmpty unit={lessonUnit} /> : undefined}
            />
          }
        />
      </div>

      <CourseCompletionModal
        celebration={celebration}
        onContinue={handleCelebrationContinue}
        onClose={() => setCelebration(null)}
      />
    </div>
  );
}
