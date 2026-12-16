"use client";

export type WidgetErrorCode = "UNKNOWN_WIDGET" | "INVALID_PROPS" | "RENDER_ERROR";

interface WidgetErrorCardProps {
  widgetName: string;
  code: WidgetErrorCode;
  summary: string;
  details?: readonly string[];
}

/**
 * Explicit, named widget failure card enforcing spec §6.2 & §15:
 * invalid mounts or render exceptions NEVER collapse to blank space or silent skips.
 */
export function WidgetErrorCard({
  widgetName,
  code,
  summary,
  details = [],
}: WidgetErrorCardProps) {
  return (
    <div
      role="alert"
      data-widget-error={code}
      className="rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] p-4 text-[var(--ink)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[var(--fin-risk-ink)]">
          Widget Error · {code}
        </p>
        <span className="rounded-full border border-[var(--fin-risk-border)] bg-[var(--paper)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--fin-risk-ink)]">
          {widgetName || "<unnamed>"}
        </span>
      </div>
      <p className="mt-2 text-[13.5px] font-medium leading-[1.5] text-[var(--ink)]">{summary}</p>
      {details.length > 0 ? (
        <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-[12px] text-[var(--ink-2)]">
          {details.map((item, idx) => (
            <li key={`${idx}-${item}`}>{item}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
