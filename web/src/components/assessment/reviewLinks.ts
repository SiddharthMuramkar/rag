// Builds the "review these" list on a result screen from the grader's
// per-topic work order. Pure: no React, no fetching. Each gap points at the
// first lesson step the grader picked for it (/learn/{lesson}?beat={step}),
// or at the lesson itself when no step is known.

import type { AssessmentResultView } from "@/generated/api";

export interface ReviewLink {
  /** Stable React key (not shown). */
  key: string;
  /** The grader's plain sentence for this gap. Course text. */
  summary: string;
  href: string;
  /** True when the link opens a specific step, false for the lesson start. */
  toStep: boolean;
}

export function lessonHref(sessionId: string): string {
  return `/learn/${encodeURIComponent(sessionId)}`;
}

export function stepHref(sessionId: string, beatId: string): string {
  return `${lessonHref(sessionId)}?beat=${encodeURIComponent(beatId)}`;
}

export function buildReviewLinks(
  result: Pick<AssessmentResultView, "session_id" | "concept_breakdown">,
): ReviewLink[] {
  const seenSummaries = new Set<string>();
  const links: ReviewLink[] = [];
  for (const entry of result.concept_breakdown) {
    if (entry.status !== "gap") continue;
    const summary = entry.summary.trim();
    const dedupKey = summary.toLowerCase();
    if (dedupKey && seenSummaries.has(dedupKey)) continue;
    if (dedupKey) seenSummaries.add(dedupKey);
    const beat = entry.remediation_beat_ids[0];
    links.push({
      key: entry.concept_id,
      summary: entry.summary,
      href: beat ? stepHref(result.session_id, beat) : lessonHref(result.session_id),
      toStep: Boolean(beat),
    });
  }
  return links;
}
