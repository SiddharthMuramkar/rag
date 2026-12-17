"use client";

import type { CSSProperties, ReactNode } from "react";
import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";

interface WidgetFrameProps {
  widgetName: string;
  title: string;
  explanation: string;
  contextBadge: string;
  accentColor: string;
  interactive: boolean;
  children: ReactNode;
}

/**
 * Shared self-explanatory chrome for every interactive widget (§6.1.1).
 * Ensures every widget stands alone with title, plain-language explanation, dataset badge,
 * and semantic finance accent even when chat is hidden.
 */
export function WidgetFrame({
  widgetName,
  title,
  explanation,
  contextBadge,
  accentColor,
  interactive,
  children,
}: WidgetFrameProps) {
  const style = { "--fin-card-accent": accentColor } as CSSProperties;

  return (
    <section
      aria-label={title}
      data-widget={widgetName}
      style={style}
      className="fin-widget-card rounded-[18px] border border-[var(--line)] bg-[var(--paper)] p-5 shadow-[var(--fin-card-shadow)]"
    >
      <header className="space-y-2 border-b border-[var(--rule)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-2)]"
            style={{ borderColor: accentColor }}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
            {renderTextWithAbbrevs(contextBadge)}
          </span>
          <span className="font-mono text-[11px] text-[var(--muted)]">
            {interactive ? "Interactive model" : "Read-only view"}
          </span>
        </div>
        <h3 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          {renderTextWithAbbrevs(title)}
        </h3>
        <p className="text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
          {renderTextWithAbbrevs(explanation)}
        </p>
      </header>

      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}
