"use client";

// The conversation with the tutor about the step on screen.

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { ClassroomTurn, PictureRef } from "@/generated/classroom";
import type { StepClip, StepNumber } from "@/generated/lesson-steps";
import { SceneView } from "@/components/scene/SceneView";
import { PLAYER } from "@/copy/player";
import { lessonHref } from "@/lib/links";
import { spokenText } from "@/lib/spokenText";
import { ClipButton } from "./Clip";
import type { Conversation } from "./useAsking";
import { useOtherStep } from "./useOtherStep";
import { bringIntoView } from "./useRoomPage";
import { Words } from "./Words";

/** A live picture from another lesson, brought into the chat because it fits the question. */
function GuestPicture({ picture }: { picture: PictureRef }) {
  const other = useOtherStep(picture);
  if (!other) return null;
  return (
    <div className="pl-guest">
      <SceneView scene={other.step.scene} />
      <small style={{ display: "block", marginTop: 6 }}>
        {PLAYER.fromPicture} <Link href={lessonHref(picture.session_id)} style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>{other.course ? `${other.course}: ` : ""}{other.step.title}</Link>
      </small>
    </div>
  );
}

/** The step already offers its own clip; the same minute twice would only be clutter. */
const inside = (clip: StepClip, own: StepClip | null | undefined): boolean =>
  own != null && clip.video_id === own.video_id && clip.start >= own.start - 5 && clip.end <= own.end + 5;

interface ReplyProps {
  turn: ClassroomTurn;
  last: boolean;
  own: StepClip | null | undefined;
  onAsk: (q: string) => void;
  onClip: (clip: StepClip) => void;
  onLook?: () => void;
}

/** What they asked, with who's speaking said aloud, because only its place on the page shows that. */
function Mine({ children }: { children: string }) {
  return <p className="pl-mine"><span className="sr-only">{PLAYER.youAsked}</span><span>{children}</span></p>;
}

function Reply({ turn, last, own, onAsk, onClip, onLook }: ReplyProps) {
  const { answer, sources } = turn;
  const clip = turn.clip && !inside(turn.clip, own) ? turn.clip : null;
  const lecture = sources.find((s) => s.source_kind === "lecture") ?? sources[0];
  return (
    <div className="pl-tutor">
      <span className="sr-only">{PLAYER.tutorSaid}</span>
      <Words paragraphs={answer.say} />
      {last && onLook && answer.moves.length ? <button type="button" className="pl-chip pl-look" onClick={onLook}>{PLAYER.seePicture}</button> : null}
      {answer.picture ? <GuestPicture picture={answer.picture} /> : null}
      {clip ? <ClipButton clip={clip} onOpen={() => onClip(clip)} /> : lecture ? <small>{PLAYER.fromLecture}: {lecture.title}</small> : null}
      {last && answer.next_questions.length ? (
        <div className="pl-more">{answer.next_questions.map((q) => <button key={q} type="button" onClick={() => onAsk(q)}>{q}</button>)}</div>
      ) : null}
    </div>
  );
}

export interface ThreadProps {
  room: Conversation;
  step: StepNumber;
  own: StepClip | null | undefined;
  onClip: (clip: StepClip) => void;
  /** Goes back up to the picture, for when the tutor has moved it. */
  onLook?: () => void;
  onSay: (words: string) => void;
}

export function Thread({ room, step, own, onClip, onLook, onSay }: ThreadProps) {
  const turns = room.turns.filter((t) => t.step === step);
  const asking = room.asking?.step === step ? room.asking : null;
  const trouble = room.trouble?.step === step ? room.trouble : null;
  const end = useRef<HTMLDivElement>(null);
  const count = turns.length;
  const newest = turns.at(-1);
  // What the conversation ends with: a question on its way, one that went wrong, or a reply.
  const last = asking ? `asking ${asking.id}` : trouble ? `trouble ${trouble.id}` : `said ${newest?.client_turn_id}`;
  const isTheirs = room.latest !== null && last.endsWith(` ${room.latest}`);
  const seen = useRef(last);
  useEffect(() => {
    if (seen.current === last) return;
    seen.current = last;
    // Only what they've just asked moves the page. What was said on an earlier visit is simply there.
    if (!isTheirs) return;
    bringIntoView(end.current, "center");
    // A reply grows word by word. Someone who listens gets it once, when it's whole.
    if (trouble) onSay(spokenText(trouble.simpler));
    else if (!asking && newest) onSay(spokenText(newest.answer.say.join(" ")));
  }, [asking, isTheirs, last, newest, onSay, trouble]);
  const status = asking?.status;
  useEffect(() => { if (status) onSay(status); }, [onSay, status]);
  if (!count && !asking && !trouble) return null;
  return (
    <section className="pl-thread" aria-label={PLAYER.talk}>
      {turns.map((t, i) => (
        <div key={t.turn_id} style={{ display: "grid", gap: 12 }}>
          <Mine>{t.question}</Mine>
          <Reply turn={t} last={i === count - 1 && !asking} own={own} onAsk={(q) => room.ask("ask", q)} onClip={onClip} onLook={onLook} />
        </div>
      ))}
      {asking ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Mine>{asking.question}</Mine>
          <div className="pl-tutor">
            {asking.say.length ? <Words paragraphs={asking.say} /> : <span className="pl-wait"><i aria-hidden="true" />{asking.status}</span>}
          </div>
        </div>
      ) : null}
      {trouble ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Mine>{trouble.question}</Mine>
          <div className="pl-tutor"><p>{trouble.simpler}</p></div>
          <p className="pl-note" role="alert">{trouble.message}{trouble.again ? <button type="button" onClick={room.retryAsk}>{PLAYER.retry}</button> : null}</p>
        </div>
      ) : null}
      <div ref={end} />
    </section>
  );
}
