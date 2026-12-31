"use client";

// Tap-only active recall card for the Formula Vault and Worth Another Look.
// Supports all 5 deterministic recall stages (discriminate, cloze, parsons, trap, transfer),
// the "Show me the formula" escape hatch, and calm 409 cycle_already_completed recovery.
// Zero text typing, zero timers, zero scores, zero celebratory banners.

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { SceneErrorBoundary } from "@/components/scene/SceneErrorBoundary";
import { SceneView } from "@/components/scene/SceneView";
import { NOTEBOOK } from "@/copy/notebook";
import type {
  FormulaRecallPrompt,
  FormulaRecallResult,
  FormulaRecallStage,
  FormulaRecallSubmitRequest,
} from "@/generated/api";
import { bffGet, bffPost, isBffError } from "@/lib/bff";
import { cn } from "@/lib/cn";
import { companyName } from "@/lib/curriculum/practiceLabs";

export interface FormulaRecallCardProps {
  formulaId: string;
  formulaName?: string;
  formulaExpression?: string;
  /** Requested stage (`auto` lets the backend pick based on recall state & misconceptions). */
  initialStage?: FormulaRecallStage | "auto";
  onCompleted?: (result: FormulaRecallResult) => void;
  onClose?: () => void;
  className?: string;
}

function makeClientAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `recall-${crypto.randomUUID()}`;
  }
  return `recall-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isConflictReloadError(error: unknown): boolean {
  if (!isBffError(error) || error.status !== 409) return false;
  if (typeof error.detail === "object" && error.detail !== null && "error" in error.detail) {
    const code = (error.detail as { error: unknown }).error;
    return code === "cycle_already_completed" || code === "prompt_stale";
  }
  return true;
}

/** Splits a formula frame like `[___] = [___] + [___]` around `[___]` slots. */
function splitFrameParts(frame: string | null, slotCount: number): string[] {
  if (frame && frame.includes("[___]")) {
    return frame.split("[___]");
  }
  // Fallback: render `slotCount` slots separated by spaces.
  return Array.from({ length: slotCount + 1 }, () => "");
}

export function FormulaRecallCard({
  formulaId,
  formulaName,
  formulaExpression,
  initialStage = "auto",
  onCompleted,
  onClose,
  className,
}: FormulaRecallCardProps) {
  const headingId = useId();
  const [reloadNonce, setReloadNonce] = useState(0);
  const [requestedStage, setRequestedStage] = useState<FormulaRecallStage | "auto">(initialStage);
  const requestKey = `${formulaId}:${requestedStage}:${reloadNonce}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<FormulaRecallPrompt | null>(null);
  const [attemptId, setAttemptId] = useState<string>(makeClientAttemptId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [result, setResult] = useState<FormulaRecallResult | null>(null);
  const loading = loadedKey !== requestKey;

  // Stage-specific tap state
  const [placedTileIndices, setPlacedTileIndices] = useState<(number | null)[]>([]);
  const [parsonsAnnouncement, setParsonsAnnouncement] = useState("");
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [selectedFixId, setSelectedFixId] = useState<string | null>(null);
  const [activeChoiceId, setActiveChoiceId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    const query =
      requestedStage && requestedStage !== "auto"
        ? `?stage=${encodeURIComponent(requestedStage)}`
        : "";
    bffGet<FormulaRecallPrompt>(
      `/api/vault/formulas/${encodeURIComponent(formulaId)}/recall${query}`,
      { signal: controller.signal },
    ).then(
      (loaded) => {
        if (controller.signal.aborted) return;
        setPrompt(loaded);
        setAttemptId(makeClientAttemptId());
        setLoadError(null);
        setSubmitError(null);
        setResult(null);
        setPlacedTileIndices(Array.from({ length: loaded.slot_count }, () => null));
        setParsonsAnnouncement("");
        setSelectedSegmentId(null);
        setSelectedFixId(null);
        setActiveChoiceId(null);
        setLoadedKey(requestKey);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(isBffError(error) ? error.message : NOTEBOOK.recall.loadError);
        setLoadedKey(requestKey);
      },
    );

    return () => controller.abort();
  }, [formulaId, requestKey, requestedStage]);

  const submitRecall = useCallback(
    async (partial: Omit<FormulaRecallSubmitRequest, "client_attempt_id" | "recall_cycle" | "stage" | "prompt_id">) => {
      if (!prompt || submitting) return;
      setSubmitting(true);
      setSubmitError(null);
      setConflictNotice(null);

      const payload: FormulaRecallSubmitRequest = {
        client_attempt_id: attemptId,
        recall_cycle: prompt.recall_cycle,
        stage: prompt.stage,
        prompt_id: prompt.prompt_id,
        ticker: prompt.ticker ?? null,
        ...partial,
      };

      try {
        const outcome = await bffPost<FormulaRecallResult>(
          `/api/vault/formulas/${encodeURIComponent(formulaId)}/recall/submit`,
          payload,
        );
        setResult(outcome);
        setSubmitting(false);
        onCompleted?.(outcome);
      } catch (error: unknown) {
        setSubmitting(false);
        if (isConflictReloadError(error)) {
          setConflictNotice(NOTEBOOK.recall.staleCycleNotice);
          setRequestedStage("auto");
          setReloadNonce((n) => n + 1);
          return;
        }
        setSubmitError(isBffError(error) ? error.message : NOTEBOOK.recall.submitError);
      }
    },
    [attemptId, formulaId, onCompleted, prompt, submitting],
  );

  // Parsons interactions
  const handleToggleParsonsTile = useCallback(
    (tileIndex: number) => {
      if (!prompt || submitting || result) return;
      const tileText = prompt.tiles[tileIndex];
      if (!tileText) return;

      const existingSlot = placedTileIndices.indexOf(tileIndex);
      if (existingSlot !== -1) {
        setPlacedTileIndices((prev) => {
          const next = [...prev];
          next[existingSlot] = null;
          return next;
        });
        setParsonsAnnouncement(NOTEBOOK.recall.slotRemovedAnnounce(tileText, existingSlot + 1));
        return;
      }

      const emptySlot = placedTileIndices.indexOf(null);
      if (emptySlot === -1) return;

      setPlacedTileIndices((prev) => {
        const next = [...prev];
        next[emptySlot] = tileIndex;
        return next;
      });
      setParsonsAnnouncement(
        NOTEBOOK.recall.slotFilledAnnounce(tileText, emptySlot + 1, prompt.slot_count),
      );
    },
    [placedTileIndices, prompt, result, submitting],
  );

  const handleClearSlot = useCallback(
    (slotIndex: number) => {
      if (!prompt || submitting || result) return;
      const tileIndex = placedTileIndices[slotIndex];
      if (tileIndex === null || tileIndex === undefined) return;
      const tileText = prompt.tiles[tileIndex] ?? "";
      setPlacedTileIndices((prev) => {
        const next = [...prev];
        next[slotIndex] = null;
        return next;
      });
      setParsonsAnnouncement(NOTEBOOK.recall.slotRemovedAnnounce(tileText, slotIndex + 1));
    },
    [placedTileIndices, prompt, result, submitting],
  );

  const handleClearAllSlots = useCallback(() => {
    if (!prompt || submitting || result) return;
    setPlacedTileIndices(Array.from({ length: prompt.slot_count }, () => null));
    setParsonsAnnouncement(NOTEBOOK.recall.slotsClearedAnnounce);
  }, [prompt, result, submitting]);

  const allSlotsFilled = useMemo(
    () => Boolean(prompt && prompt.slot_count > 0 && placedTileIndices.every((idx) => idx !== null)),
    [placedTileIndices, prompt],
  );

  const handleSubmitParsons = useCallback(() => {
    if (!prompt || !allSlotsFilled) return;
    const slotTiles = placedTileIndices.map((idx) => prompt.tiles[idx as number] ?? "");
    void submitRecall({ slot_tiles: slotTiles, reveal: false });
  }, [allSlotsFilled, placedTileIndices, prompt, submitRecall]);

  const handleSubmitTrap = useCallback(() => {
    if (!selectedSegmentId || !selectedFixId) return;
    void submitRecall({
      flawed_segment_id: selectedSegmentId,
      fix_id: selectedFixId,
      reveal: false,
    });
  }, [selectedFixId, selectedSegmentId, submitRecall]);

  const handleRevealFormula = useCallback(() => {
    void submitRecall({ reveal: true });
  }, [submitRecall]);

  const handleTryAnother = useCallback(() => {
    setConflictNotice(null);
    setRequestedStage("auto");
    setReloadNonce((n) => n + 1);
  }, []);

  const contextLabel = useMemo(() => {
    if (!prompt) return null;
    const parts: string[] = [];
    if (prompt.ticker) parts.push(companyName(prompt.ticker));
    if (prompt.fiscal_period) parts.push(prompt.fiscal_period);
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [prompt]);

  return (
    <div
      data-testid="formula-recall-card"
      data-stage={prompt?.stage ?? undefined}
      role="region"
      aria-labelledby={headingId}
      className={cn(
        "lg-glass-tile space-y-4 rounded-[14px] border border-[var(--glass-border)] p-4",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h3 id={headingId} className="text-[14.5px] font-semibold text-[var(--ink)]">
            {formulaName ? (
              <span data-course-content="">{formulaName}</span>
            ) : (
              NOTEBOOK.vault.rememberCta
            )}
          </h3>
          {contextLabel ? (
            <p data-course-content="" className="text-[12.5px] text-[var(--muted)]">
              {contextLabel}
            </p>
          ) : null}
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="lg-btn-ghost inline-flex min-h-[44px] shrink-0 items-center px-3 text-[13px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
          >
            {NOTEBOOK.vault.closeRecall}
          </button>
        ) : null}
      </div>

      {conflictNotice ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--paper)]/70 px-3 py-2 text-[13.5px] text-[var(--ink-2)]"
        >
          {conflictNotice}
        </p>
      ) : null}

      {loading ? (
        <p role="status" className="py-2 text-[14px] text-[var(--ink-2)]">
          {NOTEBOOK.recall.loading}
        </p>
      ) : loadError || !prompt ? (
        <div className="space-y-2.5">
          <p role="alert" className="text-[14px] text-[var(--ink-2)]">
            {loadError ?? NOTEBOOK.recall.loadError}
          </p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[13.5px] font-medium text-[var(--ink)]"
          >
            {NOTEBOOK.recall.tryAgain}
          </button>
        </div>
      ) : (
        <>
          <p data-course-content="" className="text-[14.5px] leading-relaxed text-[var(--ink)]">
            {prompt.prompt_text}
          </p>

          {/* Stage: discriminate */}
          {prompt.stage === "discriminate" && !result ? (
            <div className="flex flex-col gap-2">
              {prompt.choices.map((choice) => {
                const pressed = activeChoiceId === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={submitting}
                    aria-pressed={pressed}
                    onClick={() => {
                      setActiveChoiceId(choice.id);
                      void submitRecall({ discriminate_formula_id: choice.id, reveal: false });
                    }}
                    className={cn(
                      "lg-btn-glass flex min-h-[44px] w-full items-center justify-start rounded-[12px] px-4 py-2.5 text-left text-[14px] font-medium text-[var(--ink)]",
                      pressed && "border-[var(--blue)] bg-[var(--blue-wash)]",
                    )}
                  >
                    <span data-course-content="">{choice.label}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Stage: cloze */}
          {prompt.stage === "cloze" ? (
            <div className="space-y-3">
              {prompt.formula_frame ? (
                <div
                  data-course-content=""
                  className="rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/65 px-3.5 py-3 font-mono text-[14px] leading-relaxed tabular-nums text-[var(--ink)]"
                >
                  {splitFrameParts(prompt.formula_frame, 1).map((part, idx, arr) => (
                    <span key={idx}>
                      {part}
                      {idx < arr.length - 1 ? (
                        <span className="mx-1 inline-block rounded-[8px] border border-dashed border-[var(--blue)] px-2.5 py-0.5 font-sans text-[13px] font-medium text-[var(--blue-deep)]">
                          {activeChoiceId
                            ? (prompt.choices.find((c) => c.id === activeChoiceId)?.label ?? "___")
                            : "___"}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              ) : null}

              {!result ? (
                <div className="flex flex-wrap gap-2">
                  {prompt.choices.map((choice) => {
                    const pressed = activeChoiceId === choice.id;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={submitting}
                        aria-pressed={pressed}
                        onClick={() => {
                          setActiveChoiceId(choice.id);
                          void submitRecall({ choice_id: choice.id, reveal: false });
                        }}
                        className={cn(
                          "lg-btn-glass inline-flex min-h-[44px] items-center rounded-[12px] px-4 py-2 text-[14px] font-medium tabular-nums text-[var(--ink)]",
                          pressed && "border-[var(--blue)] bg-[var(--blue-wash)]",
                        )}
                      >
                        <span data-course-content="">{choice.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Stage: parsons */}
          {prompt.stage === "parsons" ? (
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--muted)]">{NOTEBOOK.recall.parsonsHint}</p>

              {/* Equation frame with interactive slots */}
              <div
                data-testid="parsons-slots"
                className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--glass-border)] bg-[var(--paper)]/65 px-3.5 py-3 text-[14px] tabular-nums text-[var(--ink)]"
              >
                {splitFrameParts(prompt.formula_frame, prompt.slot_count).map((part, idx) => {
                  const hasSlot = idx < prompt.slot_count;
                  const tileIdx = hasSlot ? placedTileIndices[idx] : null;
                  const filledTile =
                    tileIdx !== null && tileIdx !== undefined ? prompt.tiles[tileIdx] : null;
                  return (
                    <span key={idx} className="inline-flex flex-wrap items-center gap-1.5">
                      {part.trim().length > 0 ? (
                        <span data-course-content="" className="font-mono text-[14px] font-medium">
                          {part.trim()}
                        </span>
                      ) : null}
                      {hasSlot ? (
                        <button
                          type="button"
                          disabled={submitting || Boolean(result) || filledTile === null}
                          onClick={() => handleClearSlot(idx)}
                          aria-label={
                            filledTile
                              ? NOTEBOOK.recall.slotRemoveLabel(filledTile, idx + 1)
                              : NOTEBOOK.recall.slotEmpty(idx + 1)
                          }
                          className={cn(
                            "inline-flex min-h-[44px] items-center rounded-[10px] border px-3 py-1.5 text-[13.5px] font-medium tabular-nums transition-colors",
                            filledTile
                              ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--ink)]"
                              : "border-dashed border-[var(--rule)] bg-transparent text-[var(--muted)]",
                          )}
                        >
                          <span data-course-content="">
                            {filledTile ?? NOTEBOOK.recall.slotEmpty(idx + 1)}
                          </span>
                        </button>
                      ) : null}
                    </span>
                  );
                })}
              </div>

              {/* Screen-reader live region announcing tile placement/removal */}
              <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                {parsonsAnnouncement}
              </p>

              {/* Tile tray */}
              {!result ? (
                <>
                  <div
                    data-testid="parsons-tile-tray"
                    className="flex flex-wrap gap-2"
                  >
                    {prompt.tiles.map((tile, tileIdx) => {
                      const isPlaced = placedTileIndices.includes(tileIdx);
                      return (
                        <button
                          key={`${tile}-${tileIdx}`}
                          type="button"
                          disabled={submitting}
                          aria-pressed={isPlaced}
                          onClick={() => handleToggleParsonsTile(tileIdx)}
                          className={cn(
                            "lg-btn-glass inline-flex min-h-[44px] items-center rounded-[12px] px-3.5 py-2 text-[14px] font-medium tabular-nums",
                            isPlaced
                              ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue-deep)]"
                              : "text-[var(--ink)]",
                          )}
                        >
                          <span data-course-content="">{tile}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting || !allSlotsFilled}
                      onClick={handleSubmitParsons}
                      className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium disabled:opacity-50"
                    >
                      {submitting ? NOTEBOOK.recall.checking : NOTEBOOK.recall.checkFormula}
                    </button>
                    {placedTileIndices.some((idx) => idx !== null) ? (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleClearAllSlots}
                        className="lg-btn-glass inline-flex min-h-[44px] items-center px-3.5 text-[13.5px] font-medium text-[var(--ink-2)]"
                      >
                        {NOTEBOOK.recall.clearSlots}
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {/* Stage: trap */}
          {prompt.stage === "trap" ? (
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--muted)]">{NOTEBOOK.recall.trapHint}</p>

              <div className="flex flex-wrap gap-2">
                {prompt.segments.map((segment) => {
                  const pressed = selectedSegmentId === segment.id;
                  return (
                    <button
                      key={segment.id}
                      type="button"
                      disabled={submitting || Boolean(result)}
                      aria-pressed={pressed}
                      onClick={() => {
                        setSelectedSegmentId(segment.id);
                        setSelectedFixId(null);
                      }}
                      className={cn(
                        "lg-btn-glass inline-flex min-h-[44px] items-center rounded-[12px] px-3.5 py-2 font-mono text-[13.5px] font-medium tabular-nums",
                        pressed
                          ? "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
                          : "text-[var(--ink)]",
                      )}
                    >
                      <span data-course-content="">{segment.text}</span>
                    </button>
                  );
                })}
              </div>

              {selectedSegmentId && !result ? (
                <div className="space-y-2.5 pt-1">
                  <p className="text-[13px] font-medium text-[var(--ink-2)]">
                    {NOTEBOOK.recall.selectFixHeading}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {prompt.fix_choices.map((fix) => {
                      const pressed = selectedFixId === fix.id;
                      return (
                        <button
                          key={fix.id}
                          type="button"
                          disabled={submitting}
                          aria-pressed={pressed}
                          onClick={() => setSelectedFixId(fix.id)}
                          className={cn(
                            "lg-btn-glass inline-flex min-h-[44px] items-center rounded-[12px] px-3.5 py-2 text-[14px] font-medium tabular-nums",
                            pressed
                              ? "border-[var(--blue)] bg-[var(--blue-wash)] text-[var(--blue-deep)]"
                              : "text-[var(--ink)]",
                          )}
                        >
                          <span data-course-content="">{fix.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={submitting || !selectedFixId}
                    onClick={handleSubmitTrap}
                    className="lg-btn-primary inline-flex min-h-[44px] items-center px-4 text-[14px] font-medium disabled:opacity-50"
                  >
                    {submitting ? NOTEBOOK.recall.checking : NOTEBOOK.recall.checkAnswer}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Stage: transfer */}
          {prompt.stage === "transfer" ? (
            <div className="space-y-3">
              {prompt.transfer_scene ? (
                <div className="min-h-[280px] overflow-hidden rounded-[12px] border border-[var(--glass-border)] sm:h-[380px] [&_.scene]:h-full [&_.scene-canvas]:min-h-[200px] sm:[&_.scene-canvas]:min-h-[260px]">
                  <SceneErrorBoundary
                    resetKey={prompt.prompt_id}
                    message={NOTEBOOK.recall.widgetFallback}
                    returnLabel={NOTEBOOK.recall.retryDisplay}
                  >
                    <SceneView bare={true} scene={prompt.transfer_scene} />
                  </SceneErrorBoundary>
                </div>
              ) : null}

              {!result ? (
                <div className="flex flex-col gap-2">
                  {prompt.choices.map((choice) => {
                    const pressed = activeChoiceId === choice.id;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={submitting}
                        aria-pressed={pressed}
                        onClick={() => {
                          setActiveChoiceId(choice.id);
                          void submitRecall({ choice_id: choice.id, reveal: false });
                        }}
                        className={cn(
                          "lg-btn-glass flex min-h-[44px] w-full items-center justify-start rounded-[12px] px-4 py-2.5 text-left text-[14px] font-medium text-[var(--ink)]",
                          pressed && "border-[var(--blue)] bg-[var(--blue-wash)]",
                        )}
                      >
                        <span data-course-content="">{choice.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {submitError ? (
            <p role="alert" className="text-[13.5px] text-[var(--fin-risk-ink)]">
              {submitError}
            </p>
          ) : null}

          {/* Escape hatch before submission */}
          {!result ? (
            <div className="border-t lg-glass-divider pt-3">
              <button
                type="button"
                disabled={submitting}
                onClick={handleRevealFormula}
                className="lg-btn-ghost inline-flex min-h-[44px] items-center px-3 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
              >
                {NOTEBOOK.recall.showFormula}
              </button>
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              data-testid="formula-recall-result"
              className={cn(
                "space-y-2.5 rounded-[12px] border px-4 py-3",
                result.passed
                  ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)]"
                  : "border-[var(--glass-border)] bg-[var(--paper)]/75",
              )}
            >
              <p className="text-[13.5px] font-semibold text-[var(--ink)]">
                {result.passed
                  ? NOTEBOOK.recall.feedbackHeadingPass
                  : NOTEBOOK.recall.feedbackHeadingReview}
              </p>
              <p data-course-content="" className="text-[14px] leading-relaxed text-[var(--ink-2)]">
                {result.feedback}
              </p>
              {formulaExpression && (result.revealed_first || !result.passed) ? (
                <p
                  data-course-content=""
                  className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--paper)]/80 px-3 py-2 font-mono text-[13.5px] tabular-nums text-[var(--ink)]"
                >
                  {formulaExpression}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTryAnother}
                  className="lg-btn-glass inline-flex min-h-[44px] items-center px-4 text-[13.5px] font-medium text-[var(--ink)]"
                >
                  {NOTEBOOK.recall.tryAnother}
                </button>
                {onClose ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="lg-btn-ghost inline-flex min-h-[44px] items-center px-3 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
                  >
                    {NOTEBOOK.recall.done}
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
