"use client";

// "Unlock all lessons" preference for the account menu: fetched lazily (first
// menu open), toggled optimistically, reverted on failure. A successful change
// refreshes server data and announces itself via PREFERENCES_CHANGED_EVENT.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CurriculumOverviewResponse,
  CurriculumPreferencesResponse,
} from "@/generated/api";
import { bffErrorMessage, bffGet, bffPut } from "@/lib/bff";
import { dispatchPreferencesChanged, onPreferencesChanged } from "./preferencesEvent";

export interface UnlockAllPreference {
  /** null until the first successful load. */
  value: boolean | null;
  busy: boolean;
  /** Plain learner copy for the last failure, or null. */
  error: string | null;
  load: () => Promise<void>;
  toggle: () => Promise<void>;
}

/** `known` is the setting as the page last heard it from the backend, so a page that has it never fetches it again. */
export function useUnlockAllPreference(known: boolean | null = null): UnlockAllPreference {
  const router = useRouter();
  const [value, setValue] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valueRef = useRef<boolean | null>(null);
  const busyRef = useRef(false);
  const requestedRef = useRef(false);
  const versionRef = useRef(0);

  useEffect(() => {
    return onPreferencesChanged((detail) => {
      if (typeof detail?.unlock_all !== "boolean") return;
      versionRef.current += 1;
      requestedRef.current = true;
      valueRef.current = detail.unlock_all;
      setValue(detail.unlock_all);
      setError(null);
    });
  }, []);

  const load = useCallback(async () => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    const requestVersion = ++versionRef.current;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const data = await bffGet<Pick<CurriculumOverviewResponse, "unlock_all">>(
        "/api/curriculum",
      );
      if (versionRef.current === requestVersion) {
        valueRef.current = data.unlock_all;
        setValue(data.unlock_all);
      }
    } catch (err) {
      if (versionRef.current === requestVersion) {
        requestedRef.current = false; // try again on the next open
        setError(bffErrorMessage(err));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  const toggle = useCallback(async () => {
    const current = known ?? valueRef.current;
    if (current === null || busyRef.current) return;
    const next = !current;
    versionRef.current += 1;
    valueRef.current = next;
    busyRef.current = true;
    setValue(next);
    setBusy(true);
    setError(null);
    try {
      const saved = await bffPut<CurriculumPreferencesResponse>(
        "/api/curriculum/preferences",
        { unlock_all: next },
      );
      requestedRef.current = true;
      valueRef.current = saved.unlock_all;
      setValue(saved.unlock_all);
      router.refresh();
      dispatchPreferencesChanged({ unlock_all: saved.unlock_all });
    } catch (err) {
      valueRef.current = current;
      setValue(current);
      setError(bffErrorMessage(err));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [known, router]);

  return { value: busy ? value : (known ?? value), busy, error, load, toggle };
}
