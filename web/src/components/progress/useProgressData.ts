"use client";

// Loads the two read-only views /progress needs, in parallel, through the BFF.
// Errors become plain sentences (bffErrorMessage) with a reload.

import { useCallback, useEffect, useState } from "react";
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
};

export function useProgressData(): ProgressState {
  const [data, setData] = useState<ProgressData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const init = { signal: controller.signal };
    Promise.all([
      bffGet<CurriculumOverviewResponse>("/api/curriculum", init),
      bffGet<MasteryOverviewResponse>("/api/mastery", init),
    ]).then(
      ([curriculum, mastery]) => {
        if (controller.signal.aborted) return;
        setData({ curriculum, mastery });
        setError(null);
      },
      (err: unknown) => {
        if (controller.signal.aborted) return;
        setData(null);
        setError(bffErrorMessage(err));
      },
    );
    return () => controller.abort();
  }, [revision]);

  const reload = useCallback(() => {
    setError(null);
    setData(null);
    setRevision((value) => value + 1);
  }, []);

  return { data, error, reload };
}
