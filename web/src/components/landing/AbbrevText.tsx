"use client";

import { renderTextWithAbbrevs } from "@/components/widgets/Abbrev";

/** Server-safe wrapper: renders text with known finance acronyms expanded on hover/focus. */
export function AbbrevText({ text }: { text: string }) {
  return <>{renderTextWithAbbrevs(text)}</>;
}
