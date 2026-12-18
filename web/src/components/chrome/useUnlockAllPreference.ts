"use client";

// "Unlock all lessons" preference for the account menu: fetched lazily (first
// menu open), toggled optimistically, reverted on failure. A successful change
// refreshes server data and announces itself via PREFERENCES_CHANGED_EVENT.

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CurriculumOverviewResponse,
  CurriculumPreferencesResponse,
} from "@/generated/api";
import { bffErrorMessage, bffGet, bffPut } from "@/lib/bff";
import { dispatchPreferencesChanged } from "./preferencesEvent";

export interface UnlockAllPreference {
  /** null until the first successful load. */
  value: boolean | null;
  busy: boolean;
  /** Plain learner copy for the last failure, or null. */
  error: string | null;
  load: () => Promise<void>;
  toggle: () => Promise<void>;
}

export function useUnlockAllPreference(): UnlockAllPreference {
  const router = useRouter();
  const [value, setValue] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestedRef = useRef(false);

  const load = useCallback(async () => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await bffGet<Pick<CurriculumOverviewResponse, "unlock_all">>(
        "/api/curriculum",
      );
      setValue(data.unlock_all);
    } catch (err) {
      requestedRef.current = false; // try again on the next open
      setError(bffErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  const toggle = useCallback(async () => {
    if (value === null || busy) return;
    const next = !value;
    setValue(next);
    setBusy(true);
    setError(null);
    try {
      const saved = await bffPut<CurriculumPreferencesResponse>(
        "/api/curriculum/preferences",
        { unlock_all: next },
      );
      setValue(saved.unlock_all);
      router.refresh();
      dispatchPreferencesChanged({ unlock_all: saved.unlock_all });
    } catch (err) {
      setValue(!next);
      setError(bffErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [busy, router, value]);

  return { value, busy, error, load, toggle };
}
