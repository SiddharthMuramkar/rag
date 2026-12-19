"use client";

import type { Callout as CalloutSpec } from "@/generated/visuals";
import { PlainText } from "../PlainText";
import { formatVisualValue, resolveAnnotation } from "../pointer";
import { SEMANTIC_TONE_TOKENS } from "../tones";
import type { PrimitiveRenderContext } from "../types";

export interface CalloutProps {
  component: CalloutSpec;
  ctx: PrimitiveRenderContext;
}

/** Concise semantic callout displaying static plain-English copy or a Tutor /annotations/* pointer. */
export function Callout({ component, ctx }: CalloutProps) {
  const resolvedBody =
    typeof component.body === "string"
      ? component.body
      : (() => {
          const val = resolveAnnotation(ctx.dataModel, component.body);
          if (val === undefined || val === null) return "";
          return formatVisualValue(val);
        })();

  if (!resolvedBody.trim() && !component.title) {
    return null;
  }

  const tokens = SEMANTIC_TONE_TOKENS[component.tone];

  return (
    <aside
      data-visual-primitive="Callout"
      data-visual-id={component.id}
      data-tone={component.tone}
      className="rounded-[14px] border px-4 py-3 text-[13.5px] leading-[1.55]"
      style={{
        backgroundColor: tokens.bg,
        borderColor: tokens.border,
        color: tokens.ink,
      }}
    >
      {component.title ? (
        <p data-course-content className="mb-1 text-[13px] font-semibold">
          <PlainText text={component.title} />
        </p>
      ) : null}
      {resolvedBody ? (
        <p data-course-content className="text-[var(--ink)]">
          <PlainText text={resolvedBody} />
        </p>
      ) : null}
    </aside>
  );
}
