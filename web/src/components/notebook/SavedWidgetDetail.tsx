"use client";

// Focused single-widget editor for Notebook Tab 1 (?tab=widgets&open={id}).
// Renders strictly ONE live <SceneView bare={true} /> inside <SceneErrorBoundary> with
// ZERO redundant metrics strip below it (SPEC-v4 Laws 5 & 9).
// Persists unsaved { title, note } in sessionStorage on 401 auth expiry (§10.5).

import { useCallback, useEffect, useId, useState } from "react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { LessonLink } from "@/components/lessons/LessonLink";
import { SceneErrorBoundary } from "@/components/scene/SceneErrorBoundary";
import { SceneView } from "@/components/scene/SceneView";
import { NOTEBOOK } from "@/copy/notebook";
import type { Scene } from "@/generated/lesson-steps";
import type {
  ControlPositionValue,
  CopySavedWidgetRequest,
  DeleteSavedWidgetResponse,
  SavedWidget,
  SaveWidgetResponse,
  UpdateSavedWidgetRequest,
} from "@/generated/saved-widgets";
import {
  bffDelete,
  bffGet,
  bffPatch,
  bffPost,
  isBffError,
  isSignedOut,
} from "@/lib/bff";
import { notebookHref, signInHref, stepHref } from "@/lib/links";
import { cleanControls, type Positions } from "@/lib/scene/state";

export const SAVED_WIDGET_DRAFT_PREFIX = "diversified:saved-widget-draft:";

export function savedWidgetDraftKey(savedWidgetId: string): string {
  return `${SAVED_WIDGET_DRAFT_PREFIX}${savedWidgetId}`;
}

interface SavedWidgetDraft {
  title: string;
  note: string;
}

function readDraft(savedWidgetId: string): SavedWidgetDraft | null {
  try {
    const raw = window.sessionStorage.getItem(savedWidgetDraftKey(savedWidgetId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as { title?: unknown }).title === "string" &&
      typeof (parsed as { note?: unknown }).note === "string"
    ) {
      return {
        title: (parsed as { title: string }).title,
        note: (parsed as { note: string }).note,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeDraft(savedWidgetId: string, draft: SavedWidgetDraft): void {
  try {
    window.sessionStorage.setItem(savedWidgetDraftKey(savedWidgetId), JSON.stringify(draft));
  } catch {
    // Storage may be unavailable in private browsing modes.
  }
}

function clearDraft(savedWidgetId: string): void {
  try {
    window.sessionStorage.removeItem(savedWidgetDraftKey(savedWidgetId));
  } catch {
    // Ignore storage failures.
  }
}

/** Convert SceneView positions to backend ControlPositionValue (boolean for switch, number for slider, string for pick). */
function normalizeWidgetPositions(
  scene: Scene,
  raw: Positions,
): Record<string, ControlPositionValue> {
  const cleaned = cleanControls(scene, raw);
  const out: Record<string, ControlPositionValue> = {};
  for (const control of scene.controls ?? []) {
    const value = cleaned[control.id];
    if (control.type === "switch") {
      out[control.id] = Boolean(value);
    } else if (control.type === "slider") {
      out[control.id] = typeof value === "number" ? value : control.start;
    } else {
      out[control.id] = typeof value === "string" ? value : control.start;
    }
  }
  return out;
}

function makeClientSaveId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sw-copy-${crypto.randomUUID()}`;
  }
  return `sw-copy-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isLimitReachedError(error: unknown): boolean {
  if (!isBffError(error) || error.status !== 409) return false;
  if (typeof error.detail === "object" && error.detail !== null) {
    const d = error.detail as { code?: unknown; error?: unknown };
    return d.code === "limit_reached" || d.error === "limit_reached";
  }
  return false;
}

export interface SavedWidgetDetailProps {
  savedWidgetId: string;
  onBack: () => void;
  onUpdated?: (widget: SavedWidget) => void;
  onCopied?: (widget: SavedWidget) => void;
  onRemoved: (savedWidgetId: string) => void;
}

export function SavedWidgetDetail({
  savedWidgetId,
  onBack,
  onUpdated,
  onCopied,
  onRemoved,
}: SavedWidgetDetailProps) {
  const titleInputId = useId();
  const noteInputId = useId();

  const [widget, setWidget] = useState<SavedWidget | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const requestKey = `${savedWidgetId}:${reloadNonce}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<"lost" | "notFound" | "signedOut" | null>(null);
  const loading = loadedKey !== requestKey;

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [positions, setPositions] = useState<Positions>({});

  const [draftRestoredNotice, setDraftRestoredNotice] = useState(false);
  const [signedOutWithDraft, setSignedOutWithDraft] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    bffGet<SavedWidget>(`/api/saved-widgets/${encodeURIComponent(savedWidgetId)}`, {
      signal: controller.signal,
    }).then(
      (loaded) => {
        if (controller.signal.aborted) return;
        setWidget(loaded);
        setLoadError(null);
        setStatusMessage(null);
        setActionError(null);
        setSignedOutWithDraft(false);
        setConfirmingRemove(false);
        const draft = readDraft(savedWidgetId);
        if (draft) {
          setTitle(draft.title);
          setNote(draft.note);
          setDraftRestoredNotice(true);
        } else {
          setTitle(loaded.title);
          setNote(loaded.note ?? "");
          setDraftRestoredNotice(false);
        }
        setPositions({ ...loaded.control_positions });
        setLoadedKey(requestKey);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (isSignedOut(error)) {
          setLoadError("signedOut");
        } else if (isBffError(error) && error.code === "not_found") {
          setLoadError("notFound");
        } else {
          setLoadError("lost");
        }
        setLoadedKey(requestKey);
      },
    );

    return () => controller.abort();
  }, [requestKey, savedWidgetId]);

  const handleSave = useCallback(async () => {
    if (!widget || saving) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setActionError(NOTEBOOK.widgets.titleRequired);
      return;
    }

    setSaving(true);
    setActionError(null);
    setStatusMessage(null);
    setSignedOutWithDraft(false);

    const trimmedNote = note.trim();
    const payload: UpdateSavedWidgetRequest = {
      title: trimmedTitle,
      ...(trimmedNote.length > 0 ? { note: trimmedNote } : { clear_note: true }),
      control_positions: normalizeWidgetPositions(widget.widget_spec, positions),
    };

    try {
      const updated = await bffPatch<SavedWidget>(
        `/api/saved-widgets/${encodeURIComponent(savedWidgetId)}`,
        payload,
      );
      clearDraft(savedWidgetId);
      setWidget(updated);
      setTitle(updated.title);
      setNote(updated.note ?? "");
      setPositions({ ...updated.control_positions });
      setDraftRestoredNotice(false);
      setStatusMessage(NOTEBOOK.widgets.savedStatus);
      onUpdated?.(updated);
    } catch (error: unknown) {
      if (isSignedOut(error)) {
        writeDraft(savedWidgetId, { title, note });
        setSignedOutWithDraft(true);
      } else {
        setActionError(isBffError(error) ? error.message : NOTEBOOK.widgets.saveError);
      }
    } finally {
      setSaving(false);
    }
  }, [note, onUpdated, positions, savedWidgetId, saving, title, widget]);

  const handleSaveCopy = useCallback(async () => {
    if (!widget || copying) return;
    setCopying(true);
    setActionError(null);
    setStatusMessage(null);
    setSignedOutWithDraft(false);

    const trimmedTitle = title.trim() || widget.title;
    const trimmedNote = note.trim();
    const payload: CopySavedWidgetRequest = {
      client_save_id: makeClientSaveId(),
      title: trimmedTitle,
      note: trimmedNote.length > 0 ? trimmedNote : null,
      control_positions: normalizeWidgetPositions(widget.widget_spec, positions),
    };

    try {
      const response = await bffPost<SaveWidgetResponse>(
        `/api/saved-widgets/${encodeURIComponent(savedWidgetId)}/copy`,
        payload,
      );
      clearDraft(savedWidgetId);
      setDraftRestoredNotice(false);
      setStatusMessage(NOTEBOOK.widgets.copiedStatus);
      onCopied?.(response.widget);
    } catch (error: unknown) {
      if (isSignedOut(error)) {
        writeDraft(savedWidgetId, { title, note });
        setSignedOutWithDraft(true);
      } else if (isLimitReachedError(error)) {
        setActionError(NOTEBOOK.widgets.limitReached);
      } else {
        setActionError(isBffError(error) ? error.message : NOTEBOOK.widgets.copyError);
      }
    } finally {
      setCopying(false);
    }
  }, [copying, note, onCopied, positions, savedWidgetId, title, widget]);

  const handleReset = useCallback(() => {
    if (!widget) return;
    clearDraft(savedWidgetId);
    setTitle(widget.title);
    setNote(widget.note ?? "");
    setPositions({ ...widget.control_positions });
    setDraftRestoredNotice(false);
    setSignedOutWithDraft(false);
    setActionError(null);
    setStatusMessage(NOTEBOOK.widgets.resetStatus);
  }, [savedWidgetId, widget]);

  const handleConfirmRemove = useCallback(async () => {
    if (removing) return;
    setRemoving(true);
    setActionError(null);
    try {
      await bffDelete<DeleteSavedWidgetResponse>(
        `/api/saved-widgets/${encodeURIComponent(savedWidgetId)}`,
      );
      clearDraft(savedWidgetId);
      onRemoved(savedWidgetId);
    } catch (error: unknown) {
      if (isBffError(error) && error.code === "not_found") {
        // Already removed in another tab or prior request: treat as cleanly removed.
        clearDraft(savedWidgetId);
        onRemoved(savedWidgetId);
        return;
      }
      if (isSignedOut(error)) {
        writeDraft(savedWidgetId, { title, note });
        setSignedOutWithDraft(true);
      } else {
        setActionError(isBffError(error) ? error.message : NOTEBOOK.widgets.removeError);
      }
      setRemoving(false);
    }
  }, [note, onRemoved, removing, savedWidgetId, title]);

  const returnToDetail = signInHref(notebookHref({ tab: "widgets", open: savedWidgetId }));

  return (
    <div data-testid="saved-widget-detail" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="lg-btn-ghost inline-flex min-h-[44px] items-center gap-1.5 px-2 text-[14px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          <span>{NOTEBOOK.widgets.backToAll}</span>
        </button>

        {widget ? (
          <LessonLink
            href={stepHref(widget.lesson_id, widget.step_index)}
            className="lg-btn-ghost inline-flex min-h-[44px] items-center gap-1.5 px-2 text-[14px] font-medium text-[var(--blue)] hover:text-[var(--blue-deep)]"
          >
            <span>{NOTEBOOK.widgets.openInLesson}</span>
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </LessonLink>
        ) : null}
      </div>

      {loadError === "signedOut" ? (
        <div data-signed-out="" className="lg-glass-card space-y-3 rounded-[16px] p-5">
          <p role="alert" className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
            {NOTEBOOK.widgets.signedOut}
          </p>
          <a
            href={returnToDetail}
            className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
          >
            {NOTEBOOK.widgets.signIn}
          </a>
        </div>
      ) : loadError === "notFound" ? (
        <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
          <p className="text-[14.5px] text-[var(--ink-2)]">{NOTEBOOK.widgets.notFound}</p>
          <button
            type="button"
            onClick={onBack}
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)]"
          >
            {NOTEBOOK.widgets.backToAll}
          </button>
        </div>
      ) : loading || !widget ? (
        loadError === "lost" ? (
          <div className="lg-glass-card space-y-3 rounded-[16px] p-5">
            <p role="alert" className="text-[14.5px] text-[var(--ink-2)]">
              {NOTEBOOK.widgets.loadError}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setReloadNonce((n) => n + 1);
              }}
              className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)]"
            >
              {NOTEBOOK.widgets.tryAgain}
            </button>
          </div>
        ) : (
          <div aria-busy="true" className="lg-glass-card rounded-[16px] p-5">
            <p role="status" className="text-[14.5px] text-[var(--ink-2)]">
              {NOTEBOOK.widgets.loading}
            </p>
          </div>
        )
      ) : (
        <>
          {/* Strictly ONE live <SceneView bare={true} /> — zero redundant metrics strip below */}
          <div className="lg-glass-card min-h-[300px] overflow-hidden rounded-[18px] p-2 sm:h-[460px] [&_.scene]:h-full [&_.scene-canvas]:min-h-[220px] sm:[&_.scene-canvas]:min-h-[320px]">
            <SceneErrorBoundary
              resetKey={widget.saved_widget_id}
              message={NOTEBOOK.widgets.widgetFallback}
              returnLabel={NOTEBOOK.widgets.retryDisplay}
            >
              <SceneView
                bare={true}
                scene={widget.widget_spec}
                positions={positions}
                onPositions={setPositions}
              />
            </SceneErrorBoundary>
          </div>

          {draftRestoredNotice ? (
            <p
              role="status"
              className="rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/75 px-3.5 py-2.5 text-[13.5px] text-[var(--ink-2)]"
            >
              {NOTEBOOK.widgets.draftRestored}
            </p>
          ) : null}

          {signedOutWithDraft ? (
            <div
              data-signed-out=""
              role="alert"
              className="lg-glass-card space-y-3 rounded-[14px] p-4"
            >
              <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
                {NOTEBOOK.widgets.signedOutWithDraft}
              </p>
              <a
                href={returnToDetail}
                className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium"
              >
                {NOTEBOOK.widgets.signIn}
              </a>
            </div>
          ) : null}

          <div className="lg-glass-card space-y-4 rounded-[16px] p-4 sm:p-5">
            <div className="space-y-1.5">
              <label
                htmlFor={titleInputId}
                className="block text-[13.5px] font-medium text-[var(--ink-2)]"
              >
                {NOTEBOOK.widgets.titleLabel}
              </label>
              <input
                id={titleInputId}
                type="text"
                maxLength={96}
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setStatusMessage(null);
                  setActionError(null);
                }}
                placeholder={NOTEBOOK.widgets.titlePlaceholder}
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/75 px-3.5 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={noteInputId}
                className="block text-[13.5px] font-medium text-[var(--ink-2)]"
              >
                {NOTEBOOK.widgets.noteLabel}
              </label>
              <textarea
                id={noteInputId}
                maxLength={500}
                rows={3}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  setStatusMessage(null);
                  setActionError(null);
                }}
                placeholder={NOTEBOOK.widgets.notePlaceholder}
                className="w-full rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/75 px-3.5 py-2.5 text-[14.5px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
              />
            </div>

            {actionError ? (
              <p role="alert" className="text-[13.5px] text-[var(--fin-risk-ink)]">
                {actionError}
              </p>
            ) : null}

            {statusMessage ? (
              <p role="status" aria-live="polite" className="text-[13.5px] text-[var(--fin-cash-ink)]">
                {statusMessage}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={saving || copying || removing}
                onClick={() => void handleSave()}
                className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium disabled:opacity-50"
              >
                {saving ? NOTEBOOK.widgets.saving : NOTEBOOK.widgets.saveChanges}
              </button>

              <button
                type="button"
                disabled={saving || copying || removing}
                onClick={() => void handleSaveCopy()}
                className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium text-[var(--ink)] disabled:opacity-50"
              >
                {copying ? NOTEBOOK.widgets.copying : NOTEBOOK.widgets.saveAsCopy}
              </button>

              <button
                type="button"
                disabled={saving || copying || removing}
                onClick={handleReset}
                className="lg-btn-ghost inline-flex min-h-[44px] items-center px-3.5 text-[14px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] disabled:opacity-50"
              >
                {NOTEBOOK.widgets.reset}
              </button>

              {!confirmingRemove ? (
                <button
                  type="button"
                  disabled={saving || copying || removing}
                  onClick={() => setConfirmingRemove(true)}
                  className="lg-btn-ghost ml-auto inline-flex min-h-[44px] items-center px-3.5 text-[14px] font-medium text-[var(--fin-risk-ink)] hover:underline disabled:opacity-50"
                >
                  {NOTEBOOK.widgets.remove}
                </button>
              ) : null}
            </div>

            {confirmingRemove ? (
              <div
                role="region"
                aria-label={NOTEBOOK.widgets.removePrompt}
                className="flex flex-wrap items-center justify-between gap-2 border-t lg-glass-divider pt-3"
              >
                <p className="text-[14px] font-medium text-[var(--ink)]">
                  {NOTEBOOK.widgets.removePrompt}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={removing}
                    onClick={() => void handleConfirmRemove()}
                    className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 text-[13.5px] font-semibold text-[var(--fin-risk-ink)] disabled:opacity-50"
                  >
                    {removing ? NOTEBOOK.widgets.removing : NOTEBOOK.widgets.confirmRemove}
                  </button>
                  <button
                    type="button"
                    disabled={removing}
                    onClick={() => setConfirmingRemove(false)}
                    className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[13.5px] font-medium text-[var(--ink)]"
                  >
                    {NOTEBOOK.widgets.cancel}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
