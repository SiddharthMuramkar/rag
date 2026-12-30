"use client";

// Asking the tutor from a page: the question, the reply while it's being written, and what to show when it can't come.
// Lessons and practices share this. Each says where its questions go and what the page is about.

import { useCallback, useEffect, useRef, useState } from "react";
import type { AskKind, ClassroomFrames, ClassroomTurn, PictureMove } from "@/generated/classroom";
import type { Scene, StepNumber } from "@/generated/lesson-steps";
import { PLAYER } from "@/copy/player";
import { bffPostStream, isBffError, isSignedOut } from "@/lib/bff";
import type { Asked } from "@/lib/lessonMemory";
import type { Positions } from "@/lib/scene/state";
import { needsSignIn } from "@/lib/signIn";

export interface Asking {
  id: string;
  step: StepNumber;
  question: string;
  say: string[];
  status: string;
  /** Nothing is on its way. It goes once they've signed in. */
  parked?: boolean;
}

export interface Trouble {
  id: string;
  step: StepNumber;
  message: string;
  simpler: string;
  question: string;
  /** Missing when asking again straight away can't help. */
  again?: Asked;
}

export interface AskingPage {
  /** The backend address that takes the questions. */
  path: string;
  /** The step on screen. */
  step: () => StepNumber;
  /** Words written in advance for a step: the first "simpler", and what stands in when the tutor is away. */
  simpler: (step: StepNumber) => string;
  /** What the backend has to know about the page beside the question. */
  about: (step: StepNumber) => Record<string, unknown>;
  /** What to say when the tutor can't be reached. Without it, the backend's own words. */
  away?: string;
  /** Keeps a question on this device until it has its reply, so nothing cuts it off for good. */
  keep?: (asked: Asked | undefined) => void;
  onReply?: (turn: ClassroomTurn) => void;
}

const SLOW_MS = 6000;
const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `t-${Date.now()}-${Math.round(performance.now())}`;
const inWords = ({ kind, message }: Pick<Asked, "kind" | "message">): string =>
  message ||
  (kind === "simpler"
    ? PLAYER.simpler
    : kind === "breakdown"
      ? PLAYER.breakDown
      : PLAYER.example);

export const isAbort = (e: unknown): boolean => e instanceof Error && e.name === "AbortError";

/** Turn the tutor's moves into control positions, ignoring anything this picture does not have. */
export function applyMoves(scene: Scene, moves: readonly PictureMove[], now: Positions): Positions {
  const next = { ...now };
  for (const m of moves) {
    const c = (scene.controls ?? []).find((x) => x.id === m.control);
    if (!c) continue;
    if (c.type === "slider") {
      const n = Number(m.value);
      if (m.value.trim() !== "" && Number.isFinite(n)) next[c.id] = n;
    } else if (c.type === "switch") next[c.id] = m.value === "on" || m.value === "true" || m.value === "1";
    else if (c.options.some((o) => o.value === m.value)) next[c.id] = m.value;
  }
  return next;
}

export function useAsking(page: AskingPage) {
  const [turns, setTurns] = useState<ClassroomTurn[]>([]);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  /** What they asked last on this visit. Everything else in the conversation was there before. */
  const [latest, setLatest] = useState<string | null>(null);
  const here = useRef(page);
  const turnsNow = useRef(turns);
  const abort = useRef<AbortController | null>(null);
  const parked = useRef<Asked | null>(null);
  useEffect(() => { here.current = page; });
  useEffect(() => { turnsNow.current = turns; }, [turns]);
  useEffect(() => () => abort.current?.abort(), []);

  const send = useCallback(async (asked: Asked) => {
    const { path, about, away, keep, onReply, ...at } = here.current;
    const { id, step, kind, message } = asked;
    const [question, simpler] = [inWords(asked), at.simpler(step)];
    const control = new AbortController();
    abort.current = control;
    parked.current = null;
    keep?.(asked);
    setTrouble(null);
    setAsking({ id, step, question, say: [], status: PLAYER.thinking });
    const update = (part: Partial<Asking>) => setAsking((a) => (a?.id === id ? { ...a, ...part } : a));
    const slow = setTimeout(() => update({ status: PLAYER.slow }), SLOW_MS);
    let settled = false;
    let sawWords = false;
    const settle = () => {
      settled = true;
      clearTimeout(slow);
      keep?.(undefined);
      setAsking(null);
    };
    const fail = (e: ClassroomFrames["error"] | null) => {
      settle();
      const tooMany = e?.code === "asked_a_lot";
      setTrouble({ id, step, question, message: (tooMany ? e.message : away ?? e?.message) ?? PLAYER.trouble, simpler: away ? simpler : (e?.simpler ?? simpler), again: tooMany ? undefined : asked });
    };
    const onEvent = (event: string, data: unknown) => {
      if (event === "status") {
        update({ status: (data as ClassroomFrames["status"]).message });
      } else if (event === "delta") {
        const say = (data as ClassroomFrames["delta"]).say;
        if (say.length > 0) {
          clearTimeout(slow);
          if (!sawWords) {
            sawWords = true;
            update({ say, status: "" });
          } else {
            update({ say });
          }
        } else {
          sawWords = false;
          update({ say: [] });
        }
      } else if (event === "error") fail(data as ClassroomFrames["error"]);
      else if (event === "final") {
        const { turn } = data as ClassroomFrames["final"];
        if (!turn?.turn_id) return;
        settle();
        setTurns((old) => [...old.filter((t) => t.turn_id !== turn.turn_id), turn]);
        onReply?.(turn);
      }
    };
    const ask = () => bffPostStream(path, { step, kind, message, client_turn_id: id, ...about(step) }, { signal: control.signal, onEvent });
    try {
      // The tutor goes on writing when a connection breaks, and the same id brings the reply here. So a break gets one quiet second try.
      await ask().catch((error: unknown) => { if (!isBffError(error) || error.code !== "unreachable") throw error; });
      if (!settled) await ask();
      if (!settled) fail(null);
    } catch (error) {
      if (isSignedOut(error)) {
        parked.current = asked;
        update({ status: PLAYER.waitsForSignIn, parked: true });
        needsSignIn();
      } else if (isAbort(error)) setAsking(null);
      else fail(null);
    } finally {
      clearTimeout(slow);
      if (abort.current === control) abort.current = null;
    }
  }, []);

  /** Put the saved conversation in front of anything asked since the page opened, and pick up a question that was cut off. */
  const restore = useCallback((saved: readonly ClassroomTurn[], asked?: Asked) => {
    setTurns((old) => [...saved, ...old.filter((t) => !saved.some((s) => s.turn_id === t.turn_id))]);
    if (!asked || abort.current) return;
    if (saved.some((t) => t.client_turn_id === asked.id)) here.current.keep?.(undefined);
    else void send(asked);
  }, [send]);

  /** False when it can't be taken right now, so the words stay where they are. */
  const ask = useCallback((kind: AskKind, message = ""): boolean => {
    const step = here.current.step();
    const local = `simpler-${step}`;
    // The first "simpler" is already written, so it appears with no wait at all.
    if (kind === "simpler" && !turnsNow.current.some((t) => t.turn_id === local || (t.step === step && t.kind === "simpler"))) {
      setTrouble(null);
      setTurns((old) => [...old, { turn_id: local, client_turn_id: local, step, kind, question: PLAYER.simpler, answer: { say: [here.current.simpler(step)], moves: [], picture: null, next_questions: [], cited_chunk_ids: [], breakdown: null }, sources: [], created_at: new Date().toISOString() }]);
      setLatest(local);
      return true;
    }
    if (abort.current) return false;
    // One that waits for a sign-in goes first. If it still can't go, the page says why.
    const waiting = parked.current;
    const asked = waiting ?? { id: newId(), step, kind, message: message.trim() };
    setLatest(asked.id);
    void send(asked);
    return waiting === null;
  }, [send]);

  const again = trouble?.again;
  const retryAsk = useCallback(() => {
    if (!again || abort.current) return;
    setLatest(again.id);
    void send(again);
  }, [again, send]);

  return { turns, asking, trouble, latest, ask, retryAsk, restore };
}

export type Conversation = Pick<ReturnType<typeof useAsking>, "turns" | "asking" | "trouble" | "latest" | "ask" | "retryAsk">;
