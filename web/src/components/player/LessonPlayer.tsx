"use client";

// One lesson: three steps, each with one idea, one widget, an optional earned formula card, and one question.

import "@/components/look/look.css";
import "./player.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import type { StageLayer } from "@/components/lesson/VisualStageBar";
import { SceneView } from "@/components/scene/SceneView";
import { loadView } from "@/components/scene/views";
import { PLAYER } from "@/copy/player";
import type { ClassroomTurn } from "@/generated/classroom";
import type { Scene, StepLesson, StepNumber } from "@/generated/lesson-steps";
import { collectCitedSources } from "@/lib/citations";
import type { Key } from "@/lib/lessonMemory";
import { lessonHref, LESSONS_HREF, lessonSlug } from "@/lib/links";
import { readScene, taskDone, type Positions } from "@/lib/scene/state";
import { useUnhurried } from "@/lib/useUnhurried";
import { AskBar } from "./AskBar";
import { FormulaCard } from "./FormulaCard";
import type { NotOpenYetProps } from "./NotOpenYet";
import { Question } from "./Question";
import { Room } from "./Room";
import { RoomHeader } from "./RoomHeader";
import { Thread } from "./Thread";
import { useClassroom, type Classroom, type Place } from "./useClassroom";
import { useRoomPage } from "./useRoomPage";
import {
  canonicalSavedPositions,
  useSaveWidget,
  type SaveWidgetTarget,
} from "./useSaveWidget";
import { Words } from "./Words";
import { WrapUp, type NextLesson, type PracticeOffer } from "./WrapUp";

export interface LessonPlayerProps {
  lesson: StepLesson;
  title: string;
  next: NextLesson | null;
  practice?: PracticeOffer | null;
  /** Plain course title looked up on the server (never import COURSE_CATALOG here). */
  courseTitle?: string | null;
  /** Optional course track id looked up on the server for the lazily loaded syllabus drawer. */
  trackId?: string | null;
}

/** ?step=2 opens that step, for links back from a short test. */
function stepFromUrl(): StepNumber | null {
  if (typeof window === "undefined") return null;
  const n = Number(new URLSearchParams(window.location.search).get("step"));
  return n === 1 || n === 2 || n === 3 ? n : null;
}

function hasNonDefaultPositions(scene: Scene, raw: Positions | undefined): boolean {
  if (!raw || Object.keys(raw).length === 0) return false;
  const current = canonicalSavedPositions(scene, raw);
  const defaults = canonicalSavedPositions(scene, {});
  return Object.keys(defaults).some((id) => current[id] !== defaults[id]);
}

function LessonHeader({
  lesson,
  title,
  courseTitle,
  trackId,
  room,
  onGo,
}: {
  lesson: StepLesson;
  title: string;
  courseTitle?: string | null;
  trackId?: string | null;
  room: Classroom;
  onGo: (to: Place) => void;
}) {
  const pages = lesson.steps.map((s) => ({
    place: s.step,
    title: s.title,
    label: PLAYER.goToStep(s.step, s.title),
    done: room.furthest > s.step || room.place === 4,
  }));
  return (
    <RoomHeader
      back={{ href: LESSONS_HREF, text: PLAYER.back, label: PLAYER.backLabel }}
      title={title}
      courseTitle={courseTitle}
      sessionId={lesson.session_id}
      trackId={trackId}
      furthest={room.furthest}
      completed={room.finished}
      pagesLabel={PLAYER.steps}
      pages={room.locked ? [] : pages}
      at={room.place}
      onGo={onGo}
      onJumpWrapUp={room.locked ? undefined : () => onGo(4)}
      returnTo={lessonHref(lesson.session_id)}
    />
  );
}

export function LessonPlayer({
  lesson,
  title,
  next,
  practice,
  courseTitle = null,
  trackId = null,
}: LessonPlayerProps) {
  const [startAt, setStartAt] = useState(stepFromUrl);
  const [stageLayer, setStageLayer] = useState<StageLayer>("lesson");
  const [selectedBreakdownByStep, setSelectedBreakdownByStep] = useState<
    Partial<Record<Key, string>>
  >({});
  const [seenBreakdownIds, setSeenBreakdownIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [interactedSteps, setInteractedSteps] = useState<Partial<Record<Key, boolean>>>({});
  const [LoadedNotOpenYet, setLoadedNotOpenYet] = useState<ComponentType<NotOpenYetProps> | null>(
    null,
  );

  const breakdownAskRef = useRef<() => { turnId: string; positions: Positions } | null>(
    () => null,
  );
  const onTutorReplyRef = useRef<(turn: ClassroomTurn) => void>(() => undefined);

  const classroomOptions = useMemo(
    () => ({
      activeBreakdown: () => breakdownAskRef.current(),
      onTutorReply: (turn: ClassroomTurn) => onTutorReplyRef.current(turn),
    }),
    [],
  );

  const room = useClassroom(lesson, startAt, classroomOptions);
  const { place } = room;
  const page = useRoomPage(place);
  const unhurried = useUnhurried(place);
  const atEnd = place === 4;
  const step = lesson.steps[Math.min(place, 3) - 1];
  const key = String(step.step) as Key;
  const answer = room.answers[key];
  const lessonPositions = useMemo(
    () => room.positions[key] ?? {},
    [room.positions, key],
  );

  const citedSources = useMemo(() => collectCitedSources(room.turns), [room.turns]);

  const stepBreakdowns = useMemo(
    () => room.turns.filter((t) => t.step === step.step && t.answer.breakdown != null),
    [room.turns, step.step],
  );

  const selectedTurnId = selectedBreakdownByStep[key];
  const activeBreakdownIdx = useMemo(() => {
    if (stepBreakdowns.length === 0) return -1;
    if (selectedTurnId) {
      const idx = stepBreakdowns.findIndex((t) => t.turn_id === selectedTurnId);
      if (idx >= 0) return idx;
    }
    return stepBreakdowns.length - 1;
  }, [selectedTurnId, stepBreakdowns]);

  const activeBreakdownTurn =
    activeBreakdownIdx >= 0 ? stepBreakdowns[activeBreakdownIdx] : null;
  const effectiveLayer: StageLayer =
    stageLayer === "breakdown" && activeBreakdownTurn ? "breakdown" : "lesson";

  const prevPlaceRef = useRef(place);
  useEffect(() => {
    if (prevPlaceRef.current === place) return;
    prevPlaceRef.current = place;
    setStageLayer("lesson");
  }, [place]);

  useEffect(() => {
    breakdownAskRef.current = () => {
      if (effectiveLayer !== "breakdown" || !activeBreakdownTurn) return null;
      return {
        turnId: activeBreakdownTurn.turn_id,
        positions: room.breakdownPositions[activeBreakdownTurn.turn_id] ?? {},
      };
    };
    onTutorReplyRef.current = (turn: ClassroomTurn) => {
      if (!turn.answer.breakdown) return;
      const turnKey = String(turn.step) as Key;
      setSelectedBreakdownByStep((prev) => ({ ...prev, [turnKey]: turn.turn_id }));
      if (turn.step === step.step) {
        setStageLayer("breakdown");
        setSeenBreakdownIds((prev) => {
          if (prev.has(turn.turn_id)) return prev;
          const nextSet = new Set(prev);
          nextSet.add(turn.turn_id);
          return nextSet;
        });
      }
    };
  }, [effectiveLayer, activeBreakdownTurn, room.breakdownPositions, step.step]);

  const hasUnseenBreakdown =
    effectiveLayer === "lesson" &&
    stepBreakdowns.some((t) => !seenBreakdownIds.has(t.turn_id));

  const stepTaskDone = useMemo(() => {
    try {
      const reader = readScene(step.scene, lessonPositions);
      return taskDone(step.scene, reader);
    } catch {
      return false;
    }
  }, [step.scene, lessonPositions]);

  const hasMoved = useMemo(
    () => hasNonDefaultPositions(step.scene, room.positions[key]),
    [step.scene, room.positions, key],
  );

  const hasZeroControls = (step.scene.controls ?? []).length === 0;

  // Progressive Save: immediately visible on Breakdown; hidden on untouched Lesson Widgets
  // until interaction, task completion, step answer, or hover/focus on a 0-control widget;
  // omitted on Step 4 lesson layer.
  const saveVisible =
    effectiveLayer === "breakdown"
      ? true
      : atEnd
        ? false
        : Boolean(interactedSteps[key] || hasMoved || stepTaskDone || answer);

  const saveTarget = useMemo<SaveWidgetTarget | null>(() => {
    if (effectiveLayer === "breakdown" && activeBreakdownTurn?.answer.breakdown) {
      return {
        sourceKind: "breakdown_widget",
        lessonId: lesson.session_id,
        stepIndex: activeBreakdownTurn.step,
        turnId: activeBreakdownTurn.turn_id,
        scene: activeBreakdownTurn.answer.breakdown,
        positions: room.breakdownPositions[activeBreakdownTurn.turn_id] ?? {},
      };
    }
    if (atEnd) return null;
    return {
      sourceKind: "lesson_widget",
      lessonId: lesson.session_id,
      stepIndex: step.step,
      turnId: null,
      scene: step.scene,
      positions: lessonPositions,
    };
  }, [
    effectiveLayer,
    activeBreakdownTurn,
    lesson.session_id,
    room.breakdownPositions,
    atEnd,
    step.step,
    step.scene,
    lessonPositions,
  ]);

  const saveController = useSaveWidget(saveTarget, {
    resetKey: place,
    escapeDisabled: page.sourcesOpen,
  });

  const go = useCallback(
    (to: Place) => {
      room.go(to);
    },
    [room],
  );

  const handleLessonPositions = useCallback(
    (positions: Positions) => {
      setInteractedSteps((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
      room.setPositions(positions);
    },
    [key, room],
  );

  const handleStageInteract = useCallback(() => {
    if (!hasZeroControls || effectiveLayer !== "lesson" || atEnd) return;
    setInteractedSteps((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, [hasZeroControls, effectiveLayer, atEnd, key]);

  const handleSelectLayer = useCallback(
    (nextLayer: StageLayer) => {
      setStageLayer(nextLayer);
      if (nextLayer === "breakdown" && activeBreakdownTurn) {
        const turnId = activeBreakdownTurn.turn_id;
        setSeenBreakdownIds((prev) => {
          if (prev.has(turnId)) return prev;
          const nextSet = new Set(prev);
          nextSet.add(turnId);
          return nextSet;
        });
      }
    },
    [activeBreakdownTurn],
  );

  const handleStepBreakdown = useCallback(
    (delta: -1 | 1) => {
      if (stepBreakdowns.length < 2) return;
      const nextIndex = Math.min(
        Math.max(activeBreakdownIdx + delta, 0),
        stepBreakdowns.length - 1,
      );
      const nextTurn = stepBreakdowns[nextIndex];
      if (!nextTurn) return;
      setSelectedBreakdownByStep((prev) => ({ ...prev, [key]: nextTurn.turn_id }));
      setSeenBreakdownIds((prev) => {
        if (prev.has(nextTurn.turn_id)) return prev;
        const nextSet = new Set(prev);
        nextSet.add(nextTurn.turn_id);
        return nextSet;
      });
    },
    [activeBreakdownIdx, key, stepBreakdowns],
  );

  const handleOpenBreakdown = useCallback(
    (turnId: string) => {
      setSelectedBreakdownByStep((prev) => ({ ...prev, [key]: turnId }));
      setStageLayer("breakdown");
      setSeenBreakdownIds((prev) => {
        if (prev.has(turnId)) return prev;
        const nextSet = new Set(prev);
        nextSet.add(turnId);
        return nextSet;
      });
      page.seePicture();
    },
    [key, page],
  );

  const handleReturnToLesson = useCallback(() => {
    setStageLayer("lesson");
  }, []);

  // Load NotOpenYet only if this lesson is actually locked (403 from classroom API).
  useEffect(() => {
    if (!room.locked || LoadedNotOpenYet) return;
    let alive = true;
    void import("./NotOpenYet")
      .then((mod) => {
        if (alive) setLoadedNotOpenYet(() => mod.NotOpenYet);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [room.locked, LoadedNotOpenYet]);

  // Preload the step drawings so they appear immediately and still work offline.
  useEffect(
    () => lesson.steps.forEach((s) => void loadView(s.scene.view.kind).catch(() => undefined)),
    [lesson],
  );

  useEffect(() => {
    const asked = stepFromUrl();
    if (asked === null) return;
    window.history.replaceState(null, "", window.location.pathname);
    window.scrollTo({ top: 0, behavior: "instant" });
    go(asked);
  }, [go]);

  useEffect(() => {
    if (startAt === null) return;
    return () => setStartAt(null);
  }, [startAt]);

  const header = (
    <LessonHeader
      lesson={lesson}
      title={title}
      courseTitle={courseTitle}
      trackId={trackId}
      room={room}
      onGo={go}
    />
  );

  if (room.locked) {
    return (
      <div className="pl pl-room flex min-h-dvh flex-col bg-[var(--paper)]!">
        {header}
        <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
          {LoadedNotOpenYet ? (
            <LoadedNotOpenYet why={room.locked} onOpened={room.unlockRetry} />
          ) : null}
        </main>
      </div>
    );
  }

  const here = { slug: lessonSlug(lesson.session_id), step: step.step };
  const onNext = (actions: Element) =>
    unhurried(() => {
      if (answer || !page.goFurtherDown(actions)) go((place + 1) as Place);
    });

  const activeBreakdownScene =
    effectiveLayer === "breakdown" ? (activeBreakdownTurn?.answer.breakdown ?? null) : null;
  const pictureKey =
    activeBreakdownScene && activeBreakdownTurn
      ? `breakdown-${activeBreakdownTurn.turn_id}`
      : `lesson-${step.step}`;
  const boundaryResetKey =
    activeBreakdownScene && activeBreakdownTurn
      ? `breakdown-${place}-${activeBreakdownTurn.turn_id}`
      : `lesson-${place}-${step.step}`;

  return (
    <Room
      name={place}
      page={page}
      header={header}
      eyebrow={atEnd ? undefined : PLAYER.step(step.step)}
      title={atEnd ? PLAYER.wrapTitle : step.title}
      story={
        atEnd ? (
          <p className="pl-text">{PLAYER.wrapIntro}</p>
        ) : (
          <div className="pl-text">
            <Words paragraphs={step.opening} part="start" here={here} />
          </div>
        )
      }
      pictureLabel={PLAYER.picture}
      pictureKey={pictureKey}
      picture={
        activeBreakdownScene && activeBreakdownTurn ? (
          <SceneView
            scene={activeBreakdownScene}
            positions={room.breakdownPositions[activeBreakdownTurn.turn_id] ?? {}}
            onPositions={(positions) =>
              room.setBreakdownPositions(activeBreakdownTurn.turn_id, positions)
            }
          />
        ) : (
          <SceneView
            scene={step.scene}
            positions={lessonPositions}
            onPositions={handleLessonPositions}
            movedNote={room.moved === step.step ? PLAYER.moved : null}
          />
        )
      }
      wordsLabel={PLAYER.words}
      actions={
        <AskBar
          room={room}
          step={step.step}
          ready={answer?.correct ?? false}
          onNext={atEnd ? null : onNext}
          allowBreakdown
        />
      }
      sources={citedSources}
      stageLayer={effectiveLayer}
      visualStage={{
        onSelectLayer: handleSelectLayer,
        breakdownCount: stepBreakdowns.length,
        breakdownIndex: activeBreakdownIdx + 1,
        onStepBreakdown: handleStepBreakdown,
        hasUnseenBreakdown,
        boundaryResetKey,
        onReturnToLesson: handleReturnToLesson,
        saveVisible,
        saveController,
        onStageInteract: handleStageInteract,
      }}
    >
      {atEnd ? (
        <>
          <WrapUp lesson={lesson} room={room} next={next} practice={practice} onSay={page.say} />
          <Thread
            room={room}
            step={step.step}
            onOpenSources={page.openSources}
            onOpenBreakdown={handleOpenBreakdown}
            onSay={page.say}
          />
        </>
      ) : (
        <>
          {step.opening.length > 1 ? (
            <div className="pl-text">
              <Words paragraphs={step.opening} part="end" here={here} />
            </div>
          ) : null}
          {step.formula ? (
            <FormulaCard
              key={step.formula.id}
              formula={step.formula}
              scene={step.scene}
              positions={lessonPositions}
              stageLayer={effectiveLayer}
              answered={Boolean(answer)}
              alreadyInVault={room.finished || room.furthest > step.step}
            />
          ) : null}
          <Question question={step.question} answer={answer} onAnswer={room.answer} onSay={page.say} />
          <Thread
            room={room}
            step={step.step}
            onOpenSources={page.openSources}
            onLook={page.seePicture}
            onOpenBreakdown={handleOpenBreakdown}
            onSay={page.say}
          />
        </>
      )}
    </Room>
  );
}
