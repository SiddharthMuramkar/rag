"use client";

import { useMemo, useState } from "react";
import { hydrateMountWithSavedState } from "@/components/lesson/hydrateMount";
import { WidgetRenderer } from "@/components/widgets/WidgetRenderer";
import type { LessonTurnEntry } from "@/generated/api";
import type { CheckQuestion, WidgetEvent } from "@/generated/domain";

export interface TutorTurnCardProps {
  entry: LessonTurnEntry;
  isLatest: boolean;
  submitting: boolean;
  widgetStates: Record<string, Record<string, unknown>>;
  onOpenConcept: (conceptId: string) => void;
  onAnswerCheck: (answer: string, selectedChoice?: string) => void;
  onConfused: () => void;
  onWidgetEventRecorded: (event: WidgetEvent) => void;
}

function prettifyConcept(conceptId: string): string {
  return conceptId.replace(/^concept\./, "").replaceAll("_", " ");
}

function deterministicOrder(choices: string[], seed: string): string[] {
  if (choices.length <= 1) return choices;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const offset = hash % choices.length;
  return [...choices.slice(offset), ...choices.slice(0, offset)];
}

function CheckBox({
  check,
  disabled,
  onAnswerCheck,
  onConfused,
}: {
  check: CheckQuestion;
  disabled: boolean;
  onAnswerCheck: (answer: string, selectedChoice?: string) => void;
  onConfused: () => void;
}) {
  const [freeText, setFreeText] = useState("");
  const orderedChoices = useMemo(
    () => (check.choices ? deterministicOrder(check.choices, check.prompt) : []),
    [check.choices, check.prompt],
  );

  return (
    <div className="rounded-[14px] border border-[var(--blue)]/30 bg-[var(--blue)]/6 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--blue)]">
          Quick check
        </p>
        <button
          type="button"
          disabled={disabled}
          onClick={onConfused}
          className="font-mono text-[11.5px] text-[var(--ink-2)] underline decoration-dotted underline-offset-2 hover:text-[var(--ink)] disabled:opacity-50"
        >
          I don&apos;t get this
        </button>
      </div>
      <p className="text-[14.5px] font-medium leading-[1.5] text-[var(--ink)]">{check.prompt}</p>

      {orderedChoices.length > 0 ? (
        <div className="space-y-2">
          {orderedChoices.map((choice) => (
            <button
              key={choice}
              type="button"
              disabled={disabled}
              onClick={() => onAnswerCheck(choice, choice)}
              className="block w-full rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2.5 text-left text-[13.5px] leading-[1.45] text-[var(--ink)] transition hover:border-[var(--blue)] disabled:opacity-60"
            >
              {choice}
            </button>
          ))}
        </div>
      ) : null}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!freeText.trim() || disabled) return;
          onAnswerCheck(freeText.trim());
          setFreeText("");
        }}
      >
        <input
          type="text"
          value={freeText}
          disabled={disabled}
          onChange={(e) => setFreeText(e.target.value)}
          placeholder="Or type your answer in your own words…"
          className="min-w-0 flex-1 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-[13px] text-[var(--ink)] outline-none focus:border-[var(--blue)]"
        />
        <button
          type="submit"
          disabled={disabled || !freeText.trim()}
          className="rounded-[10px] bg-[var(--ink)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--paper)] disabled:opacity-45"
        >
          Check
        </button>
      </form>
    </div>
  );
}

export function TutorTurnCard({
  entry,
  isLatest,
  submitting,
  widgetStates,
  onOpenConcept,
  onAnswerCheck,
  onConfused,
  onWidgetEventRecorded,
}: TutorTurnCardProps) {
  const { tutor_turn: turn } = entry;
  const beforeMounts = turn.mount.filter((m) => m.anchor === "before_text");
  const afterMounts = turn.mount.filter((m) => m.anchor !== "before_text");

  const renderMounts = (mounts: typeof turn.mount) =>
    mounts.map((mount, idx) => {
      const hydrated = isLatest ? hydrateMountWithSavedState(mount, widgetStates) : mount;
      return (
        <div key={`${entry.turn_id}-${mount.widget}-${idx}`} className="pt-1">
          <WidgetRenderer
            mount={hydrated}
            sessionId={entry.session_id}
            beatId={entry.beat_id}
            onEventRecorded={onWidgetEventRecorded}
          />
        </div>
      );
    });

  return (
    <article className="space-y-4 rounded-[18px] border border-[var(--rule)] bg-[var(--pane)] p-5">
      {entry.user_message ? (
        <div className="flex justify-end">
          <p className="max-w-[85%] rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] px-3.5 py-2 text-[13.5px] text-[var(--ink)]">
            {entry.user_message}
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.09em] text-[var(--muted)]">
          Tutor · Turn {entry.turn_index}
          {entry.remediation_path_id ? " · prerequisite step" : ""}
        </span>
        {turn.advance ? (
          <span className="rounded-full border border-[var(--fin-gain-border)] bg-[var(--fin-gain-bg)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--fin-gain-ink)]">
            Beat demonstrated
          </span>
        ) : null}
      </div>

      {beforeMounts.length > 0 ? renderMounts(beforeMounts) : null}

      <div className="space-y-3">
        {turn.say.map((para, idx) => (
          <div key={`${entry.turn_id}-p-${idx}`} className="space-y-1.5">
            <p className="text-[15px] leading-[1.65] text-[var(--ink)]">{para.text}</p>
            {para.terms.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set(para.terms)).map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onOpenConcept(cid)}
                    className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--blue)] hover:border-[var(--blue)]"
                  >
                    {prettifyConcept(cid)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {afterMounts.length > 0 ? renderMounts(afterMounts) : null}

      {isLatest && turn.check ? (
        <CheckBox
          check={turn.check}
          disabled={submitting}
          onAnswerCheck={onAnswerCheck}
          onConfused={onConfused}
        />
      ) : null}

      {turn.cited.length > 0 ? (
        <div className="border-t border-[var(--rule)] pt-2.5">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--muted)]">
            Grounded sources
          </p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {turn.cited.map((ref) => (
              <li
                key={ref.chunk_id}
                className="rounded-full border border-[var(--rule)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-2)]"
              >
                {ref.title}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
