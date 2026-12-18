"use client";

import { PICTURE } from "@/copy/lesson";

export type WidgetErrorCode = "UNKNOWN_WIDGET" | "INVALID_PROPS" | "RENDER_ERROR";

interface WidgetErrorCardProps {
  widgetName: string;
  code: WidgetErrorCode;
  summary: string;
  details?: readonly string[];
}

/**
 * A picture that cannot be drawn never collapses to blank space or a silent skip:
 * the learner sees one plain sentence, and the technical reason stays on the
 * element's data attributes for tests and debugging (never on screen).
 */
export function WidgetErrorCard({ widgetName, code, summary, details = [] }: WidgetErrorCardProps) {
  return (
    <div
      role="alert"
      data-widget-error={code}
      data-widget-name={widgetName}
      data-error-summary={summary}
      data-error-details={details.join(" | ")}
      className="rounded-[16px] border border-[var(--fin-risk-border)] bg-[var(--fin-risk-bg)] px-4 py-3.5 text-[14.5px] leading-[1.55] text-[var(--fin-risk-ink)]"
    >
      {PICTURE.error}
    </div>
  );
}
