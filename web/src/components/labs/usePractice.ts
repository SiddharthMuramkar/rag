"use client";

// Everything a practice remembers. Its pages are here already, so nothing on them waits for the backend, which keeps the
// decision and the talk with the tutor. This device keeps the rest.

import { useCallback, useEffect, useRef, useState } from "react";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { applyMoves, isAbort, useAsking } from "@/components/player/useAsking";
import { lockedFrom, RETRY_MS, useIsoLayoutEffect } from "@/components/player/useClassroom";
import { LABS } from "@/copy/labs";
import type { LessonLocked } from "@/generated/classroom";
import type { DecisionUpdate, LabView, Practice } from "@/generated/labs";
import type { StepNumber } from "@/generated/lesson-steps";
import { bffGet, bffPut } from "@/lib/bff";
import { keepLabDone } from "@/lib/keptProgress";
import type { Key, Place } from "@/lib/lessonMemory";
import { keepPractice, NOTHING_YET, readPractice, type PracticeWork } from "@/lib/practiceMemory";
import type { Positions } from "@/lib/scene/state";

/** Failures in a row before the page mentions it. */
const PATIENCE = 3;
const MOST_LETTERS = 500;

const keyOf = (place: Place): Key => String(Math.min(place, 3)) as Key;

const bodyOf = (ticker: string, { calls, changeMind, answers }: PracticeWork): DecisionUpdate => ({
  ticker, calls: [...calls], change_mind: changeMind, answers: Object.fromEntries(Object.entries(answers).map(([k, a]) => [k, a.choice])),
});

export function usePractice({ lab_id: labId, ticker, steps, decision }: Practice) {
  const path = `/api/labs/${encodeURIComponent(labId)}`;
  const [work, setWork] = useState<PracticeWork>(NOTHING_YET);
  const [locked, setLocked] = useState<LessonLocked | null>(null);
  const [failing, setFailing] = useState(false);
  const [moved, setMoved] = useState<StepNumber | null>(null);
  const [reload, setReload] = useState(0);

  const now = useRef(work);
  const touched = useRef(false);
  const beenHere = useRef(false);
  const loaded = useRef(false);
  const onScreen = useRef(false);
  const saving = useRef(false);
  const failures = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);

  const put = useCallback((part: Partial<PracticeWork>) => {
    now.current = { ...now.current, ...part };
    setWork(now.current);
    keepPractice(labId, ticker, now.current);
  }, [labId, ticker]);

  /** Count a failure, or start again from none. Says how long to wait before the next try. */
  const failed = useCallback((yes: boolean): number => {
    failures.current = yes ? failures.current + 1 : 0;
    setFailing(failures.current >= PATIENCE);
    return RETRY_MS[Math.min(Math.max(failures.current - 1, 0), RETRY_MS.length - 1)];
  }, []);

  /** Saves what they decided. One save at a time, so an older decision can't land on top of a newer one. */
  const save = useCallback(async function send(): Promise<void> {
    if (retry.current) clearTimeout(retry.current);
    retry.current = null;
    // Until the first load answers we don't know whose decision this is. The load saves it.
    if (!loaded.current || saving.current) return;
    saving.current = true;
    const { calls, changeMind } = now.current;
    let again: number | null = null;
    try {
      await bffPut<LabView>(`${path}/decision`, bodyOf(ticker, now.current), { keepalive: true });
      failed(false);
      keepLabDone(labId);
      if (now.current.calls === calls && now.current.changeMind === changeMind) put({ decision: "sent" });
      else again = 0; // They changed it while this was on its way.
    } catch (error) {
      const why = lockedFrom(error);
      if (why) setLocked(why);
      else if (onScreen.current) again = failed(true);
    }
    saving.current = false;
    if (again !== null) retry.current = setTimeout(send, again);
  }, [failed, labId, path, put, ticker]);

  const { restore: restoreSteps, ...asking } = useAsking({
    path: `${path}/ask`,
    step: () => Math.min(now.current.place, 3) as StepNumber,
    simpler: (step) => steps[step - 1].simpler,
    about: (step) => {
      const [key, { answers, positions }] = [keyOf(step), now.current];
      return { ticker, positions: positions[key] ?? {}, picks: answers[key] ? [answers[key].choice] : [] };
    },
    away: LABS.tutorAway,
    onReply: ({ step, answer: { moves } }) => {
      const { place, positions } = now.current;
      if (!moves.length || place !== step) return;
      put({ positions: { ...positions, [keyOf(step)]: applyMoves(steps[step - 1].scene, moves, positions[keyOf(step)] ?? {}) } });
      setMoved(step);
    },
  });
  const { restore: restoreTalk, ...talk } = useAsking({
    path: `${path}/ask`,
    step: () => 3,
    simpler: () => decision.away,
    about: () => ({ ticker, calls: [...now.current.calls] }),
    away: LABS.tutorAwayDecided,
  });

  // This device's copy goes on screen before the first paint, so nobody sees page 1 flash by.
  useIsoLayoutEffect(() => {
    const stored = readPractice(labId, ticker);
    beenHere.current = stored !== null;
    if (stored) put(stored);
  }, [labId, put, ticker]);

  useEffect(() => {
    const control = new AbortController();
    let again: ReturnType<typeof setTimeout> | null = null;
    async function load() {
      try {
        const view = await bffGet<LabView>(path, { signal: control.signal });
        if (control.signal.aborted) return;
        const mine = now.current.learner === undefined || now.current.learner === view.learner;
        if (!mine) put({ ...NOTHING_YET }); // someone else used this device
        const saved = view.decisions.find((d) => d.ticker === ticker);
        if (saved && now.current.decision !== "unsent") {
          // They decided this on another device, or before the practices were rewritten: open it where they ended.
          const arriving = !(touched.current && mine) && !(beenHere.current && mine);
          put({ calls: saved.calls, changeMind: saved.change_mind, decision: "sent", ...(arriving ? { place: 4, furthest: 3 } : {}) });
        }
        put({ learner: view.learner });
        if (view.talk?.ticker === ticker) {
          restoreSteps(view.talk.steps);
          restoreTalk(view.talk.decision);
        }
        loaded.current = true;
        failed(false);
        setLocked(null);
        if (now.current.decision === "unsent") void save();
      } catch (error) {
        if (control.signal.aborted || isAbort(error)) return;
        const why = lockedFrom(error);
        if (why) setLocked(why);
        else again = setTimeout(() => void load(), failed(true) * 2);
      }
    }
    void load();
    const off = onPreferencesChanged(() => setReload((n) => n + 1));
    return () => {
      control.abort();
      if (again) clearTimeout(again);
      off();
    };
  }, [failed, path, put, reload, restoreSteps, restoreTalk, save, ticker]);

  // Going to the next lesson or closing the tab must not lose a decision. One that waits for another try gets it now.
  useEffect(() => {
    onScreen.current = true;
    const hurry = () => { if (retry.current) void save(); };
    const onHide = () => { if (document.visibilityState === "hidden") hurry(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      onScreen.current = false;
      document.removeEventListener("visibilitychange", onHide);
      hurry();
    };
  }, [save]);

  useEffect(() => {
    if (moved === null) return;
    const t = setTimeout(() => setMoved(null), 3200);
    return () => clearTimeout(t);
  }, [moved]);

  /** Everything the learner does goes through here. */
  const change = useCallback((part: Partial<PracticeWork>) => {
    touched.current = true;
    put(part);
  }, [put]);

  const go = useCallback((place: Place) => {
    setMoved(null);
    change({ place, furthest: Math.max(now.current.furthest, Math.min(place, 3)) as StepNumber });
  }, [change]);

  const answer = useCallback((choice: number) => {
    const { place, answers } = now.current;
    const before = answers[keyOf(place)];
    if (place === 4 || before?.correct) return;
    const tries = (before?.tries ?? 0) + (before?.choice === choice ? 0 : 1);
    change({ answers: { ...answers, [keyOf(place)]: { choice, correct: steps[place - 1].question.choices[choice]?.correct ?? false, tries } } });
  }, [change, steps]);

  const setPositions = useCallback((positions: Positions) => {
    change({ positions: { ...now.current.positions, [keyOf(now.current.place)]: positions } });
  }, [change]);

  const settle = useCallback((part: Pick<PracticeWork, "calls"> | Pick<PracticeWork, "changeMind">) => {
    change(part);
    if (now.current.calls.length < decision.questions.length) return;
    put({ decision: "unsent" });
    void save();
  }, [change, decision, put, save]);

  const decide = useCallback((question: number, call: string) => settle({ calls: now.current.calls.slice(0, question).concat(call, now.current.calls.slice(question + 1)) }), [settle]);
  const setMind = useCallback((changeMind: string) => settle({ changeMind }), [settle]);

  const { ask: tellTutor } = talk;
  /** Their own words. The first ones are kept as what would change their mind, and the tutor answers all of them. */
  const say = useCallback((text: string) => {
    const { changeMind } = now.current;
    if (!changeMind || decision.ideas.some((idea) => idea.text === changeMind)) setMind(text.slice(0, MOST_LETTERS));
    return tellTutor("ask", text);
  }, [decision, setMind, tellTutor]);

  const unsaved = failing && work.decision === "unsent";
  return { ...work, locked, unsaved, moved, asking: { ...asking, unsaved }, talk, go, answer, setPositions, decide, setMind, say, unlockRetry: () => setReload((n) => n + 1) };
}

export type PracticeRoom = ReturnType<typeof usePractice>;
