import { formatNumber } from "@/lib/finance/format";
import type { UsageDto } from "@/lib/a2ui/schemas";

/** Swiss mono token & cost chip for one answer. Renders nothing when usage is missing. */
export function UsageChip({ usage }: { usage: UsageDto | null | undefined }) {
  if (!usage) return null;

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
          {index > 0 ? <span aria-hidden="true" className="text-[var(--line)]">·</span> : null}
          <span>{part}</span>
        </span>
      ))}
    </p>
  );
}
