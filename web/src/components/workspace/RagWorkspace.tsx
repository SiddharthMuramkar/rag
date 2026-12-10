"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GraduationCap, MessageCircleQuestion } from "lucide-react";
import { LessonFlowRail, type RailCta } from "@/components/studio/LessonFlowRail";
import { LessonMasteryBanner } from "@/components/studio/LessonMasteryBanner";
import {
  CourseTurnFooter,
  ExamStage,
  ExperimentBanner,
  LessonIntro,
  LessonStageEmpty,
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
import { WIDGETS_SURFACE_ID } from "@/lib/a2ui/schemas";
import { useRagChat } from "@/lib/a2ui/useRagChat";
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
    examStepId: unit.examStepId,
  };
}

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
  if (turn.kind === "user_message") return "question";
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

  const selectedTurn =
    (selectedTurnId ? turns.find((t) => t.id === selectedTurnId) : null) ?? latestTurn;
  const turnKey = turnKeyOf(selectedTurn);
  const selectedHasWidgets = Boolean(selectedTurn?.surfaceIds.includes(WIDGETS_SURFACE_ID));
  const selectedHasSources = Boolean(selectedTurn?.sources);
  const defaultRightTab: RightPaneTab =
    selectedHasWidgets || !selectedHasSources || (inCourse && examOpen) ? "widgets" : "sources";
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
    const leaving = onLessonChange?.(course.slug, unit.id) === true;
    session.open(sessionLessonOf(unit));
    if (start && !leaving) session.startStep();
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
        onLessonChange?.(course.slug, unit.id);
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
    setSelectedTurnId(null);
    setTabChoice(null);
    if (inCourse) session.ask(question);
    else chat.send(question);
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
        onLessonChange?.(course.slug, unit.id);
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
  const view = inCourse ? session.view : null;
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

  const exam = session.exam;
  const examResults = exam?.result && exam.assessment ? { [exam.assessment.assessment_id]: exam.result } : {};
  const nextLesson = exam?.nextLessonId ? findLesson(exam.nextLessonId) : null;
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
    inCourse && lessonCourse ? `${lessonCourse.title} · ${lessonUnit?.title}` : activeCourse ? activeCourse.title : "All 13 courses",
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
          examOpen={examOpen && exam !== null}
          busy={busy}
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
                    {session.turns.length === 0 ? (
                      <LessonIntro
                        course={lessonCourse}
                        unit={lessonUnit}
                        saved={saved}
                        detail={session.detail?.lesson.id === lessonUnit.id ? session.detail : null}
                        busy={busy}
                        onStart={() => session.startStep()}
                        onOpenQa={() => switchMode("qa")}
                      />
                    ) : (
                      session.turns.map((turn, index) => (
                        <TurnView
                          key={turn.id}
                          turn={turn}
                          onRetry={handleRetry}
                          selected={turn.id === selectedTurn?.id}
                          onFocusWidgets={(id) => focusTurn(id, "widgets")}
                          onFocusSources={(id) => focusTurn(id, "sources")}
                          eyebrow={TURN_EYEBROW[turn.kind]}
                          tone={turnTone(turn)}
                          footer={
                            <CourseTurnFooter
                              turn={turn}
                              latest={index === session.turns.length - 1}
                              busy={busy}
                              onAsk={handleSend}
                            />
                          }
                        />
                      ))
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
              stageOverride={stageOverride}
              emptyState={inCourse && lessonUnit ? <LessonStageEmpty unit={lessonUnit} /> : undefined}
            />
          }
        />
      </div>
    </div>
  );
}
