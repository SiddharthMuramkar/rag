"use client";

// Isolated local-state visual surface for short-test interactive tasks.
// Renders the native VisualRenderer in assessment mode with strictly local
// input state and zero remote compute or streaming calls.

import { useCallback, useRef, useState } from "react";
import { VisualErrorCard, VisualRenderer, isInputPath } from "@/components/visuals";
import type {
  DataModelEntry,
  DataModelValue,
  VisualScalar,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { SaveRow, objectField, type AnswerRecord, type AnswerUpdate } from "./shared";

export interface StaticVisualTaskSlotProps {
  snapshot: VisualSurfaceSnapshot;
  answer: AnswerRecord;
  saving: boolean;
  savedAt: string | null;
  disabled?: boolean;
  onSaveDraft: (answer: AnswerUpdate) => Promise<void>;
}

function isVisualScalar(value: unknown): value is VisualScalar {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

function isDataModelValue(value: unknown): value is DataModelValue {
  return isVisualScalar(value) || (Array.isArray(value) && value.every(isVisualScalar));
}

function hydrateAssessmentSnapshot(
  snapshot: VisualSurfaceSnapshot,
  savedInputs: AnswerRecord,
): { hydrated: VisualSurfaceSnapshot; inputs: AnswerRecord } {
  const entriesByPath = new Map<string, DataModelValue>();
  const inputs: AnswerRecord = {};

  for (const entry of snapshot.data_model) {
    entriesByPath.set(entry.path, entry.value);
    if (isInputPath(entry.path)) {
      inputs[entry.path] = entry.value;
    }
  }

  for (const [key, value] of Object.entries(savedInputs)) {
    if (isInputPath(key) && isDataModelValue(value)) {
      entriesByPath.set(key, value);
      inputs[key] = value;
    }
  }

  const data_model: DataModelEntry[] = Array.from(entriesByPath.entries()).map(
    ([path, value]) => ({ path, value }),
  );
  return { hydrated: { ...snapshot, data_model }, inputs };
}

export function StaticVisualTaskSlot({
  snapshot,
  answer,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: StaticVisualTaskSlotProps) {
  const [initialState] = useState(() =>
    hydrateAssessmentSnapshot(snapshot, objectField(answer, "inputs")),
  );
  const inputsRef = useRef<AnswerRecord>(initialState.inputs);

  const handleInputChange = useCallback(
    (path: string, nextValue: DataModelValue) => {
      if (disabled || !isInputPath(path)) return;
      const next: AnswerRecord = { ...inputsRef.current, [path]: nextValue };
      inputsRef.current = next;
      void onSaveDraft((current) => ({ ...current, inputs: next }));
    },
    [disabled, onSaveDraft],
  );

  const handleAction = useCallback(() => {
    if (disabled) return;
    void onSaveDraft((current) => ({ ...current, inputs: inputsRef.current }));
  }, [disabled, onSaveDraft]);

  if (snapshot.mode !== "assessment") {
    return (
      <div
        className="space-y-3.5"
        data-testid="static-visual-task"
        data-surface-mode={snapshot.mode}
      >
        <VisualErrorCard
          code="VALIDATION_FAILED"
          surfaceId={snapshot.surface_id}
          details={[`Short-test visual must use assessment mode (got "${snapshot.mode}").`]}
        />
      </div>
    );
  }

  return (
    <div
      className="space-y-3.5"
      data-testid="static-visual-task"
      data-surface-mode={snapshot.mode}
    >
      <VisualRenderer
        snapshot={initialState.hydrated}
        requireBoundPaths={true}
        interactive={!disabled}
        onInputChange={handleInputChange}
        onAction={handleAction}
      />
      <SaveRow
        saving={saving}
        savedAt={savedAt}
        disabled={disabled}
        onSave={() => void onSaveDraft((current) => ({ ...current, inputs: inputsRef.current }))}
      />
    </div>
  );
}
