"use client";

// Local-state static visual surface for short-test interactive tasks.
// #96 INTEGRATION HOOK: Swap StaticReadOnlyBlock and ControlInput below with
// the native renderer from web/src/components/visuals/ once #96 lands, keeping
// assessment mode strictly local-state with zero live-chat or stream coupling.

import { useRef, useState } from "react";
import { ANSWER_COPY } from "@/copy/assessment";
import type {
  ConceptSorter,
  ControlGroup,
  DataModelValue,
  VisualComponent,
  VisualControl,
  VisualStage,
  VisualSurfaceSnapshot,
} from "@/generated/visuals";
import { cn } from "@/lib/cn";
import { SaveRow, objectField, type AnswerRecord, type AnswerUpdate } from "./shared";
import { StaticReadOnlyBlock, formatDatum } from "./StaticVisualBlocks";

export interface StaticVisualTaskSlotProps {
  snapshot: VisualSurfaceSnapshot;
  answer: AnswerRecord;
  saving: boolean;
  savedAt: string | null;
  disabled?: boolean;
  onSaveDraft: (answer: AnswerUpdate) => Promise<void>;
}

function buildDataMap(snapshot: VisualSurfaceSnapshot): Map<string, DataModelValue> {
  const map = new Map<string, DataModelValue>();
  for (const entry of snapshot.data_model) map.set(entry.path, entry.value);
  return map;
}

function initialInputState(snapshot: VisualSurfaceSnapshot, saved: AnswerRecord): AnswerRecord {
  const merged: AnswerRecord = {};
  for (const entry of snapshot.data_model) {
    if (entry.path.startsWith("/inputs/")) merged[entry.path] = entry.value;
  }
  for (const [key, value] of Object.entries(saved)) {
    if (key.startsWith("/inputs/")) merged[key] = value;
  }
  return merged;
}

function ControlInput({
  control,
  value,
  disabled,
  onChange,
}: {
  control: VisualControl;
  value: unknown;
  disabled: boolean;
  onChange: (path: string, nextValue: string | number | boolean) => void;
}) {
  const path = control.binding["@path"];
  const inputId = `static-ctrl-${control.control_id}`;

  if (control.control_kind === "toggle") {
    return (
      <label htmlFor={inputId} className="flex items-center justify-between gap-3 text-[14px] text-[var(--ink)]">
        <span data-course-content="">{control.label}</span>
        <input
          id={inputId}
          type="checkbox"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(e) => onChange(path, e.target.checked)}
          className="size-4 accent-[var(--blue)]"
        />
      </label>
    );
  }

  if (control.control_kind === "segmented" || control.control_kind === "preset") {
    const current = typeof value === "string" ? value : control.options[0] ?? "";
    return (
      <div className="space-y-1.5">
        <p data-course-content="" className="text-[13.5px] font-medium text-[var(--ink)]">
          {control.label}
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={control.label}>
          {control.options.map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={disabled}
              aria-pressed={current === opt}
              onClick={() => onChange(path, opt)}
              className={cn(
                "fin-pill-glass cursor-pointer border px-3 py-1.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-55",
                current === opt
                  ? "border-[var(--blue)] bg-fin-equity-bg text-fin-equity-ink"
                  : "border-[var(--glass-border)] text-[var(--ink-2)]",
              )}
            >
              <span data-course-content="">{opt}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const num = typeof value === "number" ? value : Number(value ?? control.min_value ?? 0);
  const safeNum = Number.isFinite(num) ? num : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[13.5px]">
        <label htmlFor={inputId} data-course-content="" className="font-medium text-[var(--ink)]">
          {control.label}
        </label>
        <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--ink)]">
          {formatDatum(safeNum, control.unit)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <input
          id={inputId}
          type="range"
          min={control.min_value ?? 0}
          max={control.max_value ?? 100}
          step={control.step ?? 1}
          value={safeNum}
          disabled={disabled}
          onChange={(e) => onChange(path, Number(e.target.value))}
          className="w-full accent-[var(--blue)]"
        />
        <input
          aria-label={`${control.label} value`}
          type="number"
          min={control.min_value ?? undefined}
          max={control.max_value ?? undefined}
          step={control.step ?? "any"}
          value={safeNum}
          disabled={disabled}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(path, parsed);
          }}
          className="w-24 rounded-[8px] border border-[var(--glass-border)] bg-[var(--paper)] px-2.5 py-1 text-right font-mono text-[13px] tabular-nums text-[var(--ink)]"
        />
      </div>
    </div>
  );
}

export function StaticVisualTaskSlot({
  snapshot,
  answer,
  saving,
  savedAt,
  disabled = false,
  onSaveDraft,
}: StaticVisualTaskSlotProps) {
  const [inputs, setInputs] = useState<AnswerRecord>(() =>
    initialInputState(snapshot, objectField(answer, "inputs")),
  );
  const inputsRef = useRef(inputs);
  const data = buildDataMap(snapshot);
  const byId = new Map(snapshot.components.map((comp) => [comp.id, comp]));
  const root = snapshot.components.find((comp): comp is VisualStage => comp.component === "VisualStage");

  const updateInput = (path: string, nextValue: string | number | boolean) => {
    if (disabled || !path.startsWith("/inputs/")) return;
    const next: AnswerRecord = { ...inputsRef.current, [path]: nextValue };
    inputsRef.current = next;
    setInputs(next);
    void onSaveDraft((current) => ({ ...current, inputs: next }));
  };

  const orderedChildren = root
    ? root.children.map((id) => byId.get(id)).filter((c): c is VisualComponent => Boolean(c))
    : snapshot.components.filter((c) => c.component !== "VisualStage");

  return (
    <div className="space-y-3.5" data-testid="static-visual-task" data-surface-mode={snapshot.mode}>
      <div className="lg-glass-tile space-y-4 rounded-[14px] p-4">
        <div className="space-y-0.5">
          <h3 data-course-content="" className="font-display text-[15.5px] font-semibold text-[var(--ink)]">
            {root?.title ?? snapshot.title}
          </h3>
          {root?.subtitle ? (
            <p data-course-content="" className="text-[13px] text-[var(--muted)]">{root.subtitle}</p>
          ) : null}
        </div>
        {orderedChildren.map((comp) => {
          if (comp.component === "ControlGroup") {
            const group: ControlGroup = comp;
            return (
              <div key={group.id} className="space-y-3 rounded-[10px] border border-[var(--glass-border)] p-3">
                {group.title ? (
                  <p data-course-content="" className="text-[13px] font-semibold text-[var(--ink)]">{group.title}</p>
                ) : null}
                {group.controls.map((ctrl) => (
                  <ControlInput
                    key={ctrl.control_id}
                    control={ctrl}
                    value={inputs[ctrl.binding["@path"]]}
                    disabled={disabled}
                    onChange={updateInput}
                  />
                ))}
              </div>
            );
          }
          if (comp.component === "ConceptSorter") {
            const sorter: ConceptSorter = comp;
            return (
              <div key={sorter.id} className="space-y-2.5 rounded-[10px] border border-[var(--glass-border)] p-3">
                <p data-course-content="" className="text-[13.5px] font-medium text-[var(--ink)]">{sorter.prompt}</p>
                {sorter.cards.map((card) => {
                  const path = card.binding["@path"];
                  const selected = typeof inputs[path] === "string" ? inputs[path] : "";
                  return (
                    <label key={card.card_id} className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
                      <span data-course-content="">{card.label}</span>
                      <select
                        aria-label={card.label}
                        value={selected}
                        disabled={disabled}
                        onChange={(e) => updateInput(path, e.target.value)}
                        className="rounded-[8px] border border-[var(--glass-border)] bg-[var(--paper)] px-2.5 py-1.5 text-[13px] text-[var(--ink)]"
                      >
                        <option value="">{ANSWER_COPY.groupPlaceholder}</option>
                        {sorter.buckets.map((bucket) => (
                          <option key={bucket} value={bucket}>{bucket}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            );
          }
          return <StaticReadOnlyBlock key={comp.id} comp={comp} data={data} />;
        })}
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
