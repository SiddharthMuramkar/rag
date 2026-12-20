"use client";

// Two-pane Liquid Glass learning workspace:
// - StudioHeader (52px .lg-glass-bar + 2px hairline progress + clickable breadcrumb + StepPopover + AuthNavControl)
// - SyllabusDrawer (left floating .lg-glass-sheet across all 7 courses + inline active steps)
// - ResizableSplitPane (desktop viewport-locked split: focal Visual LEFT, Tutor RIGHT + responsive Lesson / Visual mobile toggle)
// - VisualPane (left) + ChatPane (right) + LessonActions (floating glass footer under right pane)
// - SourcesSheet (right floating .lg-glass-sheet of deduplicated cited course sources)
// - ConceptSheet (plain-English term explainer)

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StudioLoadingSkeleton } from "@/app/learn/StudioLoadingSkeleton";
import { collectCitedSources, SourcesSheet } from "@/components/studio/SourcesSheet";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { SyllabusDrawer } from "@/components/studio/SyllabusDrawer";
import { ErrorBanner } from "@/components/workspace/ErrorBanner";
import type { LessonState } from "@/generated/api";
import type { RungNumber } from "@/generated/domain";
import type { VisualAction, VisualSurfaceSnapshot } from "@/generated/visuals";
import { LESSON_PAGE } from "@/copy/lesson";
import {
  COURSE_CATALOG,
  courseByTrackId,
  lessonHref,
} from "@/lib/curriculum/courseCatalog";
import { ChatPane } from "./ChatPane";
import { ConceptSheet } from "./ConceptSheet";
import { LessonActions } from "./LessonActions";
import { LockedLesson } from "./LockedLesson";
import {
  ResizableSplitPane,
  type MobilePane,
  type PaneMaximize,
} from "./ResizableSplitPane";
import type { StepPopoverProps } from "./StepPopover";
import { pickVisualMounts, VisualPane } from "./VisualPane";
import {
  activeRungNumber,
  completedRungCount,
  isV2Ladder,
} from "./ladderControls";
import { outlineLessonTitle } from "./lessonOutline";
import { useLessonSession } from "./useLessonSession";
import { useVisualCheckpoint } from "./useVisualCheckpoint";
import type { TurnVisualContext } from "./visualState";

export interface LessonShellProps {
  sessionId: string;
  /** Optional ?beat= deep link: the lesson jumps there once after it starts. */
  initialBeatId: string | null;
  /** Optional ?concept= deep link (e.g. from "Review with Tutor"). */
  initialConceptId?: string | null;
  /** Optional ?rung=1|2|3 deep link for v2_ladder lessons. */
  initialRung?: RungNumber | null;
}

/** Steps the learner has already reached: any step with a turn, every done step, and the current one. */
export function visitedStepIds(state: LessonState): string[] {
  const visited = new Set<string>(state.progress.completed_beat_ids);
  for (const entry of state.turns) visited.add(entry.beat_id);
  if (state.progress.current_beat_id) visited.add(state.progress.current_beat_id);
  return [...visited];
}

export function LessonShell({
  sessionId,
  initialBeatId,
  initialConceptId = null,
  initialRung = null,
}: LessonShellProps) {
  const consumeVisualContextRef = useRef<
    | ((
        explicitAction?: VisualAction,
        overrideSnapshot?: VisualSurfaceSnapshot | null,
      ) => TurnVisualContext | null)
    | null
  >(null);
  const commitVisualBaselineRef = useRef<(() => void) | null>(null);
  const flushVisualCheckpointRef = useRef<(() => Promise<void>) | null>(null);

  const getTurnVisualContext = useCallback(
    (explicitAction?: VisualAction, overrideSnapshot?: VisualSurfaceSnapshot | null) =>
      consumeVisualContextRef.current?.(explicitAction, overrideSnapshot) ?? null,
    [],
  );
  const flushVisualCheckpoint = useCallback(
    () => flushVisualCheckpointRef.current?.() ?? Promise.resolve(),
    [],
  );
  const onTurnVisualContextSent = useCallback(() => {
    commitVisualBaselineRef.current?.();
  }, []);

  const lesson = useLessonSession(sessionId, initialBeatId, {
    initialConceptId,
    initialRung,
    getTurnVisualContext,
    flushVisualCheckpoint,
    onTurnVisualContextSent,
  });

  const [openConceptId, setOpenConceptId] = useState<string | null>(null);
  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [practiceSkipped, setPracticeSkipped] = useState(false);
  const [maximize, setMaximize] = useState<PaneMaximize>("split");
  const [mobilePane, setMobilePane] = useState<MobilePane>("right");
  const { state } = lesson;
  const sessionTrackId = state?.session.track_id;
  const v2 = isV2Ladder(state);
  const currentRung = state && v2 ? activeRungNumber(state) : 1;

  const visualCheckpoint = useVisualCheckpoint({
    sessionId,
    enabled: v2,
    activeRung: currentRung,
    persistedVisualState: state?.progress.visual_state,
    pendingSurface: lesson.pendingTurn?.visualSurface ?? null,
  });

  const { consumeTurnVisualContext, commitTurnBaseline, flushCheckpoint } = visualCheckpoint;
  useEffect(() => {
    consumeVisualContextRef.current = consumeTurnVisualContext;
    commitVisualBaselineRef.current = () => commitTurnBaseline();
    flushVisualCheckpointRef.current = flushCheckpoint;
  }, [consumeTurnVisualContext, commitTurnBaseline, flushCheckpoint]);

  const course = useMemo(() => {
    if (sessionTrackId) {
      const byTrack = courseByTrackId(sessionTrackId);
      if (byTrack) return byTrack;
    }
    return COURSE_CATALOG.find((entry) =>
      entry.lessons.some((item) => item.id === sessionId),
    );
  }, [sessionId, sessionTrackId]);

  const title = state?.session.title ?? outlineLessonTitle(sessionId) ?? "";
  const visited = useMemo(() => (state ? visitedStepIds(state) : []), [state]);
  const citedSources = useMemo(
    () => (state ? collectCitedSources(state.turns) : []),
    [state],
  );
  const pendingVisualMounts = lesson.pendingTurn?.visualMounts ?? null;
  const pendingVisualEnvelopes = lesson.pendingTurn?.visualEnvelopes ?? null;
  const hasVisual = useMemo(
    () =>
      Boolean(visualCheckpoint.activeSurface) ||
      Boolean(pendingVisualEnvelopes && pendingVisualEnvelopes.length > 0) ||
      (state ? pickVisualMounts(state, pendingVisualMounts).mounts.length > 0 : false),
    [state, pendingVisualMounts, pendingVisualEnvelopes, visualCheckpoint.activeSurface],
  );
  const busy = lesson.submitting || lesson.completing || lesson.startingTest;

  if (lesson.phase === "loading") {
    return <StudioLoadingSkeleton />;
  }

  const stepPopoverProps: StepPopoverProps | null =
    state && v2
      ? {
          beats: [],
          rungs: state.lesson.rungs,
          activeRung: currentRung,
          currentBeatId: state.progress.current_beat_id,
          completedBeatIds: state.progress.completed_beat_ids,
          visitedBeatIds: visited,
          activeRemediation: Boolean(state.active_remediation),
          busy,
          lessonTitle: title,
          hasTest: state.has_test,
          readyForAssessment: state.ready_for_assessment,
          allowEarlyTest: true,
          completed: state.session_completed,
          onJump: (beatId) => void lesson.jumpTo(beatId),
          onJumpRung: (rung) => void lesson.jumpToRung(rung),
          onJumpWrapUp: () => void lesson.jumpToWrapUp(),
          onStartTest: () => void lesson.startTest(),
        }
      : state && state.lesson.beats.length > 0
        ? {
            beats: state.lesson.beats,
            currentBeatId: state.progress.current_beat_id,
            completedBeatIds: state.progress.completed_beat_ids,
            visitedBeatIds: visited,
            activeRemediation: Boolean(state.active_remediation),
            busy,
            lessonTitle: title,
            hasTest: state.has_test,
            readyForAssessment: state.ready_for_assessment,
            completed: state.session_completed,
            onJump: (beatId) => void lesson.jumpTo(beatId),
            onStartTest: () => void lesson.startTest(),
          }
        : null;

  const completedSteps = state
    ? v2
      ? completedRungCount(state)
      : state.progress.completed_beat_ids.length
    : 0;
  const totalSteps = state
    ? v2
      ? state.lesson.rungs.length
      : state.lesson.beats.length
    : 0;

  let body: ReactNode;
  if (lesson.phase === "locked") {
    body = <LockedLesson sessionId={sessionId} onRetry={lesson.retry} />;
  } else if (lesson.phase === "error" || !state) {
    body = (
      <div className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="lg-glass-card w-full max-w-[480px] rounded-[20px] p-5">
          <ErrorBanner
            title="Could not open this lesson"
            message={lesson.loadError ?? LESSON_PAGE.loadError}
            onRetry={lesson.retry}
            retryLabel={LESSON_PAGE.tryAgain}
          />
        </div>
      </div>
    );
  } else {
    body = (
      <ResizableSplitPane
        maximize={maximize}
        footerPane="right"
        mobileActivePane={mobilePane}
        onMobilePaneChange={setMobilePane}
        leftTabLabel="Visual"
        rightTabLabel="Lesson"
        leftHasContent={hasVisual}
        left={
          <VisualPane
            state={state}
            pendingMounts={pendingVisualMounts}
            v2Surface={visualCheckpoint.activeSurface}
            v2Envelopes={pendingVisualEnvelopes}
            v2History={visualCheckpoint.history}
            onVisualInputChange={visualCheckpoint.handleInputChange}
            onVisualAction={(action, snap) => void lesson.sendVisualAction(action, snap)}
            onEventRecorded={lesson.recordWidgetEvent}
            maximized={maximize === "left"}
            onToggleMaximize={() =>
              setMaximize((prev) => (prev === "left" ? "split" : "left"))
            }
            citedCount={citedSources.length}
            sourcesOpen={sourcesOpen}
            onOpenSources={() => setSourcesOpen(true)}
          />
        }
        right={
          <ChatPane
            state={state}
            pendingTurn={lesson.pendingTurn}
            submitting={lesson.submitting}
            completing={lesson.completing}
            startingTest={lesson.startingTest}
            actionError={lesson.actionError}
            onRetryAction={lesson.retryAction}
            onDismissError={lesson.clearActionError}
            onOpenConcept={setOpenConceptId}
            onAnswerCheck={(answer, choice) => void lesson.answerCheck(answer, choice)}
            onStartTest={() => void lesson.startTest()}
            onComplete={() => void lesson.complete()}
            hasVisual={hasVisual}
            practiceSkipped={practiceSkipped}
            onSkipPractice={() => {
              setPracticeSkipped(true);
              void lesson.skipOptionalPractice();
            }}
          />
        }
        footer={
          <LessonActions
            state={state}
            submitting={lesson.submitting}
            disabled={lesson.completing || lesson.startingTest}
            onConfused={() => void lesson.confused()}
            onContinue={() => void lesson.continueLesson()}
            onJumpRung={v2 ? (rung) => void lesson.jumpToRung(rung) : undefined}
            onSend={lesson.sendMessage}
            onStartTest={() => void lesson.startTest()}
            onComplete={() => void lesson.complete()}
            startingTest={lesson.startingTest}
            completing={lesson.completing}
          />
        }
      />
    );
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[var(--paper)]">
      <StudioHeader
        courseTitle={course?.title ?? null}
        lessonTitle={title}
        syllabusOpen={syllabusOpen}
        onToggleSyllabus={() => setSyllabusOpen((open) => !open)}
        completedSteps={completedSteps}
        totalSteps={totalSteps}
        completed={state?.session_completed ?? false}
        stepPopover={stepPopoverProps}
        returnTo={lessonHref(sessionId)}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col overflow-hidden focus:outline-none"
      >
        {lesson.phase !== "locked" && title ? (
          <h1 data-course-content="" className="sr-only">
            {title}
          </h1>
        ) : null}
        {body}
      </main>

      <SyllabusDrawer
        open={syllabusOpen}
        activeSessionId={sessionId}
        activeTrackId={state?.session.track_id ?? course?.trackId ?? null}
        activeLessonState={state}
        visitedBeatIds={visited}
        busy={busy}
        onSelectStep={(beatId) => void lesson.jumpTo(beatId)}
        onSelectRung={v2 ? (rung) => void lesson.jumpToRung(rung) : undefined}
        onStartTest={() => void lesson.startTest()}
        onClose={() => setSyllabusOpen(false)}
      />

      <SourcesSheet
        open={sourcesOpen}
        sources={citedSources}
        onClose={() => setSourcesOpen(false)}
      />

      <ConceptSheet
        conceptId={openConceptId}
        onClose={() => setOpenConceptId(null)}
        onSelectConcept={setOpenConceptId}
      />
    </div>
  );
}
