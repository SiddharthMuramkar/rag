"use client";

import { useSyncExternalStore } from "react";
import { formatNumber } from "@/lib/finance/format";
import type { UsageDto } from "@/lib/a2ui/schemas";

function subscribeDebug(): () => void {
  return () => undefined;
}

function isDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debug") === "1";
}

/**
 * Internal developer telemetry chip.
 * Hidden completely from learners unless `?debug=1` is present in the URL.
 */
export function UsageChip({ usage }: { usage: UsageDto | null | undefined }) {
  const debug = useSyncExternalStore(subscribeDebug, isDebugEnabled, () => false);
  if (!debug || !usage) return null;

  const parts = [
    `${formatNumber(usage.input_tokens, 0)} in`,
    `${formatNumber(usage.output_tokens, 0)} out`,
  ];
  if (usage.reasoning_tokens > 0) {
    parts.push(`${formatNumber(usage.reasoning_tokens, 0)} reasoning`);
  }
  if (usage.cost_usd !== null) {
    parts.push(`$${formatNumber(usage.cost_usd, 4)}`);
  }

  return (
    <p
      aria-label="Token usage"
      className="inline-flex h-7 w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-[7px] border border-[var(--rule)] bg-[var(--wash)] px-2.5 font-mono text-[11px] tabular-nums text-[var(--muted)]"
    >
      {parts.map((part, index) => (
        <span key={part} className="inline-flex items-center gap-2">
          {index > 0 ? (
            <span aria-hidden="true" className="text-[var(--line)]">
              ·
            </span>
          ) : null}
          <span>{part}</span>
        </span>
      ))}
    </p>
  );
}
