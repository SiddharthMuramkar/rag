"use client";

// A hands-on visual inside a short test. Mounted without lesson or step ids
// so it stays self-contained during tests.

import { useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import { ANSWER_COPY } from "@/copy/assessment";
import type { WidgetMount } from "@/generated/domain";
import {
  isRegisteredWidgetName,
  type AnyWidgetEvent,
  type RegisteredWidgetName,
} from "@/generated/widgets";
import { SaveRow, objectField, type AnswerInputProps, type AnswerRecord } from "./shared";
import { StaticVisualTaskSlot } from "./StaticVisualTaskSlot";

function has(record: AnswerRecord, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/** Starting props for the interactive visual, without the `widget` key. */
export function basePropsOf(initial: Record<string, unknown> | null): AnswerRecord {
  const base: AnswerRecord = {};
  for (const [key, value] of Object.entries(initial ?? {})) {
    if (key !== "widget") base[key] = value;
  }
  return base;
}

/** Applies one control event to the saved inputs. Returns null when nothing changed. */
export function applyPictureEvent(
  base: AnswerRecord,
  inputs: AnswerRecord,
  event: Pick<AnyWidgetEvent, "control" | "new_value">,
): AnswerRecord | null {
  const next: AnswerRecord = { ...inputs };
  let changed = false;
  if (event.control === "preset_id" && Array.isArray(base.presets)) {
    const preset = (base.presets as unknown[]).find(
      (entry): entry is AnswerRecord =>
        Boolean(entry) && typeof entry === "object" && (entry as AnswerRecord).preset_id === event.new_value,
    );
    if (preset) {
      for (const [key, value] of Object.entries(preset)) {
        if (has(base, key)) {
          next[key] = value;
          changed = true;
        }
      }
      if (has(base, "active_preset_id")) {
        next.active_preset_id = event.new_value;
        changed = true;
      }
    }
  } else if (has(base, event.control)) {
    next[event.control] = event.new_value;
    changed = true;
  }
  return changed ? next : null;
}

export function ModelTaskInput({
  item,
  answer,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: AnswerInputProps) {
  const [inputs, setInputs] = useState<AnswerRecord>(() => objectField(answer, "inputs"));
  const inputsRef = useRef(inputs);

  if (item.visual_snapshot) {
    return (
      <StaticVisualTaskSlot
        snapshot={item.visual_snapshot}
        answer={answer}
        saving={saving}
        savedAt={savedAt}
        disabled={disabled}
        onSaveDraft={onSaveDraft}
      />
    );
  }

  const widgetKey = typeof item.initial_props?.widget === "string" ? item.initial_props.widget : "";
  const base = basePropsOf(item.initial_props);

  if (!isRegisteredWidgetName(widgetKey)) {
    return (
      <div
        role="alert"
        className="flex items-start gap-2.5 rounded-[12px] border border-fin-risk-border bg-fin-risk-bg p-4 text-[14.5px] text-fin-risk-ink"
      >
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>{ANSWER_COPY.pictureUnavailable}</p>
      </div>
    );
  }

  const props: AnswerRecord = { ...base };
  for (const [key, value] of Object.entries(inputs)) {
    if (has(base, key)) props[key] = value;
  }

  const onLocalEvent = (_widget: RegisteredWidgetName, event: AnyWidgetEvent) => {
    if (disabled) return;
    // Read the synchronously updated ref so rapid widget events cannot lose
    // a control update through React's stale state closure.
    const next = applyPictureEvent(base, inputsRef.current, event);
    if (!next) return;
    inputsRef.current = next;
    setInputs(next);
    void onSaveDraft((current) => ({ ...current, inputs: next }));
  };

  const mount: WidgetMount = {
    widget: widgetKey,
    props,
    anchor: "inline",
    interactive: !disabled,
    report_events: true,
  };

  return (
    <div className="space-y-3.5">
      <div className="lg-glass-tile overflow-hidden rounded-[14px] p-3 sm:p-4">
        <WidgetRenderer mount={mount} onLocalEvent={onLocalEvent} />
      </div>
      <SaveRow
        saving={saving}
        savedAt={savedAt}
        disabled={disabled}
        onSave={() => void onSaveDraft((current) => ({ ...current, inputs: inputsRef.current }))}
      />
    </div>
  );
}
