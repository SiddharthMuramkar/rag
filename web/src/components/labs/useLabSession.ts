"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AnchorCompanySelection,
  DecisionBrief,
  LabListResponse,
  LabPhase1Inputs,
  LabWorkspaceView,
} from "@/generated/api";
import type { Paragraph } from "@/generated/domain";
import type { VisualSurfaceSnapshot } from "@/generated/visuals";
import { bffErrorMessage, bffGet, bffPost, bffPostStream, isBffError } from "@/lib/bff";

export type LabLoadStage = "loading" | "locked" | "onboarding" | "ready" | "error";

export interface LabPendingStream {
  learnerMessage: string;
  status: string;
  paragraphs: Paragraph[];
  visual: VisualSurfaceSnapshot | null;
}

export interface UseLabSessionResult {
  stage: LabLoadStage;
  catalog: LabListResponse | null;
  workspace: LabWorkspaceView | null;
  lockedReason: string | null;
  loadError: string | null;
  actionError: string | null;
  busy: boolean;
  streaming: boolean;
  pendingStream: LabPendingStream | null;
  pickerOpen: boolean;
  openAnchorPicker: () => void;
  closeAnchorPicker: () => void;
  selectAnchor: (ticker: string) => Promise<void>;
  skipLab: () => Promise<DecisionBrief | null>;
  saveCheckpoint: (inputs: LabPhase1Inputs) => Promise<void>;
  reopenPhase1: () => Promise<void>;
  commitBrief: (inputs: LabPhase1Inputs) => Promise<void>;
  sendTurn: (message: string) => Promise<void>;
  retry: () => void;
}

function extractUserError(error: unknown): string {
  if (isBffError(error) && error.code === "bad_request") {
    const detail = error.detail;
    if (
      typeof detail === "object" &&
      detail !== null &&
      "message" in detail &&
      typeof (detail as { message: unknown }).message === "string"
    ) {
      return (detail as { message: string }).message;
    }
  }
  return bffErrorMessage(error);
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function useLabSession(labId: string): UseLabSessionResult {
  const [stage, setStage] = useState<LabLoadStage>("loading");
  const [catalog, setCatalog] = useState<LabListResponse | null>(null);
  const [workspace, setWorkspace] = useState<LabWorkspaceView | null>(null);
  const [lockedReason, setLockedReason] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [pendingStream, setPendingStream] = useState<LabPendingStream | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const streamAbortRef = useRef<AbortController | null>(null);

  const loadLab = useCallback(
    async (signal?: AbortSignal) => {
      setStage("loading");
      setLoadError(null);
      setActionError(null);
      try {
        const list = await bffGet<LabListResponse>("/api/labs", { signal });
        if (signal?.aborted) return;
        setCatalog(list);

        const entry = list.labs.find((item) => item.lab.lab_id === labId);
        if (!entry) {
          setLoadError("We could not find that real-world lab.");
          setStage("error");
          return;
        }
        if (!entry.unlocked) {
          setLockedReason(entry.locked_reason ?? "Finish Lesson 1.04a to open this lab.");
          setStage("locked");
          return;
        }
        if (!list.anchor) {
          setWorkspace(null);
          setStage("onboarding");
          return;
        }

        const ws = await bffPost<LabWorkspaceView>(
          `/api/labs/${encodeURIComponent(labId)}/start`,
          undefined,
          { signal },
        );
        if (signal?.aborted) return;
        setWorkspace(ws);
        setPickerOpen(false);
        setStage("ready");
      } catch (err) {
        if (signal?.aborted) return;
        if (isBffError(err) && err.code === "lesson_locked") {
          const detail = err.detail;
          const msg =
            isObjectRecord(detail) && typeof detail.message === "string"
              ? detail.message
              : "Finish Lesson 1.04a to open this lab.";
          setLockedReason(msg);
          setStage("locked");
          return;
        }
        setLoadError(extractUserError(err));
        setStage("error");
      }
    },
    [labId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLab(controller.signal);
    return () => {
      controller.abort();
      streamAbortRef.current?.abort();
    };
  }, [loadLab, reloadNonce]);

  const selectAnchor = useCallback(
    async (ticker: string) => {
      setBusy(true);
      setActionError(null);
      try {
        await bffPost<AnchorCompanySelection>("/api/labs/anchor", { ticker });
        const [updatedList, ws] = await Promise.all([
          bffGet<LabListResponse>("/api/labs"),
          bffPost<LabWorkspaceView>(`/api/labs/${encodeURIComponent(labId)}/start`),
        ]);
        setCatalog(updatedList);
        setWorkspace(ws);
        setPickerOpen(false);
        setStage("ready");
      } catch (err) {
        setActionError(extractUserError(err));
      } finally {
        setBusy(false);
      }
    },
    [labId],
  );

  const skipLab = useCallback(async (): Promise<DecisionBrief | null> => {
    setBusy(true);
    setActionError(null);
    try {
      if (!catalog?.anchor) return null;
      const brief = await bffPost<DecisionBrief>(
        `/api/labs/${encodeURIComponent(labId)}/skip`,
        {},
      );
      return brief;
    } catch (err) {
      setActionError(extractUserError(err));
      return null;
    } finally {
      setBusy(false);
    }
  }, [catalog?.anchor, labId]);

  const saveCheckpoint = useCallback(
    async (inputs: LabPhase1Inputs) => {
      setBusy(true);
      setActionError(null);
      try {
        const ws = await bffPost<LabWorkspaceView>(
          `/api/labs/${encodeURIComponent(labId)}/checkpoint`,
          { inputs },
        );
        setWorkspace(ws);
      } catch (err) {
        setActionError(extractUserError(err));
      } finally {
        setBusy(false);
      }
    },
    [labId],
  );

  const reopenPhase1 = useCallback(async () => {
    setBusy(true);
    setActionError(null);
    try {
      const ws = await bffPost<LabWorkspaceView>(
        `/api/labs/${encodeURIComponent(labId)}/checkpoint`,
        { reopen_phase1: true },
      );
      setWorkspace(ws);
    } catch (err) {
      setActionError(extractUserError(err));
    } finally {
      setBusy(false);
    }
  }, [labId]);

  const commitBrief = useCallback(
    async (inputs: LabPhase1Inputs) => {
      setBusy(true);
      setActionError(null);
      try {
        const ws = await bffPost<LabWorkspaceView>(
          `/api/labs/${encodeURIComponent(labId)}/commit`,
          { inputs },
        );
        setWorkspace(ws);
      } catch (err) {
        setActionError(extractUserError(err));
      } finally {
        setBusy(false);
      }
    },
    [labId],
  );

  const sendTurn = useCallback(
    async (message: string) => {
      const trimmed = message.trim();
      if (!trimmed || streaming) return;

      streamAbortRef.current?.abort();
      const controller = new AbortController();
      streamAbortRef.current = controller;

      setStreaming(true);
      setActionError(null);
      setPendingStream({
        learnerMessage: trimmed,
        status: "Reviewing your response against the filing…",
        paragraphs: [],
        visual: null,
      });

      let receivedFinal = false;
      try {
        await bffPostStream(
          `/api/labs/${encodeURIComponent(labId)}/turn/stream`,
          { message: trimmed },
          {
            signal: controller.signal,
            onEvent: (event, data) => {
              if (event === "ack") {
                return;
              }
              if (event === "status" && isObjectRecord(data) && typeof data.status === "string") {
                const statusText = data.status;
                setPendingStream((prev) => (prev ? { ...prev, status: statusText } : prev));
                return;
              }
              if (event === "visual" && isObjectRecord(data)) {
                setPendingStream((prev) =>
                  prev ? { ...prev, visual: data as unknown as VisualSurfaceSnapshot } : prev,
                );
                return;
              }
              if (event === "delta" && isObjectRecord(data) && Array.isArray(data.paragraphs)) {
                const nextParagraphs = data.paragraphs as Paragraph[];
                setPendingStream((prev) =>
                  prev ? { ...prev, paragraphs: nextParagraphs } : prev,
                );
                return;
              }
              if (event === "reset") {
                const resetStatus =
                  isObjectRecord(data) && typeof data.status === "string"
                    ? data.status
                    : "Refining the explanation…";
                setPendingStream((prev) =>
                  prev ? { ...prev, status: resetStatus, paragraphs: [] } : prev,
                );
                return;
              }
              if (event === "error") {
                const errMsg =
                  isObjectRecord(data) && typeof data.message === "string"
                    ? data.message
                    : "Could not finish that response. Please try again.";
                setActionError(errMsg);
                return;
              }
              if (event === "final" && isObjectRecord(data)) {
                receivedFinal = true;
                setWorkspace(data as unknown as LabWorkspaceView);
              }
            },
          },
        );
        if (!receivedFinal && !controller.signal.aborted) {
          setActionError("The response ended unexpectedly. Please try again.");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setActionError(extractUserError(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setStreaming(false);
          setPendingStream(null);
        }
      }
    },
    [labId, streaming],
  );

  const retry = useCallback(() => {
    setReloadNonce((n) => n + 1);
  }, []);

  const openAnchorPicker = useCallback(() => {
    setActionError(null);
    setPickerOpen(true);
  }, []);

  const closeAnchorPicker = useCallback(() => {
    setActionError(null);
    setPickerOpen(false);
  }, []);

  return {
    stage,
    catalog,
    workspace,
    lockedReason,
    loadError,
    actionError,
    busy,
    streaming,
    pendingStream,
    pickerOpen,
    openAnchorPicker,
    closeAnchorPicker,
    selectAnchor,
    skipLab,
    saveCheckpoint,
    reopenPhase1,
    commitBrief,
    sendTurn,
    retry,
  };
}
