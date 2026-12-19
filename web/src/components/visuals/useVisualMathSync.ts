"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FinanceComputeRequest } from "@/generated/api";
import type { DataModelEntry, DataModelValue } from "@/generated/visuals";
import { flattenComputedEntries, inputsRecordToParams } from "./financeSync";
import { isComputedPath } from "./pointer";
import { extractInputsRecord } from "./reducer";

export type LocalVisualCalculator = (
  inputs: Readonly<Record<string, DataModelValue>>,
  dataModel: ReadonlyMap<string, DataModelValue>,
  surfaceId: string | null,
) => DataModelEntry[] | null;

export interface RemoteComputeConfig {
  /** Authoritative backend operation name matching `FinanceComputeRequest.operation`. */
  operation?: FinanceComputeRequest["operation"];
  /** Alias for operation name when resolving custom local registry calculators. */
  calculator?: string;
  /** Static non-slider parameters merged underneath `/inputs/*` values in `params`. */
  baseParams?: Record<string, unknown>;
  /** Optional unit scale forwarded in `FinanceComputeRequest.unit_scale`. */
  unitScale?: string | null;
  /** Override endpoint (defaults to BFF proxy for POST /api/finance/compute). */
  endpoint?: string;
  /** Debounce window in milliseconds before firing the RPC (default 150 ms). */
  debounceMs?: number;
  /** Optional static metadata forwarded alongside params (legacy alias for `baseParams`). */
  extraParams?: Record<string, unknown>;
  /** Optional transformer applied to merged `params` before posting. */
  mapParams?: (
    params: Record<string, unknown>,
    inputs: Readonly<Record<string, DataModelValue>>,
  ) => Record<string, unknown>;
  /** Optional full request-body adapter overriding the default `FinanceComputeRequest` shape. */
  mapRequestBody?: (payload: {
    operation: string;
    calculator: string;
    surface_id: string | null;
    inputs: Record<string, DataModelValue>;
    params: Record<string, unknown>;
    unit_scale: string | null;
  }) => unknown;
  /** Optional adapter normalizing a custom backend payload into `/computed/*` DataModelEntry[]. */
  mapResponse?: (payload: unknown) => DataModelEntry[];
}

export interface UseVisualMathSyncOptions {
  surfaceId: string | null;
  localCalculator?: LocalVisualCalculator;
  remoteCompute?: RemoteComputeConfig;
  onComputedEntries: (entries: DataModelEntry[]) => void;
}

export interface UseVisualMathSyncResult {
  recompute: (nextDataModel: ReadonlyMap<string, DataModelValue>) => DataModelEntry[] | null;
  cancelPending: () => void;
  isComputing: boolean;
  computeError: string | null;
}

export const DEFAULT_FINANCE_COMPUTE_ENDPOINT = "/api/bff/api/finance/compute";
export const DEFAULT_COMPUTE_DEBOUNCE_MS = 150;

const LOCAL_CALCULATOR_REGISTRY = new Map<string, LocalVisualCalculator>();

/** Register a parity-tested local TypeScript calculator keyed by operation or surface name. */
export function registerLocalVisualCalculator(
  key: string,
  calculator: LocalVisualCalculator,
): void {
  LOCAL_CALCULATOR_REGISTRY.set(key, calculator);
}

/** Look up a registered local TypeScript calculator by key. */
export function getLocalVisualCalculator(key: string): LocalVisualCalculator | undefined {
  return LOCAL_CALCULATOR_REGISTRY.get(key);
}

/** Remove all registered local calculators (useful for isolated tests). */
export function clearLocalVisualCalculators(): void {
  LOCAL_CALCULATOR_REGISTRY.clear();
}

function filterComputedEntries(raw: unknown): DataModelEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is DataModelEntry =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as DataModelEntry).path === "string" &&
      isComputedPath((entry as DataModelEntry).path),
  );
}

function normalizeServerEntries(payload: unknown): DataModelEntry[] {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;

  // 1. Authoritative FinanceComputeResponse.computed_entries (#89)
  if (Array.isArray(record.computed_entries)) {
    return filterComputedEntries(record.computed_entries);
  }

  // 2. Alternate array envelope `{ entries: DataModelEntry[] }`
  if (Array.isArray(record.entries)) {
    return filterComputedEntries(record.entries);
  }

  // 3. Flat or nested result object `{ computed | outputs | result }`
  const flatSource =
    (record.computed && typeof record.computed === "object" ? record.computed : null) ??
    (record.outputs && typeof record.outputs === "object" ? record.outputs : null) ??
    (record.result && typeof record.result === "object" ? record.result : null);

  if (flatSource) {
    return flattenComputedEntries(flatSource as Record<string, unknown>, "/computed");
  }

  return [];
}

async function readComputeError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; message?: unknown };
    if (typeof body.detail === "string" && body.detail.trim()) return body.detail;
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      const first = body.detail[0] as { msg?: unknown };
      if (typeof first?.msg === "string" && first.msg.trim()) {
        return first.msg;
      }
    }
    if (typeof body.message === "string" && body.message.trim()) return body.message;
  } catch {
    // Fall back to HTTP status.
  }
  return `Calculation failed (HTTP ${response.status}).`;
}

/**
 * Dual-mode math sync hook for A2UI Visual surfaces:
 * 1. Runs parity-tested local TypeScript calculators synchronously (0 ms, 60 fps, zero network calls).
 * 2. Falls back to debounced (~150 ms) non-LLM `POST /api/bff/api/finance/compute` RPC matching
 *    `FinanceComputeRequest` / `FinanceComputeResponse`, with `AbortController` cancellation,
 *    sequence gating, and React 19 `<Activity mode="hidden">` cleanup.
 */
export function useVisualMathSync({
  surfaceId,
  localCalculator,
  remoteCompute,
  onComputedEntries,
}: UseVisualMathSyncOptions): UseVisualMathSyncResult {
  const [isComputing, setIsComputing] = useState(false);
  const [computeError, setComputeError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const activeRef = useRef(true);
  const onComputedRef = useRef(onComputedEntries);

  useEffect(() => {
    onComputedRef.current = onComputedEntries;
  }, [onComputedEntries]);

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  // Re-arm activeRef on mount / React 19 <Activity mode="visible"> restore and abort on hide/unmount.
  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      seqRef.current += 1;
      cancelPending();
    };
  }, [cancelPending, surfaceId]);

  const recompute = useCallback(
    (nextDataModel: ReadonlyMap<string, DataModelValue>): DataModelEntry[] | null => {
      const inputs = extractInputsRecord(nextDataModel);
      const opKey = remoteCompute?.operation ?? remoteCompute?.calculator;

      // 1. Local-first synchronous path (60 fps, zero network calls)
      const resolvedLocal =
        localCalculator ??
        (opKey ? LOCAL_CALCULATOR_REGISTRY.get(opKey) : undefined) ??
        (surfaceId ? LOCAL_CALCULATOR_REGISTRY.get(surfaceId) : undefined);

      if (resolvedLocal) {
        const localEntries = resolvedLocal(inputs, nextDataModel, surfaceId);
        if (localEntries !== null) {
          cancelPending();
          setIsComputing(false);
          setComputeError(null);
          onComputedRef.current(localEntries);
          return localEntries;
        }
      }

      // 2. Debounced non-LLM server RPC fallback
      if (!remoteCompute || !opKey) return null;

      cancelPending();
      const seq = ++seqRef.current;
      const debounceMs = remoteCompute.debounceMs ?? DEFAULT_COMPUTE_DEBOUNCE_MS;
      const endpoint = remoteCompute.endpoint ?? DEFAULT_FINANCE_COMPUTE_ENDPOINT;

      setIsComputing(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (!activeRef.current || seq !== seqRef.current) return;

        const controller = new AbortController();
        abortRef.current = controller;

        const mergedBase =
          remoteCompute.baseParams || remoteCompute.extraParams
            ? { ...(remoteCompute.extraParams ?? {}), ...(remoteCompute.baseParams ?? {}) }
            : undefined;
        const baseMergedParams = inputsRecordToParams(inputs, mergedBase);
        const params = remoteCompute.mapParams
          ? remoteCompute.mapParams(baseMergedParams, inputs)
          : baseMergedParams;

        const bodyPayload = remoteCompute.mapRequestBody
          ? remoteCompute.mapRequestBody({
              operation: opKey,
              calculator: opKey,
              surface_id: surfaceId,
              inputs,
              params,
              unit_scale: remoteCompute.unitScale ?? null,
            })
          : {
              operation: opKey,
              params,
              ...(remoteCompute.unitScale ? { unit_scale: remoteCompute.unitScale } : {}),
            };

        void (async () => {
          try {
            const response = await fetch(endpoint, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(bodyPayload),
              signal: controller.signal,
            });
            if (!activeRef.current || seq !== seqRef.current) return;

            if (!response.ok) {
              const message = await readComputeError(response);
              if (!activeRef.current || seq !== seqRef.current) return;
              setComputeError(message);
              setIsComputing(false);
              return;
            }

            const json: unknown = await response.json();
            if (!activeRef.current || seq !== seqRef.current) return;

            const entries = remoteCompute.mapResponse
              ? remoteCompute.mapResponse(json)
              : normalizeServerEntries(json);
            setComputeError(null);
            setIsComputing(false);
            onComputedRef.current(entries);
          } catch (err) {
            if (!activeRef.current || seq !== seqRef.current) return;
            if (err instanceof Error && err.name === "AbortError") return;
            setComputeError(err instanceof Error ? err.message : "Calculation request failed.");
            setIsComputing(false);
          }
        })();
      }, debounceMs);
      return null;
    },
    [cancelPending, localCalculator, remoteCompute, surfaceId],
  );

  return { recompute, cancelPending, isComputing, computeError };
}
