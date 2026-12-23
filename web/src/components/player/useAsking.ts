"use client";

// Asking the tutor from a page: the question, the reply while it's being written, and what to show when it can't come.
// Lessons and practices share this. Each says where its questions go and what the page is about.

import { useCallback, useEffect, useRef, useState } from "react";
import type { AskKind, ClassroomFrames, ClassroomTurn, PictureMove } from "@/generated/classroom";
import type { Scene, StepNumber } from "@/generated/lesson-steps";
import { PLAYER } from "@/copy/player";
import { bffPostStream } from "@/lib/bff";
import type { Positions } from "@/lib/scene/state";

export interface Asking {
  id: string;
  step: StepNumber;
  kind: AskKind;
  question: string;
  say: string[];
  status: string;
}

export interface Trouble {
  step: StepNumber;
  message: string;
  simpler: string;
  kind: AskKind;
  question: string;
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
  onReply?: (turn: ClassroomTurn) => void;
}

const SLOW_MS = 6000;
const newId = (): string => globalThis.crypto?.randomUUID?.() ?? `t-${Date.now()}-${Math.round(performance.now())}`;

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
  const here = useRef(page);
  const turnsNow = useRef(turns);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { here.current = page; });
  useEffect(() => { turnsNow.current = turns; }, [turns]);
  useEffect(() => () => abort.current?.abort(), []);

  /** Put the saved conversation in front of anything asked since the page opened. */
  const restore = useCallback((saved: readonly ClassroomTurn[]) => {
    setTurns((old) => [...saved, ...old.filter((t) => !saved.some((s) => s.turn_id === t.turn_id))]);
  }, []);

  const ask = useCallback(async (kind: AskKind, message = "") => {
    const { path, about, away, onReply, ...at } = here.current;
    const step = at.step();
    const simpler = at.simpler(step);
    const question = message.trim() || (kind === "simpler" ? PLAYER.simpler : PLAYER.example);
    setTrouble(null);
    const local = `simpler-${step}`;
    // The first "simpler" is already written, so it appears with no wait at all.
    if (kind === "simpler" && !turnsNow.current.some((t) => t.turn_id === local || (t.step === step && t.kind === "simpler"))) {
      setTurns((old) => [...old, { turn_id: local, step, kind, question, answer: { say: [simpler], moves: [], picture: null, next_questions: [], cited_chunk_ids: [] }, sources: [], clip: null, created_at: new Date().toISOString() }]);
      return;
    }
    if (abort.current) return;
    const control = new AbortController();
    abort.current = control;
    const turnId = newId();
    const update = (part: Partial<Asking>) => setAsking((a) => (a?.id === turnId ? { ...a, ...part } : a));
    setAsking({ id: turnId, step, kind, question, say: [], status: PLAYER.thinking });
    const slow = setTimeout(() => update({ status: PLAYER.slow }), SLOW_MS);
    const fail = (e: ClassroomFrames["error"] | null) =>
      setTrouble({ step, kind, question, message: away ?? e?.message ?? PLAYER.trouble, simpler: away ? simpler : (e?.simpler ?? simpler) });
    let settled = false;
    try {
      await bffPostStream(path, { step, kind, message: message.trim(), client_turn_id: turnId, ...about(step) }, {
        signal: control.signal,
        onEvent: (event, data) => {
          if (event === "status") update({ status: (data as ClassroomFrames["status"]).message });
          else if (event === "delta") {
            clearTimeout(slow);
            update({ say: (data as ClassroomFrames["delta"]).say });
          } else if (event === "final") {
            settled = true;
            const { turn } = data as ClassroomFrames["final"];
            setTurns((old) => [...old.filter((t) => t.turn_id !== turn.turn_id), turn]);
            onReply?.(turn);
          } else if (event === "error") {
            settled = true;
            fail(data as ClassroomFrames["error"]);
          }
        },
      });
      if (!settled) fail(null);
    } catch (error) {
      if (!isAbort(error)) fail(null);
    } finally {
      clearTimeout(slow);
      setAsking((a) => (a?.id === turnId ? null : a));
      if (abort.current === control) abort.current = null;
    }
  }, []);

  const retryAsk = useCallback(() => {
    if (trouble) void ask(trouble.kind, trouble.kind === "ask" ? trouble.question : "");
  }, [ask, trouble]);

  return { turns, asking, trouble, ask, retryAsk, restore };
}

export type Conversation = Pick<ReturnType<typeof useAsking>, "turns" | "asking" | "trouble" | "ask" | "retryAsk">;
