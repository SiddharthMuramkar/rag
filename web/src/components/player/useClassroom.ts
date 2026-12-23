"use client";

// Everything a lesson remembers. The lesson itself is already on the page, so nothing here blocks reading,
// playing or answering: progress merges in when it arrives, saves quietly, and only questions wait for the server.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AskKind, ClassroomTurn, ClassroomView, LessonLocked, PictureRef } from "@/generated/classroom";
import type { StepLesson, StepNumber } from "@/generated/lesson-steps";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { bffGet, bffPut, bffUrl, isBffError } from "@/lib/bff";
import { finishLesson } from "@/lib/finishLesson";
import { EMPTY, progressBody, readStored, storeKey, type Answers, type Key, type Place, type Work } from "@/lib/lessonMemory";
import type { Positions } from "@/lib/scene/state";
import { applyMoves, isAbort, useAsking } from "./useAsking";

export type { Place };

export const RETRY_MS = [1000, 3000, 8000, 20000, 40000];
export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const key = (n: number): Key => String(Math.min(n, 3)) as Key;

/** Why the page is closed, when that is what went wrong. */
export const lockedFrom = (e: unknown): LessonLocked | null => (isBffError(e) && e.code === "lesson_locked" ? (e.detail as LessonLocked) : null);

/** Keep whichever answer shows more: a right one beats a wrong one, then more tries beats fewer. */
function mergeAnswers(a: Answers, b: Answers): Answers {
  const out: Answers = { ...a };
  for (const k of ["1", "2", "3"] as const) {
    const [x, y] = [a[k], b[k]];
    if (y && (!x || (y.correct && !x.correct) || (y.correct === x.correct && y.tries > x.tries))) out[k] = y;
  }
  return out;
}

export function useClassroom(lesson: StepLesson, startAt: StepNumber | null) {
  const id = lesson.session_id;
  const path = `/api/classroom/${encodeURIComponent(id)}`;
  const [work, setWork] = useState<Work>(EMPTY);
  const [view, setView] = useState<ClassroomView | null>(null);
  // Picked once per visit: after it is answered the server would pick another, and it must not change mid-question.
  const [warmup, setWarmup] = useState<PictureRef | null>(null);
  const [locked, setLocked] = useState<LessonLocked | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [finished, setFinished] = useState(false);
  const [moved, setMoved] = useState<StepNumber | null>(null);
  const [reload, setReload] = useState(0);

  const now = useRef(work);
  const touched = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTries = useRef(0);
  const dirty = useRef(false);
  const ready = useRef(false);

  const put = useCallback((next: Work) => {
    now.current = next;
    setWork(next);
    try {
      window.localStorage.setItem(storeKey(id), JSON.stringify(next));
    } catch {
      // Private mode or a full disk: the server copy is enough.
    }
  }, [id]);

  const body = useCallback(() => progressBody(now.current), []);

  const save = useCallback((delay = 600) => {
    dirty.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async function send() {
      saveTimer.current = null;
      // Until the first load answers we do not know what is already saved, so wait for it.
      if (!ready.current) return;
      dirty.current = false;
      try {
        await bffPut<ClassroomView>(`${path}/progress`, body());
        saveTries.current = 0;
        setUnsaved(false);
      } catch (error) {
        if (lockedFrom(error)) return;
        dirty.current = true;
        const wait = RETRY_MS[Math.min(saveTries.current, RETRY_MS.length - 1)];
        saveTries.current += 1;
        if (saveTries.current > 4) setUnsaved(true);
        saveTimer.current = setTimeout(send, wait);
      }
    }, delay);
  }, [body, path]);

  const { turns, asking, trouble, ask: send, retryAsk, restore } = useAsking({
    path: `${path}/ask`,
    step: () => Math.min(now.current.place, 3) as StepNumber,
    simpler: (step) => lesson.steps[step - 1].simpler,
    about: (step) => ({ positions: now.current.positions[key(step)] ?? {} }),
    onReply: ({ step, answer: { moves } }: ClassroomTurn) => {
      const at = now.current;
      if (!moves.length || at.place !== step) return;
      const k = key(step);
      put({ ...at, positions: { ...at.positions, [k]: applyMoves(lesson.steps[step - 1].scene, moves, at.positions[k] ?? {}) } });
      setMoved(step);
      save();
    },
  });

  // Restore this device's copy before the first paint, so a returning learner never sees step 1 flash by.
  useIsoLayoutEffect(() => {
    const stored = readStored(id);
    if (startAt !== null) put({ ...(stored ?? EMPTY), place: startAt, furthest: Math.max(stored?.furthest ?? 1, startAt) as StepNumber });
    else if (stored) put(stored);
  }, [id, put, startAt]);

  useEffect(() => {
    const control = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    async function load(attempt: number) {
      try {
        const v = await bffGet<ClassroomView>(path, { signal: control.signal });
        if (control.signal.aborted) return;
        const mine = now.current.learner === undefined || now.current.learner === v.learner;
        if (!mine) dirty.current = false; // nothing of theirs may be saved as yours
        const w = mine ? now.current : { ...EMPTY, place: startAt ?? 1 };
        const furthest = Math.max(w.furthest, v.step) as StepNumber;
        const fresh = !(touched.current && mine) && startAt === null && w.place === 1 && !v.finished;
        put({ learner: v.learner, place: fresh ? v.step : w.place, furthest, answers: mergeAnswers(v.answers, w.answers), positions: { ...v.positions, ...w.positions } });
        setView(v);
        setWarmup((first) => first ?? v.warmup ?? null);
        restore(v.turns);
        setFinished(v.finished);
        setLocked(null);
        ready.current = true;
        if (dirty.current) save(0);
      } catch (error) {
        if (control.signal.aborted || isAbort(error)) return;
        const why = lockedFrom(error);
        if (why) {
          setLocked(why);
          return;
        }
        timer = setTimeout(() => void load(attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)] * 2);
      }
    }
    void load(0);
    const off = onPreferencesChanged(() => setReload((n) => n + 1));
    return () => {
      control.abort();
      if (timer) clearTimeout(timer);
      off();
    };
  }, [path, put, reload, restore, save, startAt]);

  // Closing the tab must not lose the last answer.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState !== "hidden" || !dirty.current || !ready.current) return;
      void fetch(bffUrl(`${path}/progress`), { method: "PUT", keepalive: true, credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body()) }).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [body, path]);

  const go = useCallback((place: Place) => {
    touched.current = true;
    const w = now.current;
    if (w.place === place) return;
    put({ ...w, place, furthest: Math.max(w.furthest, Math.min(place, 3)) as StepNumber });
    setMoved(null);
    save();
  }, [put, save]);

  const answer = useCallback((choice: number) => {
    touched.current = true;
    const w = now.current;
    if (w.place === 4) return;
    const k = key(w.place);
    const before = w.answers[k];
    if (before?.correct) return;
    const correct = lesson.steps[w.place - 1].question.choices[choice]?.correct ?? false;
    const tries = before ? (before.choice === choice ? before.tries : before.tries + 1) : 1;
    put({ ...w, answers: { ...w.answers, [k]: { choice, correct, tries } } });
    save(150);
  }, [lesson, put, save]);

  const setPositions = useCallback((positions: Positions) => {
    touched.current = true;
    const w = now.current;
    put({ ...w, positions: { ...w.positions, [key(w.place)]: positions } });
    save(1200);
  }, [put, save]);

  // The wrap-up is the finish line. Reaching it opens the next lesson, test or no test.
  const place = work.place;
  useEffect(() => {
    if (place !== 4 || finished || view === null) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    async function finish(attempt: number) {
      try {
        const v = await finishLesson(id, now.current);
        if (!live) return;
        setView(v);
        setFinished(true);
      } catch (error) {
        if (live && !lockedFrom(error)) timer = setTimeout(() => void finish(attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
      }
    }
    void finish(0);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [finished, id, place, view]);

  const ask = useCallback((kind: AskKind, message?: string) => {
    touched.current = true;
    return send(kind, message);
  }, [send]);

  useEffect(() => {
    if (moved === null) return;
    const t = setTimeout(() => setMoved(null), 3200);
    return () => clearTimeout(t);
  }, [moved]);

  return useMemo(() => ({
    ...work, view, warmup, turns, asking, trouble, locked, unsaved, finished, moved,
    go, answer, setPositions, ask, retryAsk,
    unlockRetry: () => setReload((n) => n + 1),
  }), [work, view, warmup, turns, asking, trouble, locked, unsaved, finished, moved, go, answer, setPositions, ask, retryAsk]);
}

export type Classroom = ReturnType<typeof useClassroom>;
