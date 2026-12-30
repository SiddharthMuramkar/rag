"use client";

// One practice about one real company: three steps that work like a lesson's, then a decision.

import "@/components/look/look.css";
import "@/components/player/player.css";
import "./labs.css";
import { useMemo } from "react";
import { AskBar } from "@/components/player/AskBar";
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
import { collectCitedSources } from "@/lib/citations";
import type { Place } from "@/lib/lessonMemory";
import { useUnhurried } from "@/lib/useUnhurried";
import { Deciding } from "./Deciding";
import { usePractice } from "./usePractice";

export function PracticePage({ practice, next }: { practice: Practice; next: NextLesson | null }) {
  const room = usePractice(practice);
  const { place, locked } = room;
  const page = useRoomPage(place);
  const unhurried = useUnhurried(place);
  const { steps, decision, company, year, lab_id: labId, ticker } = practice;
  const deciding = place === 4;
  const decided = room.calls.length === decision.questions.length;
  const step = steps[Math.min(place, 3) - 1];
  const key = String(step.step) as "1" | "2" | "3";
  const answer = room.answers[key];

  const citedSources = useMemo(
    () => collectCitedSources([...room.asking.turns, ...room.talk.turns]),
    [room.asking.turns, room.talk.turns],
  );

  const go = (to: Place) => {
    room.go(to);
  };

  const pages = [...steps.map((s) => s.title), decision.title].map((title, i) => {
    const n = (i + 1) as Place;
    return {
      place: n,
      title,
      label: LABS.goTo(n, title),
      done: n < 4 ? room.furthest > n || deciding : decided,
    };
  });

  const headerTitle = (
    <span className="inline-flex max-w-full items-center gap-1.5 align-middle">
      <span className="truncate">{company}</span>
      <span className="sr-only">, </span>
      <span aria-hidden="true" className="practice-year shrink-0 font-normal text-[var(--muted)]">
        ·
      </span>
      <span
        data-testid="practice-header-year"
        className="practice-year inline-flex shrink-0 items-center text-[12.5px] font-normal leading-[1.2] text-[var(--ink-2)]"
      >
        {year}
      </span>
    </span>
  );

  const header = (
    <RoomHeader
      back={{ href: labHref(labId), text: LABS.back, label: LABS.backLabel }}
      title={headerTitle}
      pagesLabel={LABS.steps}
      pages={locked ? [] : pages}
      at={place}
      onGo={go}
      returnTo={labHref(labId, ticker)}
    />
  );

  if (locked) {
    return (
      <div className="pl pl-room min-h-dvh">
        {header}
        <main id="main-content" tabIndex={-1} className="outline-none">
          <NotOpenYet why={locked} title={LABS.lockedTitle} onOpened={room.unlockRetry} />
        </main>
      </div>
    );
  }

  const framing = (
    <div className="mt-3 min-[900px]:hidden" data-testid="practice-framing">
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-testid="practice-year-badge"
          data-course-content=""
          className="fin-pill-glass inline-flex items-center gap-1.5 px-2.5 py-1 text-[12.5px] font-medium leading-[1.2] text-[var(--ink-2)]"
        >
          <span className="font-mono text-[11.5px] font-semibold tracking-[0.02em] text-[var(--blue-deep)]">
            {ticker}
          </span>
          <span className="text-[var(--muted)]" aria-hidden="true">·</span>
          <span>{year}</span>
        </span>
      </div>
    </div>
  );

  const onNext = (actions: Element) => unhurried(() => { if (answer || !page.goFurtherDown(actions)) go((place + 1) as Place); });
  return (
    <Room
      name={deciding ? "decide" : place}
      page={page}
      header={header}
      eyebrow={LABS.step(place, year)}
      title={deciding ? decision.title : step.title}
      story={
        <>
          {framing}
          {deciding ? (
            <p className="pl-text" data-course-content="">{decision.intro}</p>
          ) : (
            <div className="pl-text" data-course-content=""><Words paragraphs={step.opening} part="start" /></div>
          )}
        </>
      }
      pictureLabel={PLAYER.picture}
      pictureKey={place}
      picture={
        deciding ? (
          <SceneView scene={decision.recap} />
        ) : (
          <SceneView scene={step.scene} positions={room.positions[key] ?? {}} onPositions={room.setPositions} movedNote={room.moved === step.step ? PLAYER.moved : null} />
        )
      }
      wordsLabel={LABS.kind}
      actions={deciding ? null : <AskBar room={room.asking} step={step.step} ready={answer?.correct ?? false} onNext={onNext} />}
      sources={citedSources}
    >
      {deciding ? <Deciding practice={practice} room={room} next={next} onOpenSources={page.openSources} onSay={page.say} /> : (
        <>
          {step.opening.length > 1 ? <div className="pl-text" data-course-content=""><Words paragraphs={step.opening} part="end" /></div> : null}
          <Question question={step.question} answer={answer} onAnswer={room.answer} onSay={page.say} />
          <Thread room={room.asking} step={step.step} onOpenSources={page.openSources} onLook={page.seePicture} onSay={page.say} />
        </>
      )}
    </Room>
  );
}
