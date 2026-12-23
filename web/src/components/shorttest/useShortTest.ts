"use client";

// Everything one short test needs from the server. An answer counts the moment it's tapped: it is kept on this device
// straight away and sent as soon as the server can be reached.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AssessmentAttemptView, AssessmentResultView } from "@/generated/api";
import { bffGet, bffPost, isBffError, isSignedOut } from "@/lib/bff";
import { needsSignIn } from "@/lib/signIn";
import { forget, keep, readKept } from "./kept";
import { takeOver } from "./start";

/** What stands between the learner and the test, when something does. */
export type Trouble = "unreachable" | "missing" | "replaced" | "signed_out";
type Picks = Readonly<Record<string, string>>;

const RETRY_MS = [1000, 3000, 8000, 20000, 40000];
/** One failure that comes back fast isn't worth a word. One that took this long is. */
const NOTICED_MS = 5000;

const statusOf = (error: unknown): number => (isBffError(error) ? error.status : 0);

function troubleFrom(error: unknown): Trouble {
  const status = statusOf(error);
  if (status === 401) return "signed_out";
  if (status === 404 || status === 422) return "missing";
  if (status === 410) return "replaced";
  return "unreachable";
}

/** The lesson behind a test that can't be opened any more, so a new one can be started. */
function lessonBehind(error: unknown): string | null {
  const detail = isBffError(error) ? (error.detail as { session_id?: unknown } | null) : null;
  return typeof detail?.session_id === "string" ? detail.session_id : null;
}

export function useShortTest(id: string) {
  const path = `/api/assessment/${encodeURIComponent(id)}`;
  const [test, setTest] = useState<AssessmentAttemptView | null>(null);
  const [result, setResult] = useState<AssessmentResultView | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [lesson, setLesson] = useState<string | null>(null);
  const [picks, setPicks] = useState<Picks>({});
  const [at, setAt] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [handing, setHanding] = useState<"no" | "working" | "stuck">("no");
  const [tries, setTries] = useState(0);

  const loaded = useRef(false);
  const place = useRef(0);
  const unsaved = useRef(new Map<string, string>());
  const sending = useRef<Promise<unknown> | null>(null);
  const failures = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);

  const remember = useCallback(() => keep(id, { unsaved: Object.fromEntries(unsaved.current), at: place.current }), [id]);

  const giveUp = useCallback((error: unknown) => {
    setLesson(lessonBehind(error));
    setTrouble(troubleFrom(error));
  }, []);

  const showResult = useCallback(async (signal?: AbortSignal) => {
    const done = await bffGet<AssessmentResultView>(`${path}/result`, { signal });
    unsaved.current.clear();
    forget(id);
    setResult(done);
  }, [id, path]);

  /** Send every answer that hasn't been saved, one after another. Null once nothing is left to save, or else what went wrong. */
  const flush = useCallback((): Promise<unknown> => {
    if (retry.current) clearTimeout(retry.current);
    retry.current = null;
    sending.current ??= (async () => {
      const began = performance.now();
      try {
        while (unsaved.current.size) {
          const [item, option] = [...unsaved.current][0];
          await bffPost(`${path}/save`, { item_id: item, answer: { selected_option_id: option } }, { keepalive: true });
          if (unsaved.current.get(item) === option) unsaved.current.delete(item);
          remember();
        }
        failures.current = 0;
        setWaiting(false);
        return null;
      } catch (error) {
        // Another tab has handed this test in. What it shows is the truth now.
        if (statusOf(error) === 409) {
          await showResult().catch(giveUp);
          return null;
        }
        // Without a sign-in the answers wait here, and one line under the header says so. The test stays where it is.
        const signedOut = isSignedOut(error);
        if (!signedOut && troubleFrom(error) !== "unreachable") {
          giveUp(error);
          return error;
        }
        failures.current += 1;
        const isTime = failures.current > 1 || !navigator.onLine || performance.now() - began > NOTICED_MS;
        setWaiting(isTime && !signedOut);
        retry.current = setTimeout(() => void flush(), RETRY_MS[Math.min(failures.current, RETRY_MS.length) - 1]);
        return error;
      } finally {
        sending.current = null;
      }
    })();
    return sending.current;
  }, [giveUp, path, remember, showResult]);

  const open = useCallback((opened: AssessmentAttemptView) => {
    const offered = (item: string, option: unknown) => opened.items.some((i) => i.item_id === item && i.options.some((o) => o.option_id === option));
    const saved = Object.entries(opened.draft_answers).map(([item, draft]) => [item, draft.answer.selected_option_id] as [string, string]);
    const kept = readKept(id);
    const mine = Object.entries(kept.unsaved).filter(([item, option]) => offered(item, option));
    unsaved.current = new Map(mine);
    const all = Object.fromEntries([...saved.filter(([item, option]) => offered(item, option)), ...mine]);
    const firstBlank = opened.items.findIndex((item) => !(item.item_id in all));
    place.current = Math.min(Math.max(kept.at ?? firstBlank, 0), opened.items.length - 1);
    setTest(opened);
    setPicks(all);
    setAt(place.current);
    if (mine.length) void flush();
  }, [flush, id]);

  useEffect(() => {
    // Coming back to this page with the browser's Back button runs this again. What's on screen is still good.
    if (loaded.current) return;
    const control = new AbortController();
    void (async () => {
      try {
        const opened = takeOver(id) ?? (await bffGet<AssessmentAttemptView>(path, { signal: control.signal }));
        if (opened.status === "submitted") await showResult(control.signal);
        if (control.signal.aborted) return;
        open(opened);
        loaded.current = true;
      } catch (error) {
        if (!control.signal.aborted) giveUp(error);
      }
    })();
    return () => control.abort();
  }, [giveUp, id, open, path, showResult, tries]);

  useEffect(() => {
    const back = () => {
      failures.current = 0;
      if (unsaved.current.size) void flush();
    };
    const away = () => { if (unsaved.current.size) setWaiting(true); };
    window.addEventListener("online", back);
    window.addEventListener("offline", away);
    back();
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", away);
      if (retry.current) clearTimeout(retry.current);
    };
  }, [flush]);

  const pick = useCallback((item: string, option: string) => {
    setPicks((now) => ({ ...now, [item]: option }));
    unsaved.current.set(item, option);
    remember();
    void flush();
  }, [flush, remember]);

  const go = useCallback((to: number) => {
    place.current = to;
    setAt(to);
    remember();
  }, [remember]);

  const handIn = useCallback(async () => {
    setHanding("working");
    try {
      // An answer that hasn't been saved yet has to get there first, or it wouldn't count.
      const unsent = await flush();
      if (unsent) throw unsent;
      const done = await bffPost<AssessmentResultView>(`${path}/submit`);
      forget(id);
      setResult(done);
      setHanding("no");
    } catch (error) {
      if (isSignedOut(error)) needsSignIn();
      else if (troubleFrom(error) !== "unreachable") giveUp(error);
      setHanding(isSignedOut(error) ? "no" : "stuck");
    }
  }, [flush, giveUp, id, path]);

  const reload = useCallback(() => {
    setTrouble(null);
    setTries((n) => n + 1);
  }, []);

  return useMemo(
    () => ({ id, test, result, trouble, lesson, picks, at, waiting, handing, pick, go, handIn, reload }),
    [at, go, handIn, handing, id, lesson, pick, picks, reload, result, test, trouble, waiting],
  );
}

export type ShortTest = ReturnType<typeof useShortTest>;
