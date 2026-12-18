"use client";

// One lesson, two panes: the conversation on the left and the picture on the
// right (stacked below lg). One quiet header carries the lesson title and the
// "Step n of m" pill. Locked lessons, loading and load errors are handled here.

import { useMemo, useState, type ReactNode } from "react";
import { AppHeader } from "@/components/chrome/AppHeader";
import type { LessonState } from "@/generated/api";
import { LESSON_PAGE } from "@/copy/lesson";
import { ChatPane } from "./ChatPane";
import { ConceptSheet } from "./ConceptSheet";
import { LessonActions } from "./LessonActions";
import { LockedLesson } from "./LockedLesson";
import { ResizableSplitPane } from "./ResizableSplitPane";
import { StepPopover } from "./StepPopover";
import { VisualPane } from "./VisualPane";
import { outlineLessonTitle } from "./lessonOutline";
import { useLessonSession } from "./useLessonSession";

export interface LessonShellProps {
  sessionId: string;
  /** Optional ?beat= deep link: the lesson jumps there once after it starts. */
  initialBeatId: string | null;
}

/** Steps the learner has already reached: any step with a turn, every done step, and the current one. */
export function visitedStepIds(state: LessonState): string[] {
  const visited = new Set<string>(state.progress.completed_beat_ids);
  for (const entry of state.turns) visited.add(entry.beat_id);
  if (state.progress.current_beat_id) visited.add(state.progress.current_beat_id);
  return [...visited];
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 items-center justify-center px-4 py-16">{children}</div>;
}

export function LessonShell({ sessionId, initialBeatId }: LessonShellProps) {
  const lesson = useLessonSession(sessionId, initialBeatId);
  const [openConceptId, setOpenConceptId] = useState<string | null>(null);
  const { state } = lesson;

  const title = state?.session.title ?? outlineLessonTitle(sessionId) ?? "";
  const visited = useMemo(() => (state ? visitedStepIds(state) : []), [state]);
  const busy = lesson.submitting || lesson.completing || lesson.startingTest;

  const stepSlot =
    state && state.lesson.beats.length > 0 ? (
      <StepPopover
        beats={state.lesson.beats}
        currentBeatId={state.progress.current_beat_id}
        completedBeatIds={state.progress.completed_beat_ids}
        visitedBeatIds={visited}
        busy={busy}
        onJump={(beatId) => void lesson.jumpTo(beatId)}
      />
    ) : null;

  let body: ReactNode;
  if (lesson.phase === "locked") {
    body = <LockedLesson sessionId={sessionId} />;
  } else if (lesson.phase === "error") {
    body = (
      <Centered>
        <div
          role="alert"
          className="max-w-[440px] space-y-4 rounded-[20px] border border-[var(--line)] bg-[var(--pane)] p-6 text-center shadow-[var(--shadow-sm)]"
        >
          <p className="text-[16px] leading-[1.6] text-[var(--ink)]">{lesson.loadError ?? LESSON_PAGE.loadError}</p>
          <button
            type="button"
            onClick={lesson.retry}
            className="lg-btn-primary min-h-[44px] rounded-full px-5 text-[15px] font-semibold"
          >
            {LESSON_PAGE.tryAgain}
          </button>
        </div>
      </Centered>
    );
  } else if (lesson.phase === "loading" || !state) {
    body = (
      <Centered>
        <p role="status" className="text-[15px] text-[var(--muted)]">
          {LESSON_PAGE.opening}
        </p>
      </Centered>
    );
  } else {
    body = (
      <ResizableSplitPane
        left={
          <ChatPane
            state={state}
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
          />
        }
        right={
          <VisualPane
            state={state}
            onEventRecorded={lesson.recordWidgetEvent}
          />
        }
        footer={
          <LessonActions
            state={state}
            submitting={lesson.submitting}
            disabled={lesson.completing || lesson.startingTest}
            onConfused={() => void lesson.confused()}
            onContinue={() => void lesson.continueLesson()}
            onSend={lesson.sendMessage}
          />
        }
      />
    );
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-[var(--paper)]">
      <AppHeader variant="lesson" lessonTitle={title} stepSlot={stepSlot} backHref="/learn" />
      <main id="main-content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col focus:outline-none">
        {lesson.phase !== "locked" && title ? (
          <h1 data-course-content className="sr-only">
            {title}
          </h1>
        ) : null}
        {body}
      </main>
      <ConceptSheet
        conceptId={openConceptId}
        onClose={() => setOpenConceptId(null)}
        onSelectConcept={setOpenConceptId}
      />
    </div>
  );
}
