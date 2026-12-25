"use client";

// One lesson: three steps, each with one idea, one picture and one question.

import "@/components/look/look.css";
import "./player.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SceneView } from "@/components/scene/SceneView";
import { loadView } from "@/components/scene/views";
import type { StepLesson, StepNumber } from "@/generated/lesson-steps";
import { PLAYER } from "@/copy/player";
import { lessonHref, LESSONS_HREF, lessonSlug } from "@/lib/links";
import { useUnhurried } from "@/lib/useUnhurried";
import { AskBar } from "./AskBar";
import { ClipButton, ClipFrame } from "./Clip";
import { NotOpenYet } from "./NotOpenYet";
import { Question } from "./Question";
import { Room } from "./Room";
import { RoomHeader } from "./RoomHeader";
import { Thread } from "./Thread";
import { useClassroom, type Classroom, type Place } from "./useClassroom";
import { useRoomPage } from "./useRoomPage";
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
  const room = useClassroom(lesson, startAt);
  const { place } = room;
  const page = useRoomPage(place);
  const unhurried = useUnhurried(place);
  const { clip, forgetClip } = page;
  const atEnd = place === 4;
  const step = lesson.steps[Math.min(place, 3) - 1];
  const key = String(step.step) as "1" | "2" | "3";
  const answer = room.answers[key];

  const citedSources = useMemo(
    () => room.turns.flatMap((turn) => turn.sources),
    [room.turns],
  );

  const go = useCallback((to: Place) => {
    forgetClip();
    room.go(to);
  }, [forgetClip, room]);

  // A link to ?step=2 also has to work on a lesson that's still open behind another page, where nothing starts afresh.
  // The step then leaves the address, so coming back later returns to where they were.
  // The other steps' drawings, so that they show at once and still work if the connection drops.
  useEffect(() => lesson.steps.forEach((s) => void loadView(s.scene.view.kind).catch(() => undefined)), [lesson]);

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
          <NotOpenYet why={room.locked} onOpened={room.unlockRetry} />
        </main>
      </div>
    );
  }

  const here = { slug: lessonSlug(lesson.session_id), step: step.step };
  const onNext = (actions: Element) => unhurried(() => { if (answer || !page.goFurtherDown(actions)) go((place + 1) as Place); });
  return (
    <Room
      name={place}
      page={page}
      header={header}
      eyebrow={atEnd ? undefined : PLAYER.step(step.step)}
      title={atEnd ? PLAYER.wrapTitle : step.title}
      story={atEnd ? <p className="pl-text">{PLAYER.wrapIntro}</p> : <div className="pl-text"><Words paragraphs={step.opening} part="start" here={here} /></div>}
      pictureLabel={clip ? PLAYER.clip : PLAYER.picture}
      pictureKey={step.step}
      picture={clip ? <ClipFrame clip={clip} onClose={page.closeClip} /> : <SceneView scene={step.scene} positions={room.positions[key] ?? {}} onPositions={room.setPositions} movedNote={room.moved === step.step ? PLAYER.moved : null} />}
      wordsLabel={PLAYER.words}
      actions={<AskBar room={room} step={step.step} ready={answer?.correct ?? false} onNext={atEnd ? null : onNext} />}
      sources={citedSources}
    >
      {atEnd ? (
        <>
          <WrapUp lesson={lesson} room={room} next={next} practice={practice} onClip={page.openClip} onSay={page.say} />
          <Thread room={room} step={step.step} own={null} onClip={page.openClip} onSay={page.say} />
        </>
      ) : (
        <>
          {step.opening.length > 1 ? <div className="pl-text"><Words paragraphs={step.opening} part="end" here={here} /></div> : null}
          {step.clip ? <ClipButton clip={step.clip} onOpen={() => page.openClip(step.clip!)} /> : null}
          <Question question={step.question} answer={answer} onAnswer={room.answer} onSay={page.say} />
          <Thread room={room} step={step.step} own={step.clip} onClip={page.openClip} onLook={page.seePicture} onSay={page.say} />
        </>
      )}
    </Room>
  );
}
