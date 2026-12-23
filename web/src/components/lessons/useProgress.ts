"use client";

// Keeps a page's view of the learner's progress up to date. What this device remembers shows at once, the backend's
// answer replaces it, and a backend that is slow or down never blocks anything: we say so once and keep trying.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { passOnFinish } from "@/lib/finishLesson";
import { finishedHere } from "@/lib/lessonMemory";
import type { CurriculumOverviewResponse } from "@/generated/api";
import { bffGet, isBffError } from "@/lib/bff";
import { claimProgress, keepProgress, patchProgress, useKeptProgress } from "@/lib/keptProgress";
import { LESSON_ORDER, readProgress, withFinished, type Progress } from "@/lib/progress";

/** asking: no answer yet. known: the backend has answered. lost: it hasn't, and we've said so. signedOut: it wants a sign-in. */
export type Contact = "asking" | "known" | "lost" | "signedOut";

const LATE_MS = 6000;
const RETRY_MS = [1500, 4000, 10000, 25000];

export interface ProgressView {
  progress: Progress | null;
  contact: Contact;
  retry: () => void;
}

const nothingToWatch = () => () => undefined;

/** Lessons finished on this device that the backend hasn't counted: it was away, or we asked a moment too soon. */
function useUncounted(kept: Progress | null): string {
  return useSyncExternalStore(nothingToWatch, () => finishedHere(kept?.done ?? []).join(" "), () => "");
}

/** Passes those on, then asks again. */
function usePassOn(uncounted: string, kept: Progress | null, contact: Contact, retry: () => void): void {
  const { loading } = useDiversifiedAuth();
  const sent = useRef(new Set<string>());
  useEffect(() => {
    // Until sign-in has settled, what's on this device might be someone else's.
    if (contact !== "known" || loading || !uncounted) return;
    // In course order, because finishing one is what opens the next.
    const ids = LESSON_ORDER.filter((id) => uncounted.split(" ").includes(id) && !sent.current.has(id));
    if (!ids.length) return;
    void (async () => {
      for (const id of ids) {
        sent.current.add(id);
        try {
          await passOnFinish(id);
        } catch {
          // The next answer from the backend brings us back here.
          sent.current.delete(id);
          return;
        }
      }
      retry();
    })();
  }, [uncounted, kept, contact, loading, retry]);
}

export function useProgress(): ProgressView {
  const { user } = useDiversifiedAuth();
  const kept = useKeptProgress();
  const [contact, setContact] = useState<Contact>("asking");
  const [asked, setAsked] = useState(0);
  const retry = useCallback(() => setAsked((n) => n + 1), []);
  const uncounted = useUncounted(kept);
  // One finished lesson on this device says little about the rest, so on its own it waits for the backend's answer.
  const progress = useMemo(() => (kept || contact !== "asking" ? withFinished(kept, uncounted ? uncounted.split(" ") : []) : null), [kept, contact, uncounted]);

  useEffect(() => {
    if (user) claimProgress(user.id);
  }, [user, kept]);
  usePassOn(uncounted, kept, contact, retry);

  useEffect(() => {
    const control = new AbortController();
    let again: ReturnType<typeof setTimeout> | undefined;
    const lost = () => setContact((c) => (c === "known" ? c : "lost"));
    const late = setTimeout(lost, LATE_MS);
    async function ask(attempt: number) {
      try {
        const data = await bffGet<CurriculumOverviewResponse>("/api/curriculum", { signal: control.signal });
        if (control.signal.aborted) return;
        clearTimeout(late);
        keepProgress(readProgress(data));
        setContact("known");
      } catch (error) {
        if (control.signal.aborted) return;
        if (isBffError(error) && error.code === "auth_required") {
          clearTimeout(late);
          setContact("signedOut");
          return;
        }
        lost();
        again = setTimeout(() => void ask(attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
      }
    }
    void ask(0);
    return () => {
      control.abort();
      clearTimeout(late);
      clearTimeout(again);
    };
  }, [asked]);

  // Another tab, another device or the account menu may have changed something while this page was away.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) retry();
    };
    const off = onPreferencesChanged(({ unlock_all }) => {
      patchProgress({ openAll: unlock_all });
      retry();
    });
    window.addEventListener("focus", retry);
    window.addEventListener("pageshow", onShow);
    return () => {
      off();
      window.removeEventListener("focus", retry);
      window.removeEventListener("pageshow", onShow);
    };
  }, [retry]);

  return { progress, contact, retry };
}
