"use client";

// Loads the two read-only views /progress needs, in parallel, through the BFF.
// Errors become plain sentences (bffErrorMessage) with a reload.

import { useCallback, useEffect, useRef, useState } from "react";
import type { CurriculumOverviewResponse, MasteryOverviewResponse } from "@/generated/api";
import { bffErrorMessage, bffGet } from "@/lib/bff";

export type ProgressData = {
  curriculum: CurriculumOverviewResponse;
  mastery: MasteryOverviewResponse;
};

export type ProgressState = {
  data: ProgressData | null;
  error: string | null;
  reload: () => void;
  refresh: () => void;
};

type FetchRequest = {
  id: number;
  background: boolean;
};

export function useProgressData(): ProgressState {
  const [data, setData] = useState<ProgressData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<FetchRequest>({ id: 0, background: false });
  const dataRef = useRef<ProgressData | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const init = { signal: controller.signal };
    Promise.all([
      bffGet<CurriculumOverviewResponse>("/api/curriculum", init),
      bffGet<MasteryOverviewResponse>("/api/mastery", init),
    ]).then(
      ([curriculum, mastery]) => {
        if (controller.signal.aborted) return;
        const next = { curriculum, mastery };
        dataRef.current = next;
        setData(next);
        setError(null);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        if (request.background && dataRef.current !== null) return;
        dataRef.current = null;
        setData(null);
        setError(bffErrorMessage(err));
      },
    );
    return () => controller.abort();
  }, [request]);

  const reload = useCallback(() => {
    dataRef.current = null;
    setError(null);
    setData(null);
    setRequest((current) => ({ id: current.id + 1, background: false }));
  }, []);

  const refresh = useCallback(() => {
    setRequest((current) => ({ id: current.id + 1, background: true }));
  }, []);

  return { data, error, reload, refresh };
}
