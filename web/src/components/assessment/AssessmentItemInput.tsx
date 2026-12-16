"use client";

import { useState } from "react";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import type { AssessmentItemView } from "@/generated/api";
import type { WidgetMount } from "@/generated/domain";
import { isRegisteredWidgetName, type AnyWidgetEvent, type RegisteredWidgetName } from "@/generated/widgets";

export interface AssessmentItemInputProps {
  item: AssessmentItemView;
  answer: Record<string, unknown>;
  workShown: string;
  saving: boolean;
  savedAt: string | null;
  onSaveDraft: (nextAnswer: Record<string, unknown>, nextWorkShown?: string) => Promise<void>;
}

export function AssessmentItemInput({
  item,
  answer,
  workShown,
  saving,
  savedAt,
  onSaveDraft,
}: AssessmentItemInputProps) {
  const [numericVal, setNumericVal] = useState<string>(
    answer.value !== undefined && answer.value !== null ? String(answer.value) : "",
  );
  const [numericUnit, setNumericUnit] = useState<string>(
    typeof answer.unit === "string" ? answer.unit : "",
  );
  const [workText, setWorkText] = useState<string>(workShown);
  const [interpText, setInterpText] = useState<string>(
    typeof answer.text === "string" ? answer.text : "",
  );
  const [modelInputs, setModelInputs] = useState<Record<string, unknown>>(() => {
    const saved = answer.inputs;
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      return { ...(saved as Record<string, unknown>) };
    }
    return {};
  });

  if (item.item_type === "multiple_choice") {
    const selected = typeof answer.selected_option_id === "string" ? answer.selected_option_id : "";
    return (
      <fieldset className="space-y-2.5">
        <legend className="sr-only">Choose one answer option</legend>
        {item.options.map((opt) => {
          const checked = selected === opt.option_id;
          return (
            <label
              key={opt.option_id}
              className={`flex cursor-pointer items-start gap-3 rounded-[12px] border p-3.5 transition ${
                checked
                  ? "border-[var(--blue)] bg-[var(--blue)]/8"
                  : "border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--ink-2)]"
              }`}
            >
              <input
                type="radio"
                name={`mc-${item.item_id}`}
                value={opt.option_id}
                checked={checked}
                disabled={saving}
                onChange={() => void onSaveDraft({ selected_option_id: opt.option_id })}
                className="mt-1 h-4 w-4 accent-[var(--blue)]"
              />
              <span className="text-[14.5px] leading-[1.55] text-[var(--ink)]">{opt.label}</span>
            </label>
          );
        })}
        {savedAt ? (
          <p className="font-mono text-[11px] text-[var(--muted)]">Draft saved</p>
        ) : null}
      </fieldset>
    );
  }

  if (item.item_type === "numeric") {
    const commitNumeric = () => {
      void onSaveDraft({ value: numericVal.trim(), unit: numericUnit.trim() }, workText);
    };
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <label className="space-y-1.5">
            <span className="block font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Computed value
            </span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Computed value"
              value={numericVal}
              onChange={(e) => setNumericVal(e.target.value)}
              onBlur={commitNumeric}
              placeholder="Enter number"
              className="w-full rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 font-mono text-[14px] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
            />
          </label>
          <label className="space-y-1.5">
            <span className="block font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Unit (required)
            </span>
            <input
              type="text"
              aria-label="Unit"
              value={numericUnit}
              onChange={(e) => setNumericUnit(e.target.value)}
              onBlur={commitNumeric}
              placeholder={item.unit ? `e.g. ${item.unit}` : "e.g. %, $, $M"}
              className="w-full rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 font-mono text-[14px] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
            />
          </label>
        </div>

        {item.accepts_work ? (
          <label className="block space-y-1.5">
            <span className="block font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
              Show your work (saved with your answer)
            </span>
            <textarea
              rows={3}
              aria-label="Show your work"
              value={workText}
              onChange={(e) => setWorkText(e.target.value)}
              onBlur={commitNumeric}
              placeholder="Optional: write the steps or formula inputs you used"
              className="w-full rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-[13.5px] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
            />
          </label>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={commitNumeric}
            className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save draft"}
          </button>
          {savedAt ? <span className="font-mono text-[11px] text-[var(--muted)]">Draft saved</span> : null}
        </div>
      </div>
    );
  }

  if (item.item_type === "classification") {
    const currentMap: Record<string, string> =
      answer.mapping && typeof answer.mapping === "object" && !Array.isArray(answer.mapping)
        ? (answer.mapping as Record<string, string>)
        : {};

    const handleSelect = (promptItem: string, category: string) => {
      const nextMap = { ...currentMap, [promptItem]: category };
      void onSaveDraft({ mapping: nextMap });
    };

    return (
      <div className="space-y-3">
        {item.prompt_items.map((rowLabel) => (
          <div
            key={rowLabel}
            className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5"
          >
            <span className="text-[14px] font-medium text-[var(--ink)]">{rowLabel}</span>
            <select
              aria-label={`Category for ${rowLabel}`}
              value={currentMap[rowLabel] ?? ""}
              disabled={saving}
              onChange={(e) => handleSelect(rowLabel, e.target.value)}
              className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-3 py-1.5 text-[13px] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
            >
              <option value="">Select category…</option>
              {item.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        ))}
        {savedAt ? <p className="font-mono text-[11px] text-[var(--muted)]">Draft saved</p> : null}
      </div>
    );
  }

  if (item.item_type === "interpretation") {
    const commitInterp = () => {
      void onSaveDraft({ text: interpText });
    };
    return (
      <div className="space-y-4">
        {item.artifact_excerpt ? (
          <blockquote className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-4 font-mono text-[12.5px] leading-[1.6] text-[var(--ink)]">
            {item.artifact_excerpt}
          </blockquote>
        ) : null}
        <label className="block space-y-1.5">
          <span className="block font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--muted)]">
            Your plain-language explanation
          </span>
          <textarea
            rows={5}
            aria-label="Your plain-language explanation"
            value={interpText}
            onChange={(e) => setInterpText(e.target.value)}
            onBlur={commitInterp}
            placeholder="Answer directly from the filing excerpt above."
            className="w-full rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-[14px] leading-[1.55] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
          />
        </label>
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={commitInterp}
            className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save draft"}
          </button>
          {savedAt ? <span className="font-mono text-[11px] text-[var(--muted)]">Draft saved</span> : null}
        </div>
      </div>
    );
  }

  // model_task: mount interactive widget in isolated assessment mode (no sessionId/beatId -> zero tutor events)
  const rawInitial = item.initial_props ?? {};
  const widgetKey = typeof rawInitial.widget === "string" ? rawInitial.widget : "";
  const widgetBaseProps: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawInitial)) {
    if (k !== "widget") {
      widgetBaseProps[k] = v;
    }
  }
  const mergedProps: Record<string, unknown> = { ...widgetBaseProps };
  for (const [k, v] of Object.entries(modelInputs)) {
    if (Object.prototype.hasOwnProperty.call(widgetBaseProps, k)) {
      mergedProps[k] = v;
    }
  }

  const handleLocalWidgetEvent = (_widget: RegisteredWidgetName, event: AnyWidgetEvent) => {
    const nextInputs: Record<string, unknown> = { ...modelInputs };
    let changed = false;
    if (event.control === "preset_id" && Array.isArray(widgetBaseProps.presets)) {
      const matched = (widgetBaseProps.presets as Array<Record<string, unknown>>).find(
        (p) => p && typeof p === "object" && p.preset_id === event.new_value,
      );
      if (matched) {
        for (const [pk, pv] of Object.entries(matched)) {
          if (Object.prototype.hasOwnProperty.call(widgetBaseProps, pk)) {
            nextInputs[pk] = pv;
            changed = true;
          }
        }
        if (Object.prototype.hasOwnProperty.call(widgetBaseProps, "active_preset_id")) {
          nextInputs.active_preset_id = event.new_value;
          changed = true;
        }
      }
    } else if (Object.prototype.hasOwnProperty.call(widgetBaseProps, event.control)) {
      nextInputs[event.control] = event.new_value;
      changed = true;
    }
    if (!changed) {
      return;
    }
    setModelInputs(nextInputs);
    void onSaveDraft({ inputs: nextInputs });
  };

  if (!isRegisteredWidgetName(widgetKey)) {
    return (
      <div
        role="alert"
        className="rounded-[12px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 font-mono text-[12.5px] text-[var(--fin-risk-ink)]"
      >
        Model task references unregistered widget &ldquo;{widgetKey || "unknown"}&rdquo;.
      </div>
    );
  }

  const mount: WidgetMount = {
    widget: widgetKey,
    props: mergedProps,
    anchor: "inline",
    interactive: true,
    report_events: true,
  };

  return (
    <div className="space-y-3">
      <WidgetRenderer mount={mount} onLocalEvent={handleLocalWidgetEvent} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => void onSaveDraft({ inputs: modelInputs })}
          className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--ink)] hover:border-[var(--blue)] disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save model state"}
        </button>
        {savedAt ? <span className="font-mono text-[11px] text-[var(--muted)]">Model draft saved</span> : null}
      </div>
    </div>
  );
}
