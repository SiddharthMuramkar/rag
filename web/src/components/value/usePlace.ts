"use client";

// Which business and which step are part of the address, so the phone's Back button goes back a step instead of leaving
// the page, and a reload comes back to the same place.

import { useCallback, useSyncExternalStore } from "react";

export interface Place {
  /** A business of their own, or the clinic. */
  mine: boolean;
  /** 0 to 3. */
  step: number;
}

const watching = new Set<() => void>();

function watch(tell: () => void): () => void {
  watching.add(tell);
  window.addEventListener("popstate", tell);
  return () => {
    watching.delete(tell);
    window.removeEventListener("popstate", tell);
  };
}

const stepIn = (value: string | null): number => Math.min(Math.max(Math.trunc(Number(value)) || 1, 1), 4) - 1;

function placeIn(search: string): Place {
  const query = new URLSearchParams(search);
  return query.has("own") ? { mine: true, step: stepIn(query.get("own")) } : { mine: false, step: stepIn(query.get("step")) };
}

const addressOf = ({ mine, step }: Place): string => (mine ? `?own=${step + 1}` : step > 0 ? `?step=${step + 1}` : window.location.pathname);

export function usePlace(): [Place, (to: Place) => void] {
  const search = useSyncExternalStore(watch, () => window.location.search, () => "");
  const go = useCallback((to: Place) => {
    window.history.pushState(null, "", addressOf(to));
    for (const tell of watching) tell();
  }, []);
  return [placeIn(search), go];
}
