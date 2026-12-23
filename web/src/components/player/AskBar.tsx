"use client";

// Ask, get it simpler, see an example, or carry on. Carrying on is never blocked. After the last step only asking is left.

import { ArrowRight, ArrowUp } from "lucide-react";
import { useRef, type FormEvent, type KeyboardEvent } from "react";
import { PLAYER } from "@/copy/player";
import type { StepNumber } from "@/generated/lesson-steps";
import { useDraft } from "@/lib/useDraft";
import type { Conversation } from "./useAsking";

const LIMIT = 2000;

export interface AskBarProps {
  room: Pick<Conversation, "asking" | "ask"> & { unsaved: boolean };
  /** The step on screen. The end of a lesson belongs to the last one. */
  step: StepNumber;
  /** They've answered the question. */
  ready: boolean;
  /** Null when there's nowhere to go on to. It gets this row, to see what is still below it. */
  onNext: ((actions: Element) => void) | null;
}

export function AskBar({ room, step, ready, onNext }: AskBarProps) {
  const [text, setText] = useDraft();
  const row = useRef<HTMLDivElement>(null);
  const { asking } = room;
  // Buttons that wait for a reply keep the focus, so nobody using a keyboard loses their place.
  const busy = asking !== null && !asking.parked;
  const empty = text.trim() === "";
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!empty && !busy && room.ask("ask", text.trim())) setText("");
  };
  const onEnter = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e as unknown as FormEvent);
  };
  const quick = (kind: "simpler" | "example", long: string, short: string) => (
    <button type="button" className="pl-chip" aria-disabled={busy} aria-label={long} onClick={() => { if (!busy) room.ask(kind); }}><span>{long}</span><i>{short}</i></button>
  );
  return (
    <div ref={row} className="pl-bar">
      <form className="pl-ask" onSubmit={send}>
        <textarea rows={1} value={text} maxLength={LIMIT} placeholder={PLAYER.ask} aria-label={PLAYER.ask} onChange={(e) => setText(e.target.value)} onKeyDown={onEnter} />
        <button type="submit" className="pl-send" aria-label={PLAYER.send} aria-disabled={empty || busy}><ArrowUp size={19} strokeWidth={2.4} aria-hidden="true" /></button>
      </form>
      {onNext ? (
        <div className="pl-row">
          {quick("simpler", PLAYER.simpler, PLAYER.simplerShort)}
          {quick("example", PLAYER.example, PLAYER.exampleShort)}
          <button type="button" className="pl-go" data-ready={ready} onClick={() => onNext(row.current!)}>{PLAYER.next}<ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      ) : null}
      {/* On its own step the conversation shows this. */}
      {asking && asking.step !== step ? <p className="pl-aside" role="status">{asking.parked ? PLAYER.parkedOn(asking.step) : PLAYER.answeringOn(asking.step)}</p> : null}
      {room.unsaved ? <p className="pl-unsaved" role="status">{PLAYER.notSaved}</p> : null}
    </div>
  );
}
