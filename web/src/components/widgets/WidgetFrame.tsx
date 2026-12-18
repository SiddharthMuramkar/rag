"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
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
 * Shared frame for every picture (§6.1.1): title, plain explanation, the example's
 * label and a finance accent, so each picture stands alone even with the chat hidden.
 * The header is course-authored text, so it carries data-course-content.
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
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      data-widget={widgetName}
      data-interactive={interactive ? "true" : "false"}
      style={style}
      className="fin-widget-card @container rounded-[18px] border border-[var(--line)] bg-[var(--paper)] p-5 shadow-[var(--fin-card-shadow)]"
    >
      <div data-course-content className="space-y-2 border-b border-[var(--rule)] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--rule)] bg-[var(--pane)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-2)]"
            style={{ borderColor: accentColor }}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
            {renderTextWithAbbrevs(contextBadge)}
          </span>
        </div>
        <h3 id={titleId} className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          {renderTextWithAbbrevs(title)}
        </h3>
        <p className="text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
          {renderTextWithAbbrevs(explanation)}
        </p>
      </div>

      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}
