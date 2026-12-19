"use client";

import { useState } from "react";
import { MarkdownAnswer } from "@/components/widgets/MarkdownAnswer";
import type { FormGroup, Item, ItemProvenance } from "@/generated/domain";

export interface ItemPoolPatch {
  reviewed?: boolean;
  active?: boolean;
  prompt?: string;
  artifact_excerpt?: string;
  provenance?: ItemProvenance;
  form_group?: FormGroup;
  exhibit_ready?: boolean;
}

interface ItemPoolCardProps {
  item: Item;
  isEditing: boolean;
  isBusy: boolean;
  onStartEdit: (itemId: string) => void;
  onCancelEdit: () => void;
  onPatch: (itemId: string, patch: ItemPoolPatch) => Promise<void>;
}

function formatFormGroup(group: FormGroup): string {
  if (group === "A") return "Form A";
  if (group === "B") return "Form B";
  return "Shared";
}

function formatProvenance(provenance: ItemProvenance): string {
  return provenance === "damodaran" ? "Damodaran" : "Diversified authored";
}

interface ItemPoolEditFormProps {
  item: Item;
  isBusy: boolean;
  onCancel: () => void;
  onSave: (patch: ItemPoolPatch) => Promise<void>;
}

function ItemPoolEditForm({ item, isBusy, onCancel, onSave }: ItemPoolEditFormProps) {
  const isInterpretation = item.item_type === "interpretation";
  const [prompt, setPrompt] = useState(item.prompt);
  const [excerpt, setExcerpt] = useState(isInterpretation ? item.artifact_excerpt : "");
  const [provenance, setProvenance] = useState<ItemProvenance>(item.provenance);
  const [formGroup, setFormGroup] = useState<FormGroup>(item.form_group);
  const [exhibitReady, setExhibitReady] = useState(item.exhibit_ready);

  const canSave = prompt.trim().length > 0 && (!isInterpretation || excerpt.trim().length > 0);

  const handleSave = () => {
    const patch: ItemPoolPatch = {
      prompt: prompt.trim(),
      provenance,
      form_group: formGroup,
      exhibit_ready: exhibitReady,
    };
    if (isInterpretation) {
      patch.artifact_excerpt = excerpt.trim();
    }
    void onSave(patch);
  };

  return (
    <div className="space-y-3 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-3">
      <label className="block space-y-1">
        <span className="block font-mono text-[11px] text-[var(--muted)]">Prompt</span>
        <textarea
          rows={3}
          aria-label={`Edit prompt for ${item.item_id}`}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] p-2.5 text-[13.5px]"
        />
      </label>

      {isInterpretation ? (
        <label className="block space-y-1">
          <span className="block font-mono text-[11px] text-[var(--muted)]">
            Filing exhibit (Markdown / GFM table)
          </span>
          <textarea
            rows={5}
            aria-label={`Edit exhibit for ${item.item_id}`}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            className="w-full rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] p-2.5 font-mono text-[12px]"
          />
        </label>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <label className="space-y-1">
          <span className="block font-mono text-[11px] text-[var(--muted)]">Provenance</span>
          <select
            aria-label={`Edit provenance for ${item.item_id}`}
            value={provenance}
            onChange={(e) => setProvenance(e.target.value as ItemProvenance)}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-1.5 text-[12.5px]"
          >
            <option value="damodaran">Damodaran</option>
            <option value="diversified_authored">Diversified authored</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="block font-mono text-[11px] text-[var(--muted)]">Form group</span>
          <select
            aria-label={`Edit form group for ${item.item_id}`}
            value={formGroup}
            onChange={(e) => setFormGroup(e.target.value as FormGroup)}
            className="rounded-[8px] border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-1.5 text-[12.5px]"
          >
            <option value="A">Form A</option>
            <option value="B">Form B</option>
            <option value="shared">Shared</option>
          </select>
        </label>

        <label className="mt-4 inline-flex items-center gap-2 text-[12.5px] text-[var(--ink)]">
          <input
            type="checkbox"
            aria-label={`Exhibit ready for ${item.item_id}`}
            checked={exhibitReady}
            onChange={(e) => setExhibitReady(e.target.checked)}
          />
          Exhibit ready
        </label>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          disabled={isBusy || !canSave}
          onClick={handleSave}
          className="rounded-full bg-[var(--ink)] px-3.5 py-1 text-[12px] text-[var(--paper)] disabled:opacity-50"
        >
          Save changes
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-[var(--rule)] px-3.5 py-1 text-[12px]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function ItemPoolCard({
  item,
  isEditing,
  isBusy,
  onStartEdit,
  onCancelEdit,
  onPatch,
}: ItemPoolCardProps) {
  return (
    <li className="rounded-[14px] border border-[var(--rule)] bg-[var(--pane)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[12px] font-semibold">{item.item_id}</span>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${
              item.item_type === "model_task"
                ? "border-[var(--blue)] bg-[var(--paper)] text-[var(--blue)] font-medium"
                : "border-[var(--rule)]"
            }`}
          >
            {item.item_type}
          </span>
          <span className="rounded-full border border-[var(--rule)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-2)]">
            {formatFormGroup(item.form_group)}
          </span>
          <span className="rounded-full border border-[var(--rule)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-2)]">
            {formatProvenance(item.provenance)}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${
              item.exhibit_ready
                ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                : "border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] text-[var(--fin-risk-ink)]"
            }`}
          >
            {item.exhibit_ready ? "Exhibit ready" : "Missing exhibit"}
          </span>
          <span className="font-mono text-[11px] text-[var(--muted)]">{item.objective_id}</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
              item.reviewed
                ? "border-[var(--fin-cash-border)] bg-[var(--fin-cash-bg)] text-[var(--fin-cash-ink)]"
                : "border-[var(--rule)] text-[var(--ink-2)]"
            }`}
          >
            {item.reviewed ? "Reviewed" : "Unreviewed"}
          </span>
          {!item.active ? (
            <span className="rounded-full border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--fin-risk-ink)]">
              Inactive
            </span>
          ) : null}
        </div>
      </div>

      {isEditing ? (
        <ItemPoolEditForm
          item={item}
          isBusy={isBusy}
          onCancel={onCancelEdit}
          onSave={(patch) => onPatch(item.item_id, patch)}
        />
      ) : (
        <div className="space-y-3">
          <p className="text-[14px] leading-[1.55] text-[var(--ink)]">{item.prompt}</p>
          {item.item_type === "interpretation" && item.artifact_excerpt ? (
            <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-3 space-y-1.5">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
                Filing exhibit
              </p>
              <MarkdownAnswer text={item.artifact_excerpt} size="sm" className="text-[var(--ink)]" />
            </div>
          ) : null}
          {item.item_type === "model_task" ? (
            <div className="rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
                  Model task preview
                </p>
                <span className="font-mono text-[11px] text-[var(--ink-2)]">
                  Widget:{" "}
                  {typeof item.initial_props.widget === "string"
                    ? item.initial_props.widget
                    : "Custom model"}{" "}
                  · Tolerance: ±{item.tolerance}
                </span>
              </div>
              <div className="flex flex-wrap gap-2 font-mono text-[11.5px] text-[var(--ink)]">
                {Object.entries(item.expected_assertions).map(([key, value]) => (
                  <span
                    key={key}
                    className="rounded-md border border-[var(--rule)] bg-[var(--pane)] px-2 py-0.5"
                  >
                    {key}: {value}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rule)] pt-2.5">
        <span className="font-mono text-[11px] text-[var(--muted)]">
          Concepts: {item.concept_ids.join(", ")}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onPatch(item.item_id, { reviewed: !item.reviewed })}
            className="rounded-full border border-[var(--rule)] px-3 py-1 text-[12px] hover:border-[var(--blue)]"
          >
            {item.reviewed ? "Mark unreviewed" : "Approve"}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onStartEdit(item.item_id)}
            className="rounded-full border border-[var(--rule)] px-3 py-1 text-[12px] hover:border-[var(--blue)]"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onPatch(item.item_id, { active: !item.active })}
            className="rounded-full border border-[var(--rule)] px-3 py-1 text-[12px] hover:border-[var(--fin-risk-border)]"
          >
            {item.active ? "Deactivate" : "Reactivate"}
          </button>
        </div>
      </div>
    </li>
  );
}
