"use client";

// The last page of a practice. They decide, hear what speaks for and against it, and say what would change their mind.

import { ArrowRight, ArrowUp, Check, ExternalLink, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Thread } from "@/components/player/Thread";
import { bringIntoView } from "@/components/player/useRoomPage";
import type { NextLesson } from "@/components/player/WrapUp";
import { Rich } from "@/components/scene/kit";
import { LABS } from "@/copy/labs";
import type { Practice } from "@/generated/labs";
import type { StepClip } from "@/generated/lesson-steps";
import { lessonHref } from "@/lib/links";
import { labHref } from "@/lib/curriculum/practiceLabs";
import { spokenText } from "@/lib/spokenText";
import type { PracticeRoom } from "./usePractice";

const words = (text: string): string => text.replace(/\s+/g, " ").trim();

interface Option { value: string; text: string; reply: string }

/** Something to choose where nothing is right or wrong. The reply opens under the choice, and it can be changed. */
function Choose({ prompt, options, picked, onPick, onSay }: { prompt: string; options: readonly Option[]; picked: string | undefined; onPick: (value: string) => void; onSay: (words: string) => void }) {
  const box = useRef<HTMLElement>(null);
  const before = useRef(picked);
  useEffect(() => {
    // A reply that opens below the fold is a reply nobody reads. Saved ones are there from the start and move nothing.
    if (before.current !== picked && box.current?.contains(document.activeElement)) bringIntoView(box.current, "nearest");
    before.current = picked;
  }, [picked]);
  return (
    <section ref={box} className="pl-q" aria-label={prompt}>
      <h3>{prompt}</h3>
      <div className="pl-choices">
        {options.map(({ value, text, reply }) => (
          <button key={value} type="button" className="pl-choice" data-state={picked === value ? "mine" : "open"} aria-pressed={picked === value} onClick={() => { onPick(value); onSay(spokenText(reply)); }}>
            <b>{text}</b>
            {picked === value ? <span className="pl-reply" style={{ display: "block" }}><Rich text={reply} /></span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}

/** What would change their mind, in their own words, and the talk with the tutor about it. */
function OwnWords({ room, before, onClip, onSay }: { room: PracticeRoom; before: string | null; onClip: (clip: StepClip) => void; onSay: (words: string) => void }) {
  const [text, setText] = useState("");
  const busy = room.talk.asking !== null;
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || busy) return;
    setText("");
    void room.say(text.trim());
  };
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e as unknown as FormEvent);
  };
  const talking = room.talk.turns.length > 0;
  return (
    <div className="own-words">
      {before ? <p className="pl-mine">{before}</p> : null}
      <Thread room={room.talk} step={3} own={null} onClip={onClip} onSay={onSay} />
      <form className="pl-ask" onSubmit={send}>
        <textarea rows={1} value={text} maxLength={500} placeholder={talking ? LABS.askMore : LABS.ownWords} aria-label={talking ? LABS.askMore : LABS.ownWordsLabel} onChange={(e) => setText(e.target.value)} onKeyDown={onEnter} />
        <button type="submit" className="pl-send" aria-label={LABS.send} aria-disabled={!text.trim() || busy}><ArrowUp size={19} strokeWidth={2.4} aria-hidden="true" /></button>
      </form>
    </div>
  );
}

export interface DecidingProps {
  practice: Practice;
  room: PracticeRoom;
  next: NextLesson | null;
  onClip: (clip: StepClip) => void;
  onSay: (words: string) => void;
}

export function Deciding({ practice, room, next, onClip, onSay }: DecidingProps) {
  const { company, can_do: canDo, decision: { questions, ideas } } = practice;
  const { calls, changeMind, talk } = room;
  const decided = calls.length === questions.length;
  const ownWords = changeMind !== "" && !ideas.some((idea) => idea.text === changeMind);
  // Once the tutor has it, what they wrote is part of the conversation. Older decisions never had one.
  const shown = [...talk.turns, talk.asking, talk.trouble].some((t) => t && words(t.question) === words(changeMind));
  return (
    <>
      {questions.slice(0, calls.length + 1).map((q, i) => (
        <Choose key={q.prompt} prompt={q.prompt} options={q.calls} picked={calls[i]} onPick={(value) => room.decide(i, value)} onSay={onSay} />
      ))}
      {decided ? (
        <>
          <Choose prompt={LABS.mind} options={ideas.map((idea) => ({ value: idea.text, ...idea }))} picked={ownWords ? undefined : changeMind} onPick={room.setMind} onSay={onSay} />
          <OwnWords room={room} before={ownWords && !shown ? changeMind : null} onClip={onClip} onSay={onSay} />
          <section className="decide-end">
            <ul className="pl-wins"><li><span aria-hidden="true"><Check size={17} strokeWidth={2.6} /></span>{canDo}</li></ul>
          </section>
        </>
      ) : null}
      <div className="pl-ends">
        {next ? <Link className="pl-go" data-ready={decided} href={lessonHref(next.id)}>{LABS.nextLesson}<ArrowRight size={18} aria-hidden="true" /></Link> : null}
        <Link className="pl-go" href={labHref(practice.lab_id)}>{LABS.another}</Link>
      </div>
      {decided ? (
        <section className="decide-report" aria-label={LABS.report(company)}>
          <a href={practice.report_url} target="_blank" rel="noreferrer">{LABS.report(company)}<ExternalLink size={15} aria-hidden="true" /></a>
          <details>
            <summary>{LABS.findIt}<Plus size={18} aria-hidden="true" /></summary>
            <p>{LABS.findHow}</p>
            <dl>{practice.find_it.map(({ says, means }) => <div key={says}><dt data-course-content="">{says}</dt><dd>{means}</dd></div>)}</dl>
          </details>
        </section>
      ) : null}
      {room.unsaved ? <p className="pl-unsaved" role="status">{LABS.notSaved}</p> : null}
    </>
  );
}
