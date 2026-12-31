"use client";

// Loads Notebook review data through the offline-resilient progress hook (/api/curriculum +
// localStorage cache), the lesson step outline, and secondary read-only BFF views
// (/api/mastery, /api/labs/briefs, /api/course/history?limit=1). Secondary failures
// degrade quietly so the learner's Notebook always stays reachable.

import { useCallback, useEffect, useState } from "react";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { useProgress, type Contact } from "@/components/lessons/useProgress";
import type {
  DecisionBriefsResponse,
  LegacyHistory,
  MasteryOverviewResponse,
} from "@/generated/api";
import { bffGet } from "@/lib/bff";
import type { Outline } from "@/lib/findLessons";
import { isRecord } from "@/lib/glassAdapters";
import { loadOutline } from "@/lib/lessons";
import type { Progress } from "@/lib/progress";
import { wasHereBefore } from "./earlier";

export interface ProgressExtras {
  mastery: MasteryOverviewResponse | null;
  briefs: DecisionBriefsResponse | null;
  /** True when the learner has recorded work from before the course was rewritten. */
  hasLegacyHistory: boolean;
}

export interface ProgressDataState {
  progress: Progress | null;
  contact: Contact;
  outline: Outline | null;
  extras: ProgressExtras | null;
  retry: () => void;
  refresh: () => void;
}

type ExtrasRequest = {
  id: number;
  background: boolean;
};

function parseMastery(raw: unknown): MasteryOverviewResponse | null {
  if (!isRecord(raw) || !Array.isArray(raw.due_for_refresh)) return null;
  return {
    evaluated_at: typeof raw.evaluated_at === "string" ? raw.evaluated_at : "",
    due_for_refresh: raw.due_for_refresh as MasteryOverviewResponse["due_for_refresh"],
  };
}

function parseBriefs(raw: unknown): DecisionBriefsResponse | null {
  if (!isRecord(raw) || !Array.isArray(raw.briefs)) return null;
  return {
    briefs: raw.briefs as DecisionBriefsResponse["briefs"],
  };
}

function hasLegacyRecords(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  if (!Array.isArray(raw.attempts) || !Array.isArray(raw.lessons)) return false;
  return wasHereBefore(raw as unknown as LegacyHistory);
}

/** Step titles and goals for every lesson. Retries quietly if the chunk fails to load. */
function useOutline(attempt: number): Outline | null {
  const [outline, setOutline] = useState<Outline | null>(null);

  useEffect(() => {
    if (outline !== null) return;
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      void loadOutline().then(
        (loaded) => {
          if (live) setOutline(loaded);
        },
        () => {
          if (live) again = setTimeout(load, 3000);
        },
      );
    };
    load();
    return () => {
      live = false;
      clearTimeout(again);
    };
  }, [attempt, outline]);

  return outline;
}

export function useProgressData(): ProgressDataState {
  const { user } = useDiversifiedAuth();
  const userId = user?.id ?? null;
  const { progress, contact, retry: retryProgress } = useProgress();

  const [outlineAttempt, setOutlineAttempt] = useState(0);
  const outline = useOutline(outlineAttempt);

  const [extrasState, setExtrasState] = useState<{
    userId: string | null;
    value: ProgressExtras | null;
  }>({ userId, value: null });
  const [extrasReq, setExtrasReq] = useState<ExtrasRequest>({ id: 0, background: false });

  // When contact recovers after an outage or sign-out, refresh secondary views automatically.
  const [prevContact, setPrevContact] = useState<Contact>(contact);
  const [recoveryEpoch, setRecoveryEpoch] = useState(0);
  if (prevContact !== contact) {
    setPrevContact(contact);
    if (contact === "known" && (prevContact === "lost" || prevContact === "signedOut")) {
      setRecoveryEpoch((n) => n + 1);
    }
  }

  const extras = extrasState.userId === userId ? extrasState.value : null;

  useEffect(() => {
    const controller = new AbortController();
    const ask = (path: string) =>
      bffGet<unknown>(path, { signal: controller.signal }).catch(() => null);

    void Promise.all([
      ask("/api/mastery"),
      ask("/api/labs/briefs"),
      ask("/api/course/history?limit=1"),
    ]).then(([rawMastery, rawBriefs, rawHistory]) => {
      if (controller.signal.aborted) return;
      const nextMastery = parseMastery(rawMastery);
      const nextBriefs = parseBriefs(rawBriefs);
      const nextLegacy = rawHistory !== null ? hasLegacyRecords(rawHistory) : null;
      const preserveOnFailure = extrasReq.background || recoveryEpoch > 0;

      setExtrasState((prev) => {
        const keep = preserveOnFailure && prev.userId === userId ? prev.value : null;
        return {
          userId,
          value: {
            mastery: nextMastery ?? keep?.mastery ?? null,
            briefs: nextBriefs ?? keep?.briefs ?? null,
            hasLegacyHistory: nextLegacy ?? keep?.hasLegacyHistory ?? false,
          },
        };
      });
    });

    return () => controller.abort();
  }, [extrasReq, recoveryEpoch, userId]);

  const refresh = useCallback(() => {
    setExtrasReq((current) => ({ id: current.id + 1, background: true }));
  }, []);

  const retry = useCallback(() => {
    retryProgress();
    setOutlineAttempt((n) => n + 1);
    setExtrasReq((current) => ({ id: current.id + 1, background: false }));
  }, [retryProgress]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [refresh]);

  return {
    progress,
    contact,
    outline,
    extras,
    retry,
    refresh,
  };
}
