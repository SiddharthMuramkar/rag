"use client";

import { useState } from "react";
import { cn } from "@/components/workspace/cn";

export function NumberField({
  id,
  label,
  value,
  onChange,
  suffix,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number | "any";
  suffix?: string;
  min?: number;
  max?: number;
}) {
  const formatted = Number.isFinite(value) ? String(Number(value.toFixed(4))) : "0";
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(formatted);
  const displayValue = focused ? draft : formatted;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-medium text-[var(--ink-3)]">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={displayValue}
          onFocus={() => {
            setFocused(true);
            setDraft(formatted);
          }}
          onBlur={() => {
            setFocused(false);
          }}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const trimmed = raw.trim();
            if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") {
              return;
            }
            const parsed = Number(trimmed);
            if (Number.isFinite(parsed)) onChange(parsed);
          }}
          className={cn(
            "lg-glass-input h-8 w-full rounded-lg px-2.5 text-xs font-medium tabular-nums text-[var(--ink)]",
            suffix && "pr-7",
          )}
        />
        {suffix && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 text-[11px] text-[var(--ink-3)]"
          >
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}
