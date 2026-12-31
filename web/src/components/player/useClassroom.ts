"use client";

// Everything a lesson remembers. The lesson itself is already on the page, so nothing here blocks reading,
// playing or answering: progress merges in when it arrives, saves quietly, and only questions wait for the server.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AskKind, ClassroomTurn, ClassroomView, LessonLocked, PictureRef } from "@/generated/classroom";
import type { StepLesson, StepNumber } from "@/generated/lesson-steps";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { isSignedOut } from "@/lib/bff";
import { classroomPath, lockedFrom, openLesson, sendWork } from "@/lib/finishLesson";
import { EMPTY, keepLesson, KEYS, readStored, type Answers, type Key, type Place, type Work } from "@/lib/lessonMemory";
import type { Positions } from "@/lib/scene/state";
import { applyMoves, isAbort, useAsking } from "./useAsking";

export { lockedFrom, type Place };

export const RETRY_MS = [1000, 3000, 8000, 20000, 40000];
/** How long saving may fail before the page mentions it. */
const QUIET_MS = 30_000;
export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const key = (n: number): Key => String(Math.min(n, 3)) as Key;
const waitAfter = (tries: number): number => RETRY_MS[Math.min(tries, RETRY_MS.length - 1)];

const isSameWork = (a: Work, b: Work): boolean => a.place === b.place && a.furthest === b.furthest && a.answers === b.answers && a.positions === b.positions;

/** Whether an answer is right comes from the lesson, which may have been edited since. */
const graded = ({ steps }: StepLesson, answers: Answers): Answers =>
  Object.fromEntries(KEYS.flatMap((k, i) => {
    const [a, picked] = [answers[k], steps[i].question.choices[answers[k]?.choice ?? -1]];
    return a && picked ? [[k, { ...a, correct: picked.correct ?? false }]] : [];
  }));

/** Keep whichever answer shows more: a right one beats a wrong one, then more tries beats fewer. */
function mergeAnswers(a: Answers, b: Answers): Answers {
  const out: Answers = { ...a };
  for (const k of KEYS) {
    const [x, y] = [a[k], b[k]];
    if (y && (!x || (y.correct && !x.correct) || (y.correct === x.correct && y.tries > x.tries))) out[k] = y;
  }
  return out;
}

export interface ClassroomOptions {
  /** Active breakdown turn id and live control positions when stageLayer === "breakdown". */
  activeBreakdown?: () => { turnId: string; positions: Positions } | null;
  /** Called whenever a completed tutor reply arrives during this visit. */
  onTutorReply?: (turn: ClassroomTurn) => void;
}

export function useClassroom(
  lesson: StepLesson,
  startAt: StepNumber | null,
  options?: ClassroomOptions,
) {
  const id = lesson.session_id;
  const [work, setWork] = useState<Work>(EMPTY);
  const [view, setView] = useState<ClassroomView | null>(null);
  // Picked once per visit: after it is answered the server would pick another, and it must not change mid-question.
  const [warmup, setWarmup] = useState<PictureRef | null>(null);
  const [locked, setLocked] = useState<LessonLocked | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [moved, setMoved] = useState<StepNumber | null>(null);
  const [reload, setReload] = useState(0);

  const now = useRef(work);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const touched = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const dirty = useRef(false);
  const unmounted = useRef(false);
  const ready = useRef(false);
  /** Saving in a row without success: how often, and since when. */
  const failing = useRef({ tries: 0, since: 0 });

  const put = useCallback((next: Work) => {
    now.current = next;
    setWork(next);
    keepLesson(id, next);
  }, [id]);

  const save = useCallback((delay = 600) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async function send() {
      saveTimer.current = null;
      // Until the first load answers we do not know what is already saved, so wait for it.
      if (!ready.current || unmounted.current) return;
      if (saving.current) {
        dirty.current = true;
        return;
      }
      saving.current = true;
      dirty.current = false;
      const sent = now.current;
      const { tries, since } = failing.current;
      const began = since || Date.now();
      try {
        const nextView = await sendWork(id, sent);
        if (unmounted.current) return;
        setView(nextView);
        failing.current = { tries: 0, since: 0 };
        setUnsaved(false);
        if (isSameWork(now.current, sent)) put({ ...now.current, unsent: false });
        else dirty.current = true;
      } catch (error) {
        if (unmounted.current) return;
        if (lockedFrom(error)) {
          dirty.current = false;
          return;
        }
        failing.current = { tries: tries + 1, since: began };
        setUnsaved(!isSignedOut(error) && Date.now() - began >= QUIET_MS);
        saveTimer.current ??= setTimeout(send, waitAfter(tries));
      } finally {
        saving.current = false;
        if (!unmounted.current && dirty.current && now.current.unsent && !saveTimer.current) {
          dirty.current = false;
          saveTimer.current = setTimeout(send, 0);
        }
      }
    }, delay);
  }, [id, put]);

  /** Everything the learner does goes through here. */
  const change = useCallback((part: Partial<Work>, delay?: number) => {
    touched.current = true;
    put({ ...now.current, ...part, unsent: true });
    save(delay);
  }, [put, save]);

  const { ask: send, restore, ...talk } = useAsking({
    path: `${classroomPath(id)}/ask`,
    step: () => Math.min(now.current.place, 3) as StepNumber,
    simpler: (step) => lesson.steps[step - 1].simpler,
    about: (step) => {
      const active = optionsRef.current?.activeBreakdown?.();
      return {
        positions: now.current.positions[key(step)] ?? {},
        ...(active
          ? {
              active_breakdown_turn_id: active.turnId,
              breakdown_positions: active.positions,
            }
          : {}),
      };
    },
    keep: (asked) => put({ ...now.current, asked }),
    onReply: (turn: ClassroomTurn) => {
      const { step, answer: { moves } } = turn;
      const { place, positions } = now.current;
      if (moves.length && key(place) === key(step)) {
        change({ positions: { ...positions, [key(step)]: applyMoves(lesson.steps[step - 1].scene, moves, positions[key(step)] ?? {}) } });
        setMoved(step);
      }
      optionsRef.current?.onTutorReply?.(turn);
    },
  });

  // Restore this device's copy before the first paint, so a returning learner never sees step 1 flash by.
  useIsoLayoutEffect(() => {
    const found = readStored(id);
    const stored = found && { ...found, answers: graded(lesson, found.answers) };
    if (startAt !== null) put({ ...(stored ?? EMPTY), place: startAt, furthest: Math.max(stored?.furthest ?? 1, startAt) as StepNumber });
    else if (stored) put(stored);
  }, [id, lesson, put, startAt]);

  useEffect(() => {
    const control = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    async function load(attempt: number) {
      try {
        const v = await openLesson(id, { signal: control.signal });
        if (control.signal.aborted) return;
        // Nothing of someone else's may be saved as yours.
        const mine = now.current.learner === undefined || now.current.learner === v.learner;
        const w = mine ? now.current : { ...EMPTY, place: startAt ?? 1 };
        const furthest = Math.max(w.furthest, v.step) as StepNumber;
        const fresh = !(touched.current && mine) && startAt === null && w.place === 1 && !v.finished;
        put({ ...w, learner: v.learner, place: fresh ? v.step : w.place, furthest, answers: mergeAnswers(v.answers, w.answers), positions: { ...v.positions, ...w.positions } });
        setView(v);
        setWarmup((first) => first ?? v.warmup ?? null);
        restore(v.turns, w.asked);
        setLocked(null);
        ready.current = true;
        if (now.current.unsent || (now.current.place === 4 && !v.finished)) save(0);
      } catch (error) {
        if (control.signal.aborted || isAbort(error)) return;
        const why = lockedFrom(error);
        if (why) setLocked(why);
        else timer = setTimeout(() => void load(attempt + 1), waitAfter(attempt) * 2);
      }
    }
    void load(0);
    const off = onPreferencesChanged(() => setReload((n) => n + 1));
    return () => {
      control.abort();
      if (timer) clearTimeout(timer);
      off();
    };
  }, [id, put, reload, restore, save, startAt]);

  // Closing the tab must not lose the last answer. On the way to another page, that page passes it on.
  useEffect(() => {
    unmounted.current = false;
    const flush = () => {
      if (document.visibilityState === "hidden" && now.current.unsent && ready.current) void sendWork(id, now.current, { keepalive: true }).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", flush);
    return () => {
      unmounted.current = true;
      document.removeEventListener("visibilitychange", flush);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
    };
  }, [id]);

  // Reconnecting sends anything waiting on this device straight away instead of sitting out the backoff.
  useEffect(() => {
    const back = () => {
      failing.current.tries = 0;
      if (!ready.current) setReload((n) => n + 1);
      else if (now.current.unsent) save(0);
    };
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [save]);

  const go = useCallback((place: Place) => {
    touched.current = true;
    if (now.current.place === place) return;
    setMoved(null);
    // Reaching the end finishes the lesson and opens the next one, test or no test. That can't wait.
    change({ place, furthest: Math.max(now.current.furthest, Math.min(place, 3)) as StepNumber }, place === 4 ? 0 : undefined);
  }, [change]);

  const answer = useCallback((choice: number) => {
    touched.current = true;
    const { place, answers } = now.current;
    const before = answers[key(place)];
    if (place === 4 || before?.correct) return;
    const correct = lesson.steps[place - 1].question.choices[choice]?.correct ?? false;
    const tries = before ? (before.choice === choice ? before.tries : before.tries + 1) : 1;
    change({ answers: { ...answers, [key(place)]: { choice, correct, tries } } }, 150);
  }, [change, lesson]);

  const setPositions = useCallback((positions: Positions) => {
    change({ positions: { ...now.current.positions, [key(now.current.place)]: positions } }, 1200);
  }, [change]);

  const setBreakdownPositions = useCallback((turnId: string, positions: Positions) => {
    put({
      ...now.current,
      breakdownPositions: {
        ...(now.current.breakdownPositions ?? {}),
        [turnId]: positions,
      },
    });
  }, [put]);

  const ask = useCallback((kind: AskKind, message?: string) => {
    touched.current = true;
    return send(kind, message);
  }, [send]);

  useEffect(() => {
    if (moved === null) return;
    const t = setTimeout(() => setMoved(null), 3200);
    return () => clearTimeout(t);
  }, [moved]);

  const { turns, asking, trouble, latest, retryAsk } = talk;
  return useMemo(() => ({
    ...work,
    breakdownPositions: work.breakdownPositions ?? {},
    view,
    warmup,
    turns,
    asking,
    trouble,
    latest,
    locked,
    unsaved,
    finished: view?.finished ?? false,
    moved,
    go,
    answer,
    setPositions,
    setBreakdownPositions,
    ask,
    retryAsk,
    unlockRetry: () => setReload((n) => n + 1),
  }), [work, view, warmup, turns, asking, trouble, latest, locked, unsaved, moved, go, answer, setPositions, setBreakdownPositions, ask, retryAsk]);
}

export type Classroom = ReturnType<typeof useClassroom>;
