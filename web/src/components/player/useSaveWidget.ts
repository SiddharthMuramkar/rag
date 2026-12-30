"use client";

// Progressive widget saving for the Lesson Room (zero lucide-react, zero @/lib/cn).
// Sends only provenance and canonical control positions — never widget_spec or computed_outputs.
// Confirmation notice stays open until dismissed by Close, Escape, or step change (WCAG 2.2.1).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAYER } from "@/copy/player";
import type { Scene, StepNumber } from "@/generated/lesson-steps";
import type {
  ControlPositionValue,
  SavedWidget,
  SavedWidgetSourceKind,
  SaveWidgetRequest,
  SaveWidgetResponse,
  UpdateSavedWidgetRequest,
} from "@/generated/saved-widgets";
import { bffPatch, bffPost, isBffError, isSignedOut } from "@/lib/bff";
import { cleanControls, type Positions } from "@/lib/scene/state";

export interface SaveWidgetTarget {
  sourceKind: SavedWidgetSourceKind;
  lessonId: string;
  stepIndex: StepNumber;
  turnId: string | null;
  scene: Scene;
  positions: Positions;
}

export interface SavedNotice {
  savedWidgetId: string;
  deduped: boolean;
  note: string;
  noteOpen: boolean;
  noteStatus: "idle" | "saving" | "saved" | "error";
  noteError: string | null;
}

export interface SaveWidgetController {
  isSaved: boolean;
  saving: boolean;
  error: string | null;
  notice: SavedNotice | null;
  save: () => Promise<void>;
  openNote: () => void;
  setNoteDraft: (value: string) => void;
  saveNote: () => Promise<void>;
  dismissNotice: () => void;
}

export interface UseSaveWidgetOptions {
  /** Changing this key (e.g. moving to another lesson step) dismisses the confirmation bar. */
  resetKey: string | number;
  /** Disable window Escape dismissal while a modal overlay (e.g. SourcesSheet) is open. */
  escapeDisabled?: boolean;
}

function newClientSaveId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `save-${Date.now()}-${Math.round(performance.now())}`
  );
}

/**
 * Canonicalize control positions matching core/scene/snapshot.py::normalize_saved_positions:
 * switches -> boolean, sliders -> normalized finite number, picks -> option string.
 */
export function canonicalSavedPositions(
  scene: Scene,
  raw: Readonly<Positions> = {},
): Record<string, ControlPositionValue> {
  const cleaned = cleanControls(scene, raw);
  const out: Record<string, ControlPositionValue> = {};
  for (const control of scene.controls ?? []) {
    const value = cleaned[control.id];
    if (control.type === "switch") {
      out[control.id] = Boolean(value);
    } else if (control.type === "slider") {
      const num = typeof value === "number" && Number.isFinite(value) ? value : control.start;
      out[control.id] = Object.is(num, -0) ? 0 : num;
    } else {
      out[control.id] = typeof value === "string" ? value : control.start;
    }
  }
  return out;
}

/** Stable state fingerprint key for local dedupe tracking across control moves. */
export function savedStateKey(
  target: Pick<SaveWidgetTarget, "sourceKind" | "lessonId" | "stepIndex" | "turnId">,
  canonicalPositions: Readonly<Record<string, ControlPositionValue>>,
): string {
  const sortedPositions = Object.entries(canonicalPositions).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return JSON.stringify([
    target.sourceKind,
    target.lessonId,
    target.stepIndex,
    target.sourceKind === "breakdown_widget" ? target.turnId : null,
    sortedPositions,
  ]);
}

interface SavedRecord {
  savedWidgetId: string;
  note: string;
}

export function useSaveWidget(
  target: SaveWidgetTarget | null,
  { resetKey, escapeDisabled = false }: UseSaveWidgetOptions,
): SaveWidgetController {
  const [savedMap, setSavedMap] = useState<Record<string, SavedRecord>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<SavedNotice | null>(null);

  const clientIdsRef = useRef<Record<string, string>>({});
  const mountedRef = useRef(true);
  const resetKeyRef = useRef(resetKey);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Dismiss notice and transient errors strictly on step change.
  useEffect(() => {
    if (resetKeyRef.current === resetKey) return;
    resetKeyRef.current = resetKey;
    setNotice(null);
    setError(null);
  }, [resetKey]);

  // WCAG 2.2.1: zero auto-dismiss timer. Dismiss on Escape unless a modal sheet owns Escape.
  useEffect(() => {
    if (!notice || escapeDisabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setNotice(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [notice, escapeDisabled]);

  const canonicalPositions = useMemo(
    () => (target ? canonicalSavedPositions(target.scene, target.positions) : {}),
    [target],
  );

  const currentKey = useMemo(
    () => (target ? savedStateKey(target, canonicalPositions) : null),
    [target, canonicalPositions],
  );

  const existingRecord = currentKey ? savedMap[currentKey] : undefined;
  const isSaved = Boolean(existingRecord);

  const save = useCallback(async () => {
    if (!target || !currentKey || saving) return;
    if (target.sourceKind === "breakdown_widget" && !target.turnId) return;

    setError(null);

    const existing = savedMap[currentKey];
    if (existing) {
      setNotice({
        savedWidgetId: existing.savedWidgetId,
        deduped: true,
        note: existing.note,
        noteOpen: false,
        noteStatus: "idle",
        noteError: null,
      });
      return;
    }

    const clientSaveId = (clientIdsRef.current[currentKey] ??= newClientSaveId());
    const body: SaveWidgetRequest = {
      client_save_id: clientSaveId,
      source_kind: target.sourceKind,
      lesson_id: target.lessonId,
      step_index: target.stepIndex,
      turn_id: target.sourceKind === "breakdown_widget" ? target.turnId : null,
      control_positions: canonicalPositions,
    };

    setSaving(true);
    try {
      const res = await bffPost<SaveWidgetResponse>("/api/saved-widgets", body);
      if (!mountedRef.current) return;
      const widget = res.widget;
      const note = widget.note ?? "";
      setSavedMap((prev) => ({
        ...prev,
        [currentKey]: { savedWidgetId: widget.saved_widget_id, note },
      }));
      setNotice({
        savedWidgetId: widget.saved_widget_id,
        deduped: res.deduped,
        note,
        noteOpen: false,
        noteStatus: "idle",
        noteError: null,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      if (isSignedOut(err)) return;
      if (isBffError(err) && err.status === 409) {
        setError(PLAYER.saveLimitReached);
      } else {
        setError(PLAYER.saveFailed);
      }
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [target, currentKey, saving, savedMap, canonicalPositions]);

  const openNote = useCallback(() => {
    setNotice((prev) =>
      prev ? { ...prev, noteOpen: true, noteStatus: "idle", noteError: null } : prev,
    );
  }, []);

  const setNoteDraft = useCallback((value: string) => {
    setNotice((prev) =>
      prev ? { ...prev, note: value, noteStatus: "idle", noteError: null } : prev,
    );
  }, []);

  const saveNote = useCallback(async () => {
    if (!notice || notice.noteStatus === "saving") return;
    const savedWidgetId = notice.savedWidgetId;
    const trimmed = notice.note.trim();
    const payload: UpdateSavedWidgetRequest = trimmed
      ? { note: trimmed }
      : { clear_note: true };

    setNotice((prev) =>
      prev && prev.savedWidgetId === savedWidgetId
        ? { ...prev, noteStatus: "saving", noteError: null }
        : prev,
    );
    try {
      const updated = await bffPatch<SavedWidget>(
        `/api/saved-widgets/${encodeURIComponent(savedWidgetId)}`,
        payload,
      );
      if (!mountedRef.current) return;
      const savedNote = updated.note ?? "";
      setSavedMap((prev) => {
        const next: Record<string, SavedRecord> = { ...prev };
        for (const [k, rec] of Object.entries(next)) {
          if (rec.savedWidgetId === savedWidgetId) {
            next[k] = { ...rec, note: savedNote };
          }
        }
        return next;
      });
      setNotice((prev) =>
        prev && prev.savedWidgetId === savedWidgetId
          ? {
              ...prev,
              note: savedNote,
              noteOpen: false,
              noteStatus: "saved",
              noteError: null,
            }
          : prev,
      );
    } catch (err) {
      if (!mountedRef.current) return;
      if (isSignedOut(err)) return;
      setNotice((prev) =>
        prev && prev.savedWidgetId === savedWidgetId
          ? { ...prev, noteStatus: "error", noteError: PLAYER.noteFailed }
          : prev,
      );
    }
  }, [notice]);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  return useMemo(
    () => ({
      isSaved,
      saving,
      error,
      notice,
      save,
      openNote,
      setNoteDraft,
      saveNote,
      dismissNotice,
    }),
    [isSaved, saving, error, notice, save, openNote, setNoteDraft, saveNote, dismissNotice],
  );
}
