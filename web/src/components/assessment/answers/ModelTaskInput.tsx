"use client";

// A hands-on picture inside a short test. The picture is mounted with no
// lesson or step id, so it never talks to the tutor (test isolation).

import { useState } from "react";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import { ANSWER_COPY } from "@/copy/assessment";
import type { WidgetMount } from "@/generated/domain";
import {
  isRegisteredWidgetName,
  type AnyWidgetEvent,
  type RegisteredWidgetName,
} from "@/generated/widgets";
import { SaveRow, objectField, type AnswerInputProps, type AnswerRecord } from "./shared";

function has(record: AnswerRecord, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/** The picture's starting props, without the `widget` key. */
export function basePropsOf(initial: Record<string, unknown> | null): AnswerRecord {
  const base: AnswerRecord = {};
  for (const [key, value] of Object.entries(initial ?? {})) {
    if (key !== "widget") base[key] = value;
  }
  return base;
}

/** Applies one picture event to the saved inputs. Returns null when nothing changed. */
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

export function ModelTaskInput({ item, answer, saving, savedAt, onSaveDraft }: AnswerInputProps) {
  const [inputs, setInputs] = useState<AnswerRecord>(() => objectField(answer, "inputs"));
  const widgetKey = typeof item.initial_props?.widget === "string" ? item.initial_props.widget : "";
  const base = basePropsOf(item.initial_props);

  if (!isRegisteredWidgetName(widgetKey)) {
    return (
      <p
        role="alert"
        className="rounded-[14px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 text-[15px] text-[var(--fin-risk-ink)]"
      >
        {ANSWER_COPY.pictureUnavailable}
      </p>
    );
  }

  const props: AnswerRecord = { ...base };
  for (const [key, value] of Object.entries(inputs)) {
    if (has(base, key)) props[key] = value;
  }

  const onLocalEvent = (_widget: RegisteredWidgetName, event: AnyWidgetEvent) => {
    const next = applyPictureEvent(base, inputs, event);
    if (!next) return;
    setInputs(next);
    void onSaveDraft({ inputs: next });
  };

  const mount: WidgetMount = {
    widget: widgetKey,
    props,
    anchor: "inline",
    interactive: true,
    report_events: true,
  };

  return (
    <div className="space-y-3">
      <WidgetRenderer mount={mount} onLocalEvent={onLocalEvent} />
      <SaveRow saving={saving} savedAt={savedAt} onSave={() => void onSaveDraft({ inputs })} />
    </div>
  );
}
