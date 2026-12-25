"use client";

// One practice about one real company: three steps that work like a lesson's, then a decision.

import "@/components/look/look.css";
import "@/components/player/player.css";
import "./labs.css";
import { Check } from "lucide-react";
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
import { stepOf } from "@/copy/glass/strings";
import { LABS } from "@/copy/labs";
import { PLAYER } from "@/copy/player";
import type { Practice } from "@/generated/labs";
import { labHref } from "@/lib/curriculum/practiceLabs";
import type { Place } from "@/lib/lessonMemory";
import { useUnhurried } from "@/lib/useUnhurried";
import { Deciding } from "./Deciding";
import { usePractice } from "./usePractice";

const cx = (...parts: Array<string | false | null | undefined>): string => parts.filter(Boolean).join(" ");

export function PracticePage({ practice, next }: { practice: Practice; next: NextLesson | null }) {
  const room = usePractice(practice);
  const { place, locked } = room;
  const page = useRoomPage(place);
  const unhurried = useUnhurried(place);
  const { clip } = page;
  const { steps, decision, company, year, lab_id: labId, ticker } = practice;
  const deciding = place === 4;
  const decided = room.calls.length === decision.questions.length;
  const step = steps[Math.min(place, 3) - 1];
  const key = String(step.step) as "1" | "2" | "3";
  const answer = room.answers[key];

  const go = (to: Place) => {
    page.forgetClip();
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
    <span className="inline-flex max-w-full items-center gap-2 align-middle">
      <span className="truncate">{company}</span>
      <span className="sr-only">, </span>
      <span
        data-testid="practice-header-year"
        className="practice-year fin-pill-glass inline-flex shrink-0 items-center px-2.5 py-0.5 text-[11.5px] font-medium leading-[1.2] text-[var(--ink-2)]"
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
    <div className="mt-3 space-y-2.5" data-testid="practice-framing">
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
        <span className="fin-pill-glass inline-flex items-center gap-1.5 px-2.5 py-1 text-[12.5px] font-medium leading-[1.2] text-[var(--ink-2)]">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--blue)]" aria-hidden="true" />
          <span>{stepOf(place, 4)}</span>
        </span>
      </div>
      <div
        role="group"
        aria-label={LABS.kind}
        data-testid="practice-step-pills"
        className="lg-glass-segment grid grid-cols-4 gap-1 rounded-[16px] p-1"
      >
        {pages.map((p) => {
          const current = place === p.place;
          const shortLabel = p.place < 4 ? `Step ${p.place}` : "Decide";
          return (
            <button
              key={p.place}
              type="button"
              data-course-content=""
              aria-label={`${shortLabel}: ${p.title}`}
              aria-current={current ? "step" : undefined}
              data-done={p.done}
              data-active={current}
              onClick={() => go(p.place)}
              className={cx(
                "inline-flex min-h-[44px] min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-[12px] px-2 text-[13px] leading-none transition-[background,color,box-shadow,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)] motion-reduce:transition-none",
                current
                  ? "lg-glass-segment-active font-semibold text-[var(--ink)]"
                  : p.done
                    ? "border border-transparent font-medium text-[var(--ink)] hover:bg-[var(--glass-tile-bg)]"
                    : "border border-transparent font-medium text-[var(--muted)] hover:bg-[var(--glass-tile-bg)] hover:text-[var(--ink-2)]",
              )}
            >
              {p.done && !current ? (
                <span
                  aria-hidden="true"
                  className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                >
                  <Check size={10} strokeWidth={2.8} />
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className={cx(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    current ? "bg-[var(--blue)]" : "bg-[var(--line-strong)]",
                  )}
                />
              )}
              <span className="truncate">{shortLabel}</span>
            </button>
          );
        })}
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
          {step.opening.length > 1 ? <div className="pl-text" data-course-content=""><Words paragraphs={step.opening} part="end" /></div> : null}
          <Question question={step.question} answer={answer} onAnswer={room.answer} onSay={page.say} />
          <Thread room={room.asking} step={step.step} own={null} onClip={page.openClip} onLook={page.seePicture} onSay={page.say} />
        </>
      )}
    </Room>
  );
}
