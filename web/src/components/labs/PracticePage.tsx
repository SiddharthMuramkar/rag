"use client";

// One practice about one real company: three steps that work like a lesson's, then a decision.

import "@/components/look/look.css";
import "@/components/player/player.css";
import "./labs.css";
import { AskBar } from "@/components/player/AskBar";
import { ClipFrame } from "@/components/player/Clip";
import { NotOpenYet } from "@/components/player/NotOpenYet";
import { Question } from "@/components/player/Question";
import { Room } from "@/components/player/Room";
import { RoomHeader } from "@/components/player/RoomHeader";
import { Thread } from "@/components/player/Thread";
import { useRoomPage } from "@/components/player/useRoomPage";
import { Words } from "@/components/player/Words";
import type { NextLesson } from "@/components/player/WrapUp";
import { SceneView } from "@/components/scene/SceneView";
import { LABS } from "@/copy/labs";
import { PLAYER } from "@/copy/player";
import type { Practice } from "@/generated/labs";
import { labHref } from "@/lib/curriculum/practiceLabs";
import type { Place } from "@/lib/lessonMemory";
import { useUnhurried } from "@/lib/useUnhurried";
import { Deciding } from "./Deciding";
import { usePractice } from "./usePractice";

export function PracticePage({ practice, next }: { practice: Practice; next: NextLesson | null }) {
  const room = usePractice(practice);
  const { place, locked } = room;
  const page = useRoomPage(place);
  const unhurried = useUnhurried(place);
  const { clip } = page;
  const { steps, decision, company, year, lab_id: labId, ticker } = practice;
  const deciding = place === 4;
  const step = steps[Math.min(place, 3) - 1];
  const key = String(step.step) as "1" | "2" | "3";
  const answer = room.answers[key];

  const go = (to: Place) => {
    page.forgetClip();
    room.go(to);
  };

  const pages = [...steps.map((s) => s.title), decision.title].map((title, i) => {
    const n = (i + 1) as Place;
    return { place: n, label: LABS.goTo(n, title), done: n < 4 && (room.furthest > n || deciding) };
  });
  const header = (
    <RoomHeader back={{ href: labHref(labId), text: LABS.back, label: LABS.backLabel }} title={<>{company}<span className="practice-year">, {year}</span></>} pagesLabel={LABS.steps} pages={locked ? [] : pages} at={place} onGo={go} returnTo={labHref(labId, ticker)} />
  );
  if (locked) {
    return (
      <div className="pl pl-room">
        {header}
        <main id="main-content" tabIndex={-1} className="outline-none"><NotOpenYet why={locked} title={LABS.lockedTitle} onOpened={room.unlockRetry} /></main>
      </div>
    );
  }

  const onNext = (actions: Element) => unhurried(() => { if (answer || !page.goFurtherDown(actions)) go((place + 1) as Place); });
  return (
    <Room
      name={deciding ? "decide" : place}
      page={page}
      header={header}
      eyebrow={LABS.step(place, year)}
      title={deciding ? decision.title : step.title}
      story={deciding ? <p className="pl-text">{decision.intro}</p> : <div className="pl-text"><Words paragraphs={step.opening} part="start" /></div>}
      pictureLabel={clip ? PLAYER.clip : PLAYER.picture}
      pictureKey={place}
      picture={clip ? <ClipFrame clip={clip} onClose={page.closeClip} />
        : deciding ? <SceneView scene={decision.recap} />
          : <SceneView scene={step.scene} positions={room.positions[key] ?? {}} onPositions={room.setPositions} movedNote={room.moved === step.step ? PLAYER.moved : null} />}
      wordsLabel={LABS.kind}
      actions={deciding ? null : <AskBar room={room.asking} step={step.step} ready={answer?.correct ?? false} onNext={onNext} />}
    >
      {deciding ? <Deciding practice={practice} room={room} next={next} onClip={page.openClip} onSay={page.say} /> : (
        <>
          {step.opening.length > 1 ? <div className="pl-text"><Words paragraphs={step.opening} part="end" /></div> : null}
          <Question question={step.question} answer={answer} onAnswer={room.answer} onSay={page.say} />
          <Thread room={room.asking} step={step.step} own={null} onClip={page.openClip} onLook={page.seePicture} onSay={page.say} />
        </>
      )}
    </Room>
  );
}
