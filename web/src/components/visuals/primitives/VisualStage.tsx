"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import type { VisualStage as VisualStageSpec } from "@/generated/visuals";
import { PlainText } from "../PlainText";

export interface VisualStageProps {
  component: VisualStageSpec;
  interactive: boolean;
  children: ReactNode;
}

const MODE_ACCENT: Readonly<Record<VisualStageSpec["mode"], string>> = {
  lesson: "var(--fin-equity)",
  lab: "var(--fin-structure)",
  assessment: "var(--fin-debt)",
};

/**
 * Root-only calm focal frame arranging a bounded stack of child visual blocks.
 */
export function VisualStage({ component, interactive, children }: VisualStageProps) {
  const titleId = useId();
  const style = { "--fin-card-accent": MODE_ACCENT[component.mode] } as CSSProperties;

  return (
    <section
      aria-labelledby={titleId}
      data-visual-primitive="VisualStage"
      data-visual-id={component.id}
      data-visual-mode={component.mode}
      data-interactive={interactive ? "true" : "false"}
      style={style}
      className="fin-widget-card @container min-w-0 rounded-[18px] border border-[var(--line)] bg-[var(--paper)] p-5 shadow-[var(--fin-card-shadow)]"
    >
      <header data-course-content className="space-y-1.5 border-b border-[var(--rule)] pb-3.5">
        <h3
          id={titleId}
          className="break-words font-display text-[19px] font-semibold tracking-[-0.02em] text-[var(--ink)]"
        >
          <PlainText text={component.title} />
        </h3>
        {component.subtitle ? (
          <p className="break-words text-[13.5px] leading-[1.55] text-[var(--ink-2)]">
            <PlainText text={component.subtitle} />
          </p>
        ) : null}
      </header>
      <div className="mt-4 min-w-0 space-y-4">{children}</div>
    </section>
  );
}
